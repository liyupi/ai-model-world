import type { ModelRecord } from '@/lib/types';

/**
 * 屋子名牌下面那一行硬指标。
 *
 * 为什么需要它：像素小人身上能承载的差异有限，而且真正高覆盖率的字段
 * （上下文 74%、价格 62%、感官 74%）用形象表达要么看不清、要么会撞车。
 * 一行「1M · $15 · 眼耳」比十个视觉隐喻更快回答「这俩到底差在哪」。
 *
 * 6 枚 8×8 像素图标定义在 globals.css（.si-*），用 currentColor 随厂商色染色，
 * 与内联 SVG 逐像素等价，同时避免在首页几十间屋子里重复展开上百段 <svg>。
 */

function Icon({ kind, title }: { kind: string; title: string }) {
  return <span className={`si si-${kind}`} role="img" aria-label={title} title={title} />;
}

function shortContext(tokens: number | null): string | null {
  if (tokens == null) return null;
  if (tokens >= 1_000_000) {
    const m = tokens / 1_000_000;
    return `${m % 1 === 0 ? m : m.toFixed(1)}M`;
  }
  return `${Math.round(tokens / 1000)}K`;
}

function shortPrice(usd: number | null): string | null {
  if (usd == null || usd <= 0) return null;
  if (usd < 1) return `$${usd.toFixed(2)}`;
  if (usd < 10) return `$${usd.toFixed(1)}`;
  return `$${Math.round(usd)}`;
}

/** StatRow 真正消费的字段子集，方便首页折叠区按需加载时只传轻量 JSON */
export type StatRowModel = Pick<
  ModelRecord,
  'contextWindow' | 'pricing' | 'modalities' | 'capabilities' | 'openWeights'
>;

export interface StatRowProps {
  model: StatRowModel;
  accent: string;
  /**
   * 是否显示上下文与价格的数字。
   *
   * 广场卡片上关掉：这两个数已经由能力条里的「记性」和「便宜」承载，
   * 而且条子还额外给出了「在同代模型里算大还是算小」这层信息，比裸数字有用。
   * 再印一遍只会挤占本就不宽裕的卡片宽度。详情页仍然全都显示。
   */
  numbers?: boolean;
  /**
   * 广场上出现率过高、已经失去区分价值的图标。
   * 实测「会用工具」74%、「会深思」69%——满屏都有等于没有。
   * 由 buildVisualPruning 自校准判定，详情页传空对象即可全部显示。
   */
  prune?: { toolIcon?: boolean; thinkIcon?: boolean };
}

export function StatRow({ model, accent, numbers = true, prune }: StatRowProps) {
  const ctx = shortContext(model.contextWindow);
  const price = shortPrice(model.pricing.outputPerMTok);
  const input = new Set(model.modalities.input);
  const output = new Set(model.modalities.output);

  const icons: Array<{ kind: string; title: string }> = [];
  if (input.has('image')) icons.push({ kind: 'eye', title: '能看图' });
  if (input.has('audio') || output.has('audio')) icons.push({ kind: 'ear', title: '能听声' });
  if (output.has('image')) icons.push({ kind: 'brush', title: '能画图' });
  if (model.capabilities.reasoning === true && !prune?.thinkIcon) {
    icons.push({ kind: 'think', title: '会深思' });
  }
  if (model.capabilities.toolCall === true && !prune?.toolIcon) {
    icons.push({ kind: 'tool', title: '会用工具' });
  }
  if (model.openWeights === true) icons.push({ kind: 'key', title: '开源权重' });

  return (
    <div className="flex items-center gap-2 text-[13px] leading-tight">
      {numbers && (
        <>
          <span
            className="tabular-nums text-[var(--color-parchment)]"
            title={ctx ? `上下文窗口 ${model.contextWindow!.toLocaleString()} tokens` : '上下文窗口未知'}
          >
            {ctx ?? '—'}
          </span>
          <span
            className="tabular-nums text-[var(--color-gold)]"
            title={price ? `输出 ${model.pricing.outputPerMTok} 美元每百万 tokens` : '无公开报价'}
          >
            {price ?? '—'}
          </span>
        </>
      )}
      {icons.length > 0 && (
        <span
          className={numbers ? 'ml-auto flex items-center gap-1' : 'flex items-center gap-1'}
          style={{ color: accent }}
        >
          {icons.map((ic) => (
            <Icon key={ic.kind} kind={ic.kind} title={ic.title} />
          ))}
        </span>
      )}
    </div>
  );
}
