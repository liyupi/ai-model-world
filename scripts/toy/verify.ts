/**
 * Toy 包的发布前自检。
 *
 * 起一个本地静态服务，把 `.toy-pkg` 挂到与正式地址相同的子路径下
 * （`/toy/<slug>/`），然后用真实浏览器跑一遍：页面有没有水合、每个控件点下去
 * 有没有反应、站内跳转会不会落到 404、搜索能不能出结果。
 *
 * **为什么必须本地验，不能看 `toy create` 给的预览链接**：包里的 basePath 是构建时
 * 写死的，预览地址前缀不同，打开只会是没有样式的裸 HTML。原因见 `pack.ts` 顶部。
 *
 * 这个脚本是 2026-09-17 那次事故的产物。当时整站水合失败，页面看着完全正常，
 * 所有按钮点了都没反应，控制台一条报错都没有，只有「点一下看状态变没变」这种
 * 端到端的断言能抓住它。
 *
 * 用法：
 *   npx tsx scripts/toy/verify.ts            # 自动起服务、跑完自动关
 *   npx tsx scripts/toy/verify.ts --keep     # 跑完保留服务，方便手动看
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';
import { chromium, type Frame, type Page } from 'playwright';

const ROOT = join(import.meta.dirname, '..', '..');
const PKG = join(ROOT, '.toy-pkg');
/**
 * 挂载路径要跟线上同构，**包括那个版本号目录**。
 *
 * 线上真实地址是 `/toy/<slug>/<toyId>-v<版本号>/index.html`（在 bilibili.com 的页面里
 * 用 iframe 套着），版本号每次更新都变。拿 `/toy/<slug>/` 验等于放过了「前缀写死」
 * 这一整类问题，正是它让 2026-09-17 那版整站失去交互。这里用一个假的版本号目录，
 * 只要包对挂载路径没有任何假设，它就能过。
 */
const SLUG = (process.env.NEXT_BASE_PATH ?? '/toy/ai-model-world').replace(/^\/+|\/+$/g, '');
const MOUNT = `${SLUG}/34090174887936-v15484`;
const PORT = 4561;
const BASE = `http://127.0.0.1:${PORT}/${MOUNT}`;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
};

/**
 * 刻意只认完整文件路径，不做目录回退，跟 Toy 的对象存储保持一致。
 * 如果这里回退到 index.html，就验不出「目录链接会 404」这一类问题了。
 */
function serve() {
  return createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://x');
    const path = decodeURIComponent(url.pathname);
    if (!path.startsWith(`/${MOUNT}/`)) {
      res.writeHead(404).end('outside mount');
      return;
    }
    const file = join(PKG, normalize(path.slice(MOUNT.length + 2)));
    if (!file.startsWith(PKG) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'content-type': MIME[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  }).listen(PORT);
}

let failures = 0;
function check(ok: boolean, label: string, detail = '') {
  if (!ok) failures += 1;
  console.log(`${ok ? '✅' : '❌'} ${label}${detail ? `  ${detail}` : ''}`);
}

const PAGES = [
  '/index.html',
  '/leaderboard/index.html',
  '/leaderboard/all/index.html',
  '/chronicle/index.html',
  '/vendor/deepseek/index.html',
  '/model/deepseek-deepseek-v4-1-flash/index.html',
  '/compare/index.html',
  '/credits/index.html',
];

/** React 挂上事件了没有。没水合的页面长得一模一样，只能从 DOM 上的内部字段看 */
const HYDRATED = () => {
  const n = document.querySelector('button, a');
  return n ? Object.keys(n).some((k) => k.startsWith('__react')) : false;
};

async function fingerprint(scope: Page | Frame): Promise<string> {
  return scope.evaluate(() => {
    const sec = document.querySelector('section') ?? document.body;
    return JSON.stringify({
      q: location.search,
      head: sec.querySelector('h2')?.textContent?.trim(),
      meta: sec.querySelector('header span')?.textContent?.trim(),
      rows: [...sec.querySelectorAll('ol > li, tbody > tr')].slice(0, 4).map((n) => n.textContent?.trim().slice(0, 48)),
      count: sec.querySelectorAll('ol > li, tbody > tr').length,
    });
  });
}

async function main() {
  const server = serve();
  const executablePath = process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined;
  const browser = await chromium.launch(executablePath ? { executablePath } : undefined);

  // ---------------------------------------------------------------- 水合与资源
  console.log('— 页面水合与资源 —');
  for (const p of PAGES) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    const broken: string[] = [];
    /*
     * 两类 404 属预期，不算失败：
     *   1. `.txt`，被刻意删掉的预取负载；
     *   2. 以 `/` 结尾的目录 URL，那是 Next 对站内链接的预取，在这个只认完整路径的
     *      存储上必然落空。真正的跳转由 pack 注入的点击兜底改写成 index.html，
     *      所以预取落空不影响功能，下面的「站内跳转」小节会把这一点验掉。
     */
    page.on('response', (r) => {
      const u = r.url();
      if (r.status() < 400 || u.includes('.txt') || new URL(u).pathname.endsWith('/')) return;
      broken.push(`${r.status()} ${u.replace(BASE, '')}`);
    });
    page.on('pageerror', (e) => broken.push(`JS 异常 ${e.message.slice(0, 80)}`));
    await page.goto(BASE + p, { waitUntil: 'networkidle' });
    await page.waitForTimeout(1200);
    check(await page.evaluate(HYDRATED), `水合 ${p}`);
    check(broken.length === 0, `无失败请求 ${p}`, [...new Set(broken)].slice(0, 3).join(' | '));
    await page.close();
  }

  // ---------------------------------------------------------------- 排行榜控件
  console.log('\n— 排行榜每个控件 —');
  const lb = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await lb.goto(`${BASE}/leaderboard/index.html`, { waitUntil: 'networkidle' });
  await lb.waitForTimeout(1200);

  const tracks = lb.locator('nav[aria-label="赛道"] button');
  const nTracks = await tracks.count();
  let dead = 0;
  for (let i = 0; i < nTracks; i++) {
    const btn = tracks.nth(i);
    const before = await fingerprint(lb);
    await btn.click({ timeout: 4000 }).catch(() => {});
    await lb.waitForTimeout(220);
    const after = await fingerprint(lb);
    // 第一个按钮是当前赛道，点了本来就不该变
    if (before === after && i > 0) {
      dead += 1;
      console.log(`   赛道无反应：${(await btn.textContent())?.trim()}`);
    }
  }
  check(dead === 0, `${nTracks} 个赛道按钮全部可切换`, dead ? `${dead} 个无反应` : '');

  await tracks.first().click();
  await lb.waitForTimeout(400);

  const controls = lb.locator('section button');
  const nCtl = await controls.count();
  let deadCtl = 0;
  let tested = 0;
  for (let i = 0; i < nCtl; i++) {
    const btn = controls.nth(i);
    if (!(await btn.isVisible().catch(() => false))) continue;
    const label = (await btn.textContent())?.trim().replace(/\s+/g, ' ') ?? '';
    // 「全部」是筛选的默认档，当前就选中它，点了不该有变化
    if (label === '全部') continue;
    tested += 1;
    const before = await fingerprint(lb);
    await btn.click({ timeout: 4000 }).catch(() => {});
    await lb.waitForTimeout(260);
    if (before === (await fingerprint(lb))) {
      deadCtl += 1;
      console.log(`   控件无反应：${label}`);
    }
  }
  check(deadCtl === 0, `${tested} 个筛选控件全部生效`, deadCtl ? `${deadCtl} 个无反应` : '');

  // 前面把每个控件都点过一遍，状态已经很乱，回到干净页面再验输入类控件
  await lb.goto(`${BASE}/leaderboard/index.html`, { waitUntil: 'networkidle' });
  await lb.waitForTimeout(1200);

  const box = lb.locator('section input[type="search"], section input[type="text"]').first();
  const beforeInput = await fingerprint(lb);
  await box.fill('kimi');
  await lb.waitForTimeout(700);
  check(beforeInput !== (await fingerprint(lb)), '筛选框输入生效');
  await box.fill('');
  await lb.waitForTimeout(400);

  for (const [sel, label] of [
    ['input[type="checkbox"]', '复选框'],
    ['select', '下拉框'],
  ] as const) {
    const els = lb.locator(sel);
    for (let i = 0; i < (await els.count()); i++) {
      const el = els.nth(i);
      if (!(await el.isVisible().catch(() => false))) continue;
      const before = await fingerprint(lb);
      if (sel === 'select') await el.selectOption({ index: 1 }).catch(() => {});
      else await el.click().catch(() => {});
      await lb.waitForTimeout(500);
      check(before !== (await fingerprint(lb)), `${label} #${i + 1} 生效`);
    }
  }
  // 厂商下拉面板按需展开校验
  const vendorSummary = lb.locator('details summary', { hasText: /厂商/ }).first();
  if ((await vendorSummary.count()) > 0) {
    await vendorSummary.click();
    await lb.waitForTimeout(300);
    const firstVendorCheck = lb.locator('details ul input[type="checkbox"]').first();
    const hasVendors = (await firstVendorCheck.count()) > 0;
    check(hasVendors, '厂商筛选下拉可按需展开');
    if (hasVendors) {
      const before = await fingerprint(lb);
      await firstVendorCheck.click();
      await lb.waitForTimeout(400);
      check(before !== (await fingerprint(lb)), '厂商多选筛选生效');
    }
  }
  await lb.close();

  // ---------------------------------------------------------------- 按需展开（首页更多厂商 / 时间线历史归档）
  console.log('\n— 按需展开 —');
  const more = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  let moreJsonOk = false;
  const badMoreSprites: string[] = [];
  more.on('response', (r) => {
    if (r.url().includes('plaza-more.json') && r.status() === 200) moreJsonOk = true;
    if (r.url().includes('/sprites/') && r.status() >= 400) badMoreSprites.push(r.url());
  });
  await more.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await more.waitForTimeout(800);
  const moreSummary = more.locator('details summary').first();
  const hasMore = (await moreSummary.count()) > 0;
  check(hasMore, '首页存在折叠区入口');
  if (hasMore) {
    await moreSummary.click();
    await more.waitForTimeout(1200);
    const expandedLinks = await more.locator('details[open] a[href*="model/"]').count();
    check(moreJsonOk, '首页折叠区数据可加载');
    check(expandedLinks > 5, '首页折叠区展开出屋子', `${expandedLinks} 条链接`);
    check(badMoreSprites.length === 0, '首页折叠区精灵图可加载', badMoreSprites.slice(0, 2).join(' | '));
    if (expandedLinks > 0) {
      await more.locator('details[open] a[href*="model/"]').first().click();
      await more.waitForTimeout(1600);
      const ok = await more.evaluate(() => document.body.innerText.length > 400 && !document.body.innerText.includes('not found'));
      check(ok, '首页折叠区屋子可点进详情');
    }
  }
  await more.close();

  const chr = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  let archiveOk = false;
  chr.on('response', (r) => {
    if (r.url().includes('chronicle-archive.json') && r.status() === 200) archiveOk = true;
  });
  await chr.goto(`${BASE}/chronicle/index.html`, { waitUntil: 'networkidle' });
  await chr.waitForTimeout(600);
  const initialChr = await chr.locator('ol > li a[href*="model/"]').count();
  const loadBtn = chr.locator('button', { hasText: /展开更早/ });
  if ((await loadBtn.count()) > 0) {
    await loadBtn.scrollIntoViewIfNeeded();
    await chr.waitForTimeout(1200);
    if ((await loadBtn.count()) > 0) {
      await loadBtn.click().catch(() => {});
      await chr.waitForTimeout(1000);
    }
    const afterChr = await chr.locator('ol > li a[href*="model/"]').count();
    check(archiveOk, '时间线历史归档可加载');
    check(afterChr > initialChr, '时间线历史归档展开成功', `${initialChr} → ${afterChr}`);
  }
  await chr.close();

  // ---------------------------------------------------------------- 站内跳转
  console.log('\n— 站内跳转 —');
  const nav = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  // href 剥过前缀，是不带开头斜杠的相对路径，所以这里不能按 `/model/` 匹配
  const hops: Array<[string, string]> = [
    ['/index.html', 'a[href*="model/"]'],
    ['/leaderboard/index.html', 'a[href*="model/"]'],
    ['/chronicle/index.html', 'a[href*="model/"]'],
    ['/model/deepseek-deepseek-v4-1-flash/index.html', 'a[href*="vendor/"]'],
    ['/index.html', 'a[href*="leaderboard/"]'],
  ];
  for (const [from, sel] of hops) {
    await nav.goto(BASE + from, { waitUntil: 'networkidle' });
    await nav.waitForTimeout(1200);
    const link = nav.locator(sel).first();
    const href = await link.getAttribute('href');
    await link.click().catch(() => {});
    await nav.waitForTimeout(1800);
    const ok = await nav.evaluate(() => document.body.innerText.length > 400 && !document.body.innerText.includes('not found'));
    check(ok, `${from} → ${href?.replace(`/${MOUNT}`, "") ?? "?"}`, ok ? '' : `落在 ${nav.url()}`);
  }
  await nav.close();

  // ---------------------------------------------------------------- 页内锚点
  console.log('\n— 首页页内锚点 —');
  const jump = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await jump.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await jump.waitForTimeout(1200);
  const chip = jump.locator('a[href^="#"]').first();
  const anchor = await chip.getAttribute('href');
  await chip.click();
  await jump.waitForTimeout(900);
  const scrolled = await jump.evaluate(() => window.scrollY > 100);
  check(scrolled && jump.url().includes('#'), `锚点 ${anchor} 能滚动定位`, scrolled ? '' : '页面没动');
  await jump.close();

  // ---------------------------------------------------------------- 总表页控件
  console.log('\n— 总表页控件 —');
  const all = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await all.goto(`${BASE}/leaderboard/all/index.html`, { waitUntil: 'networkidle' });
  await all.waitForTimeout(1200);
  const heads = all.locator('thead th button, thead button');
  const nHead = await heads.count();
  let deadHead = 0;
  for (let i = 0; i < nHead; i++) {
    const before = await fingerprint(all);
    await heads.nth(i).click({ timeout: 4000 }).catch(() => {});
    await all.waitForTimeout(300);
    if (before === (await fingerprint(all))) deadHead += 1;
  }
  check(nHead > 0 && deadHead === 0, `${nHead} 个排序表头可用`, deadHead ? `${deadHead} 个无反应` : '');
  await all.close();

  // ---------------------------------------------------------------- 模型对比
  /*
   * 对比页的数据是运行时 fetch 的，地址由服务端渲染进 HTML 再经 pack 剥前缀，
   * 精灵图地址同理。这两条链路只有在真实挂载路径下才验得出来。
   */
  console.log('\n— 模型对比 —');
  const cmp = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  let dataOk = false;
  const badSprites: string[] = [];
  cmp.on('response', (r) => {
    if (r.url().includes('compare-data.json') && r.status() === 200) dataOk = true;
    if (r.url().includes('/sprites/') && r.status() >= 400) badSprites.push(r.url());
  });
  await cmp.goto(`${BASE}/model/deepseek-deepseek-v4-1-flash/index.html`, { waitUntil: 'networkidle' });
  await cmp.waitForTimeout(1200);
  await cmp.locator('a', { hasText: /加入对比|和已选的/ }).first().click();
  await cmp.waitForTimeout(2000);
  check(cmp.url().includes('compare/index.html?m='), '详情页「加入对比」落到对比页', cmp.url().replace(BASE, ''));
  check(dataOk, '对比数据可加载');
  await cmp.getByLabel('添加要对比的模型').fill('deepseek v4 pro');
  await cmp.waitForTimeout(400);
  await cmp.keyboard.press('Enter');
  await cmp.waitForTimeout(800);
  const cards = await cmp.locator('a[href*="model/"]').filter({ hasText: /DeepSeek/ }).count();
  check(cards >= 2 && cmp.url().includes(','), '对比页能添加第二个模型', `${cards} 张卡 · ${cmp.url().replace(BASE, '')}`);
  const rows = await cmp.getByText('评测跑分').count();
  check(rows > 0, '对比页渲染出跑分区');
  check(badSprites.length === 0, '对比页精灵图可加载', badSprites.slice(0, 2).join(' | '));
  await cmp.locator('a[href*="model/"]').filter({ hasText: /DeepSeek/ }).first().click();
  await cmp.waitForTimeout(1800);
  const back = await cmp.evaluate(() => document.body.innerText.length > 400 && !document.body.innerText.includes('not found'));
  check(back, '对比页点名字回到详情页', back ? '' : `落在 ${cmp.url()}`);
  await cmp.close();

  // ---------------------------------------------------------------- 全局搜索
  console.log('\n— 全局搜索 —');
  const s = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  let indexOk = false;
  s.on('response', (r) => r.url().includes('search-index.json') && r.status() === 200 && (indexOk = true));
  await s.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await s.locator('nav input, input[type="search"]').first().click();
  await s.waitForTimeout(800);
  await s.locator('nav input, input[type="search"]').first().type('deepseek', { delay: 60 });
  await s.waitForTimeout(1000);
  check(indexOk, '搜索索引可加载');
  const results = s.locator('[role="option"], nav li a').filter({ hasText: /DeepSeek|深度求索/i });
  const hits = await results.count();
  check(hits > 3, '搜索能出结果', `${hits} 条`);
  if (hits > 0) {
    await results.first().click();
    await s.waitForTimeout(1800);
    const landed = await s.evaluate(() => document.body.innerText.length > 400);
    check(landed, '搜索结果可点进详情', landed ? '' : `落在 ${s.url()}`);
  }
  await s.close();

  // ---------------------------------------------------------------- B 站 Toy SDK 适配
  console.log('\n— B 站 Toy SDK 适配 —');
  const sdkPage = await browser.newPage({ viewport: { width: 390, height: 844 } });
  let sdkRequested = false;
  await sdkPage.route('**/toy-sdk.js', async (route) => {
    sdkRequested = true;
    await route.fulfill({
      status: 200,
      contentType: 'application/javascript; charset=utf-8',
      body: `
        window.__toyCalls = [];
        window.__toyListeners = [];
        window.toy = {
          getContainerState: function() {
            return Promise.resolve({ safeArea: { top: 48, right: 0, bottom: 34, left: 0 } });
          },
          onContainerChange: function(fn) {
            window.__toyListeners.push(fn);
            return function() {};
          },
          navigate: function(req) {
            window.__toyCalls.push(req);
            return Promise.resolve();
          }
        };
      `,
    });
  });
  await sdkPage.goto(`${BASE}/index.html`, { waitUntil: 'networkidle' });
  await sdkPage.waitForTimeout(800);
  check(sdkRequested, 'HTML 已注入官方 toy-sdk.js');
  const safeMetrics = await sdkPage.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    const header = document.querySelector('header');
    const footer = document.querySelector('footer');
    return {
      varTop: root.getPropertyValue('--toy-safe-top').trim(),
      varBottom: root.getPropertyValue('--toy-safe-bottom').trim(),
      headerTop: header ? getComputedStyle(header).paddingTop : '',
      footerBottom: footer ? getComputedStyle(footer).paddingBottom : '',
    };
  });
  check(
    safeMetrics.varTop === '48px' && safeMetrics.headerTop === '48px',
    'safeArea 顶部留白已应用到页头',
    `${safeMetrics.varTop} / header ${safeMetrics.headerTop}`,
  );
  check(
    safeMetrics.varBottom === '34px' && safeMetrics.footerBottom === '34px',
    'safeArea 底部留白已应用到页脚',
    `${safeMetrics.varBottom} / footer ${safeMetrics.footerBottom}`,
  );
  const dynamicTop = await sdkPage.evaluate(() => {
    const list = (window as unknown as { __toyListeners?: Array<(s: unknown) => void> }).__toyListeners ?? [];
    for (const fn of list) fn({ safeArea: { top: 20, right: 0, bottom: 16, left: 0 } });
    return getComputedStyle(document.documentElement).getPropertyValue('--toy-safe-top').trim();
  });
  check(dynamicTop === '20px', 'onContainerChange 动态更新安全区', dynamicTop);
  await sdkPage.locator('footer a[href*="space.bilibili.com/12890453"]').first().click();
  await sdkPage.waitForTimeout(300);
  const spaceCalls = await sdkPage.evaluate(
    () => (window as unknown as { __toyCalls?: Array<{ type: string; id: string }> }).__toyCalls ?? [],
  );
  check(
    spaceCalls.some((c) => c.type === 'space' && c.id === '12890453'),
    '页脚 UP 主空间走 toy.navigate(space)',
    JSON.stringify(spaceCalls),
  );
  await sdkPage.goto(`${BASE}/model/deepseek-deepseek-v4-1-flash/index.html`, { waitUntil: 'networkidle' });
  await sdkPage.waitForTimeout(800);
  await sdkPage.locator('a[href*="search.bilibili.com"]').first().click();
  await sdkPage.waitForTimeout(300);
  const searchCalls = await sdkPage.evaluate(
    () => (window as unknown as { __toyCalls?: Array<{ type: string; id: string }> }).__toyCalls ?? [],
  );
  check(
    searchCalls.some((c) => c.type === 'search' && /DeepSeek/i.test(c.id)),
    '详情页「查看评测视频」走 toy.navigate(search)',
    JSON.stringify(searchCalls),
  );
  await sdkPage.close();

  await browser.close();
  if (!process.argv.includes('--keep')) server.close();

  console.log(`\n${failures === 0 ? '全部通过，可以发布' : `${failures} 项未通过，先别发`}`);
  process.exit(failures === 0 ? 0 : 1);
}

main();
