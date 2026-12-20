/**
 * 提交 `.toy-pkg` 到 B 站 Toy 审核，并做两层容错与防假绿校验：
 *
 * 1. **上传偶发失败重试**：例如 2026-12-14 的 `upload/part 3 failed: code=307017 上传记录不存在`，
 *    属于网络 / 分片会话偶发异常，等 20 秒自动重试一次（本地包体预检不通过则不重试）。
 * 2. **提交后 3 分钟机审快检**：平台机审（包体安全、权限校验等）通常在 1–3 分钟内出结果。
 *    - 若秒过上线（`published`）或满 3 分钟仍为 `auditing`（已过机审、等待人工审核）→ 成功退出。
 *    - 若 3 分钟内变成 `rejected`：
 *      - 初次遇到平台服务暂时异常（`isTransientRejection`）且本次并非已处于异常重试态 → 等 30 秒同场重提一次再检；
 *      - 真实驳回或连续两次服务异常 → 打印详细回执、记录失败摘要并以非零码退出，当天立刻开 issue，绝不假绿。
 *
 * 环境变量：
 *   TOY_ID（必填）、TOY_BIN（默认 toy）、TOY_PKG（默认 .toy-pkg）、
 *   PREV_VERSION_ID（可选）、WAS_TRANSIENT_RETRY=true|false、TOY_FAILURE_FILE（可选）。
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync } from 'node:fs';
import { formatRejection, isTransientRejection, queryToy, recordFailure, type ToyItem } from './audit.ts';

const TOY_ID = process.env.TOY_ID;
const TOY_BIN = process.env.TOY_BIN || 'toy';
const TOY_PKG = process.env.TOY_PKG || '.toy-pkg';
const PREV_VERSION_ID = process.env.PREV_VERSION_ID ? Number(process.env.PREV_VERSION_ID) : null;
const WAS_TRANSIENT_RETRY = process.env.WAS_TRANSIENT_RETRY === 'true';

const UPLOAD_MAX_ATTEMPTS = 2;
const UPLOAD_RETRY_DELAY_MS = 20_000;
const AUDIT_INITIAL_WAIT_MS = 20_000;
const AUDIT_POLL_INTERVAL_MS = 30_000;
const AUDIT_MAX_POLLS = 6; // 20s + 5 * 30s = 170s，足够覆盖 2 分钟左右的机审窗口
const TRANSIENT_RESUBMIT_DELAY_MS = 30_000;

/** 这些属于确定性的本地或账号错误，重试毫无意义 */
const NON_RETRYABLE_UPLOAD = /尚未登录|未登录|预检|超过|上限|1MB|10000px|权限不足|不存在该|invalid Toy id/i;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function summarize(text: string): void {
  if (process.env.GITHUB_STEP_SUMMARY) {
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
  }
}

async function uploadOnce(toyId: string): Promise<void> {
  for (let attempt = 1; attempt <= UPLOAD_MAX_ATTEMPTS; attempt += 1) {
    console.log(`开始上传并提交审核（第 ${attempt}/${UPLOAD_MAX_ATTEMPTS} 次）…`);
    const res = spawnSync(TOY_BIN, ['update', toyId, TOY_PKG, '--yes'], {
      encoding: 'utf8',
    });
    if (res.stdout) process.stdout.write(res.stdout);
    if (res.stderr) process.stderr.write(res.stderr);
    if (res.status === 0) return;

    const combined = `${res.stdout ?? ''}\n${res.stderr ?? ''}`.trim();
    const lastLine = combined.split(/\r?\n/).filter(Boolean).slice(-3).join(' | ');
    if (attempt >= UPLOAD_MAX_ATTEMPTS || NON_RETRYABLE_UPLOAD.test(combined)) {
      const msg = `上传/提交审核失败（exit ${res.status ?? '?'}）：${lastLine || '未知错误'}`;
      recordFailure(msg);
      throw new Error(msg);
    }
    console.warn(`上传失败，${UPLOAD_RETRY_DELAY_MS / 1000} 秒后重试：${lastLine}`);
    await sleep(UPLOAD_RETRY_DELAY_MS);
  }
}

function printReviewInfo(toyId: string): void {
  try {
    const info = execFileSync(TOY_BIN, ['review-info', toyId], { encoding: 'utf8' });
    if (info.trim()) console.log(`\n${info.trim()}\n`);
  } catch {
    // 旧版 CLI 或查询失败时忽略
  }
}

async function pollInitialAudit(
  toyId: string,
  prevVersionId: number | null,
  submittedAtSec: number,
): Promise<{ outcome: 'passed' | 'auditing' | 'rejected'; toy: ToyItem }> {
  await sleep(AUDIT_INITIAL_WAIT_MS);
  let latest = queryToy(TOY_BIN, toyId);

  for (let i = 1; i <= AUDIT_MAX_POLLS; i += 1) {
    latest = queryToy(TOY_BIN, toyId);
    const isNewVersion =
      (prevVersionId !== null && latest.version_id !== undefined && latest.version_id !== prevVersionId) ||
      (latest.submit_time !== undefined && latest.submit_time >= submittedAtSec - 15);

    console.log(
      `机审快检 ${i}/${AUDIT_MAX_POLLS}：status=${latest.status}` +
        (latest.version_id ? ` version=v${latest.version_id}` : '') +
        (isNewVersion ? '' : '（等待版本状态刷新）'),
    );

    if (isNewVersion && latest.status === 'published') {
      return { outcome: 'passed', toy: latest };
    }
    if (isNewVersion && latest.status === 'rejected') {
      return { outcome: 'rejected', toy: latest };
    }
    if (i < AUDIT_MAX_POLLS) await sleep(AUDIT_POLL_INTERVAL_MS);
  }
  return { outcome: 'auditing', toy: latest };
}

async function main(): Promise<void> {
  if (!TOY_ID) throw new Error('缺少 TOY_ID');

  let prevVersionId = PREV_VERSION_ID;
  let allowTransientResubmit = !WAS_TRANSIENT_RETRY;

  for (;;) {
    const submittedAtSec = Math.floor(Date.now() / 1000);
    await uploadOnce(TOY_ID);

    const check = await pollInitialAudit(TOY_ID, prevVersionId, submittedAtSec);
    if (check.outcome === 'passed') {
      const msg = `✅ 新版本已通过审核并上线（v${check.toy.version_id ?? '?'}）`;
      console.log(msg);
      summarize(`\n${msg}`);
      return;
    }
    if (check.outcome === 'auditing') {
      const msg = `✅ 已通过初始机审窗口，当前状态 auditing（v${check.toy.version_id ?? '?'}，等待平台人工审核）`;
      console.log(msg);
      summarize(`\n${msg}`);
      return;
    }

    // 3 分钟内就被拒
    const summary = formatRejection(check.toy);
    printReviewInfo(TOY_ID);

    if (allowTransientResubmit && isTransientRejection(check.toy)) {
      console.warn(
        `遇到平台服务暂时异常（${summary}），${TRANSIENT_RESUBMIT_DELAY_MS / 1000} 秒后自动重提一次…`,
      );
      allowTransientResubmit = false;
      prevVersionId = check.toy.version_id ?? prevVersionId;
      await sleep(TRANSIENT_RESUBMIT_DELAY_MS);
      continue;
    }

    const msg = isTransientRejection(check.toy)
      ? `连续遭遇平台服务暂时异常（${summary}），停止自动重试，请人工排查或稍后再试。`
      : `提交后机审驳回：${summary}`;
    recordFailure(msg);
    throw new Error(msg);
  }
}

main().catch((err: unknown) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(msg);
  process.exit(1);
});
