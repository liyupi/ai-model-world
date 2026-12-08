import type { CSSProperties } from 'react';
import { CRESTS } from '@/data/crests';
import { readableOnDark } from '@/lib/color';

/**
 * 厂商家徽。22 枚 12×12 字符画由 scripts/crests/gen-css.ts 编译进外部样式表
 * （src/app/crests.css），这里只输出一枚轻量 <span> 并传入厂商主色 / 高光色变量。
 *
 * 与直接内联 SVG 逐像素等价，但时间线、总表、首页动辄几百枚家徽，
 * 挪到外部 CSS 可直接砍掉数百 KB 的重复 HTML 体积。
 */

interface VendorCrestProps {
  motif: string;
  /** 厂商主色。过暗的会被自动提亮，否则在夜色背景上等于隐形。 */
  accentColor: string;
  /** 显示边长，单位像素。建议取 12 的整数倍以保证像素对齐。 */
  size?: number;
  className?: string;
  title?: string;
}

export function VendorCrest({
  motif,
  accentColor,
  size = 24,
  className = '',
  title,
}: VendorCrestProps) {
  const key = motif in CRESTS ? motif : 'wanderer';
  const style: CSSProperties & { '--c1': string; '--c2': string } = {
    '--c1': readableOnDark(accentColor, 0.18),
    '--c2': readableOnDark(accentColor, 0.55),
  };
  if (size !== 12) {
    style.width = size;
    style.height = size;
  }

  return (
    <span
      className={className ? `vc vc-${key} ${className}` : `vc vc-${key}`}
      style={style}
      title={title}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    />
  );
}
