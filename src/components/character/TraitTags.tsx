import type { Trait } from '@/lib/traits';

/**
 * 特征标签牌。
 *
 * 刻意做得比屋里其它元素都醒目——这是整间屋子最先该被读到的东西。
 * 颜色分五档：金色是榜首类，绿色是「便宜、新、开源」这类好消息，
 * 蓝色是能力，红色是贵，灰色是老与退役。
 * 配色与硬边框样式定义在 globals.css（.trait-tag / .trait-*），避免每块牌子重复内联 style。
 */

export function TraitTags({ traits }: { traits: Trait[] }) {
  if (traits.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {traits.map((t, i) => (
        <span
          key={t.id}
          title={t.title}
          // 标签是中文短句，必须用无衬线体。
          // 窄屏屋子只有 172px，第三块牌子会折到第二行把整排卡片的基线撑歪，所以只在 sm 以上露面。
          className={`trait-tag trait-${t.tone}${i >= 2 ? ' hidden sm:inline' : ''}`}
        >
          {t.label}
        </span>
      ))}
    </div>
  );
}
