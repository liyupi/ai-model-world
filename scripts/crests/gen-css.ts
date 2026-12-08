/**
 * 由 src/data/crests.ts 生成 src/app/crests.css。
 *
 * 22 枚 12×12 厂商家徽是固定像素网格，用 CSS mask + 外部样式表定义之后，
 * HTML 里每枚家徽从 ~450 B 的内联 SVG 缩成 ~95 B 的 <span>：
 *   - `#`（主色）与 `o`（高光）随厂商配色走 CSS 变量 --c1 / --c2，靠 mask 染色
 *   - `+`（暗部）固定为 rgb(0 0 0 / 0.55)，直接铺在元素背景上
 * 三个字符在 12×12 网格里互斥不重叠，与原内联 SVG 逐像素等价。
 * 并且完全不依赖 <svg><use href="#..."/>，避开了 Toy 静态包注入 <base href="../">
 * 后内页 fragment 引用失效的坑。
 */
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CREST_SIZE, CRESTS, type CrestGrid } from '../../src/data/crests.ts';

const ROOT = join(import.meta.dirname, '..', '..');
const OUT = join(ROOT, 'src', 'app', 'crests.css');

function encodeSvg(svg: string): string {
  return svg
    .replace(/%/g, '%25')
    .replace(/#/g, '%23')
    .replace(/"/g, "'")
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E');
}

function pathFor(grid: CrestGrid, target: string): string {
  let d = '';
  grid.forEach((row, y) => {
    for (let x = 0; x < row.length; ) {
      if (row[x] !== target) {
        x++;
        continue;
      }
      let end = x + 1;
      while (end < row.length && row[end] === target) end++;
      d += `M${x} ${y}h${end - x}v1h-${end - x}z`;
      x = end;
    }
  });
  return d;
}

function maskUrl(d: string, fill = 'black'): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CREST_SIZE} ${CREST_SIZE}" shape-rendering="crispEdges"><path d="${d}" fill="${fill}"/></svg>`;
  return `url("data:image/svg+xml,${encodeSvg(svg)}")`;
}

function main(): void {
  const lines: string[] = [
    '/* 由 scripts/crests/gen-css.ts 自动生成，请勿手改；调整家徽请改 src/data/crests.ts 后跑 npm run assets */',
    '.vc{position:relative;display:inline-block;flex-shrink:0;width:12px;height:12px;image-rendering:pixelated;background-size:100% 100%;background-repeat:no-repeat}',
    '.vc::before,.vc::after{content:"";position:absolute;inset:0;-webkit-mask-size:100% 100%;mask-size:100% 100%;-webkit-mask-repeat:no-repeat;mask-repeat:no-repeat}',
    '.vc::before{background:var(--c1);-webkit-mask-image:var(--m1);mask-image:var(--m1)}',
    '.vc::after{background:var(--c2);-webkit-mask-image:var(--m2);mask-image:var(--m2)}',
  ];

  const noHighlight: string[] = [];

  for (const [motif, grid] of Object.entries(CRESTS)) {
    const d1 = pathFor(grid, '#');
    const d2 = pathFor(grid, 'o');
    const d3 = pathFor(grid, '+');

    const props: string[] = [];
    if (d1) props.push(`--m1:${maskUrl(d1)}`);
    if (d2) props.push(`--m2:${maskUrl(d2)}`);
    else noHighlight.push(`.vc-${motif}::after`);
    if (d3) props.push(`background-image:${maskUrl(d3, 'rgba(0,0,0,.55)')}`);

    lines.push(`.vc-${motif}{${props.join(';')}}`);
  }

  if (noHighlight.length > 0) {
    // mask-image: none 会显示整块实心方块而非隐藏，没有高光像素的家徽直接关掉 ::after
    lines.push(`${noHighlight.join(',')}{display:none}`);
  }

  writeFileSync(OUT, `${lines.join('\n')}\n`);
  console.log(`[crests] ${Object.keys(CRESTS).length} 枚家徽 -> src/app/crests.css (${(Buffer.byteLength(lines.join('\n')) / 1024).toFixed(1)} KB)`);
}

main();
