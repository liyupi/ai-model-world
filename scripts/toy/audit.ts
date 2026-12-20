/**
 * B 站 Toy 审核状态的读取与归类。
 *
 * 给 `should-publish.ts` 与 `submit.ts` 共用，统一处理两类完全不同性质的 `rejected`：
 * 1. **平台服务暂时异常**（`audit_failures` 非空，且每条 reason 都是 `failed` 或 `timeout`）：
 *    例如 2026-12-15 的 `capability: failed`（「权限校验失败，请重新提交」），
 *    在 B 站发布平台前端明确归为「服务暂时异常，请稍后重试」，不是内容违规或缺少权限。
 * 2. **真实驳回**（内容审核未通过、包体安全不通过、权限不足、未接入输入检测 SDK、域名未授权、
 *    或没有结构化明细的未知驳回）：绝不能自动重提，必须人工看过再处理。
 */
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

export interface ToyAuditFailure {
  type?: string;
  reason?: string;
  code?: string;
  missing_capabilities?: string[];
  missing_domains?: string[];
}

export interface ToyItem {
  id: number;
  url: string;
  status: string;
  reject_reason?: string;
  version_id?: number;
  submit_time?: number;
  audit_failures?: ToyAuditFailure[];
}

const TRANSIENT_REASONS = new Set(['failed', 'timeout']);

/** 仅当所有结构化失败项都是平台侧服务异常 / 超时时，才判定为可自动重试的临时异常 */
export function isTransientRejection(toy: Pick<ToyItem, 'status' | 'audit_failures'>): boolean {
  if (toy.status !== 'rejected') return false;
  const list = toy.audit_failures;
  if (!Array.isArray(list) || list.length === 0) return false;
  return list.every((item) => typeof item.reason === 'string' && TRANSIENT_REASONS.has(item.reason));
}

export function formatAuditFailures(failures?: ToyAuditFailure[]): string {
  if (!Array.isArray(failures) || failures.length === 0) return '';
  return failures
    .map((f) => {
      const head = [f.type || 'unknown', f.reason || 'rejected'].join(': ');
      const extras: string[] = [];
      if (f.code) extras.push(`code=${f.code}`);
      if (f.missing_capabilities?.length) extras.push(`缺少权限=${f.missing_capabilities.join(',')}`);
      if (f.missing_domains?.length) extras.push(`未授权域名=${f.missing_domains.join(',')}`);
      return extras.length ? `${head}（${extras.join('；')}）` : head;
    })
    .join(' / ');
}

export function formatRejection(toy: ToyItem): string {
  const parts: string[] = [];
  if (toy.version_id) parts.push(`版本 v${toy.version_id}`);
  parts.push(toy.reject_reason || '（平台没给原因）');
  const detail = formatAuditFailures(toy.audit_failures);
  if (detail) parts.push(`[${detail}]`);
  return parts.join(' · ');
}

export function queryToy(toyBin: string, toyId: string): ToyItem {
  const raw = execFileSync(toyBin, ['mylist', '--json'], { encoding: 'utf8' });
  const list = JSON.parse(raw) as { list?: ToyItem[] };
  const toy = (list.list ?? []).find((t) => String(t.id) === toyId);
  if (!toy) throw new Error(`当前账号下找不到 Toy ${toyId}`);
  return toy;
}

/** 写进临时文件，供 toy.yml 失败开 issue 时贴出真实原因而非千篇一律的模板文案 */
export function recordFailure(message: string): void {
  const file = process.env.TOY_FAILURE_FILE;
  if (!file) return;
  try {
    writeFileSync(file, `${message.trim()}\n`, 'utf8');
  } catch {
    // 写摘要失败不应掩盖主错误
  }
}
