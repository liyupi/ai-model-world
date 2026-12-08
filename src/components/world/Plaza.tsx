import { ModelRoom, NewerNote } from '@/components/character/ModelRoom';
import type { VisualPruning } from '@/lib/derive';
import type { PlazaContinentView } from '@/lib/plaza-server';
import type { PlazaTier } from '@/lib/roster';
import type { Continent } from '@/lib/types';
import { getDict, type Lang } from '@/lib/i18n';
import { SectionFrame } from './SectionFrame';
import { MoreVendors } from './MoreVendors';

/**
 * 广场：国外、国内两个区，各自按厂商实力分成三条街，每条街整行铺满。
 *
 * 每家厂商的当家门面住一间屋子，能力条和人设都写在门口，不点进任何一间就能横向比较。
 *
 * **布局经过三版，每一版的教训都值得留着。**
 *
 * 第一版国外、国内左右两栏。地理隐喻很直接，但国外 26 家、国内 13 家，
 * 右栏第二屏就空了，桌面端一半宽度什么都没有，每栏只排得下三间屋子。
 *
 * 第二版把两区揉进同一条街、用旗子区分。空间用满了，但用户明确要求**分开展示**——
 * 「国内现在什么水平」是一个独立的问题，读者想整块地看，而不是在国外屋子中间找旗子。
 *
 * 第三版两区上下堆叠、各自整行铺满，顶上加了一条贴顶悬浮的「全部 / 国外 / 国内」标签栏。
 * 标签栏后来也撤了：它其实是个筛选器，点「国内」会把国外整块藏起来，
 * 而读者要的只是「快点带我到国内那一段」。现在两区永远都在，
 * 跳转交给页顶那排锚点（`PageJump`）——没有状态、没有 JavaScript、不遮挡任何东西。
 *
 * 所以现在：**两区上下堆叠，各自整行铺满。** 分区回答「哪里的」，
 * 区内的三块路牌回答「多强」，屏幕不留空白，又不用来回滚动。
 */

const CONTINENT_ORDER: Continent[] = ['west', 'east'];

/** 分区底色只用一层从顶边落下来的极淡识别色晕，不画任何线——线会干扰读字 */
const CONTINENT_STYLE: Record<Continent, { accent: string; ground: string }> = {
  west: {
    accent: 'var(--color-west)',
    ground: 'linear-gradient(180deg, rgb(98 182 224 / 0.07), transparent 240px)',
  },
  east: {
    accent: 'var(--color-east)',
    ground: 'linear-gradient(180deg, rgb(226 112 92 / 0.07), transparent 240px)',
  },
};

/** 路牌：像素木牌，钉在每条街的街口 */
function Signpost({ tier, count, lang }: { tier: PlazaTier; count: number; lang: Lang }) {
  const dict = getDict(lang);
  const gold = tier === 'top';
  return (
    <div className="mb-3 flex flex-wrap items-center gap-2" title={dict.plaza.tierHint[tier]}>
      <div
        className="relative border-2 border-[var(--color-ink)] px-2.5 py-0.5 text-[13px] font-semibold leading-tight"
        style={{
          background: gold ? 'var(--color-gold)' : '#7d6238',
          color: gold ? 'var(--color-ink)' : 'var(--color-parchment-lit)',
          boxShadow:
            'inset -2px -2px 0 rgb(0 0 0 / 0.3), inset 2px 2px 0 rgb(255 255 255 / 0.25), 2px 2px 0 rgb(0 0 0 / 0.4)',
        }}
      >
        {dict.plaza.tier[tier]}
        {/* 木牌下面的钉桩 */}
        <span
          className="absolute -bottom-2 left-1/2 h-2 w-1 -translate-x-1/2 bg-[#5b4426]"
          aria-hidden
        />
      </div>
      <span className="text-[12px] text-[var(--color-ghost)]">
        {dict.plaza.vendorCount(count)} · {dict.plaza.tierHint[tier]}
      </span>
    </div>
  );
}

interface PlazaProps {
  continents: PlazaContinentView[];
  pruning: VisualPruning;
  lang: Lang;
  /** 精灵图目录前缀，由服务端用 asset('/sprites/') 算好传入 */
  spritesBase: string;
  /** 折叠区长尾厂商的数据文件地址，由服务端用 asset('/plaza-more.json') 算好传入 */
  moreDataUrl: string;
  /** 精灵图未烘焙皇冠、光环等状态层，需要前端补画 */
  overlaysNeeded: boolean;
}

export function Plaza({
  continents,
  pruning,
  lang,
  spritesBase,
  moreDataUrl,
  overlaysNeeded,
}: PlazaProps) {
  const dict = getDict(lang);
  const byContinent = new Map(continents.map((c) => [c.continent, c]));

  /** 一块大陆：标题 + 三条街 + 按需加载折叠区，整行铺满 */
  const renderContinent = (continent: Continent) => {
    const view = byContinent.get(continent);
    if (!view) return null;
    const style = CONTINENT_STYLE[continent];

    return (
      <div>
        <header className="mb-3 flex items-baseline gap-3 px-1">
          <h2
            id={`region-${continent}`}
            className="scroll-mt-4 font-pixel text-[18px] leading-none tracking-wide"
            style={{ color: style.accent }}
          >
            {dict.continent[continent]}
          </h2>
          <span className="text-[13px] text-[var(--color-ghost)]">
            {dict.plaza.vendorCount(view.featuredCount)}
          </span>
        </header>

        <SectionFrame
          accent={style.accent}
          tint={style.ground}
          scanDelay={continent === 'west' ? '-6s' : '-1.5s'}
          className="px-2 pb-5 pt-4 sm:px-3"
        >
          {view.streets.map((street, i) => (
            <div key={street.tier} className={i > 0 ? 'mt-7 border-t border-white/10 pt-5' : ''}>
              <Signpost tier={street.tier} count={street.cards.length} lang={lang} />
              <div className="flex flex-wrap justify-center gap-x-2 gap-y-5 sm:justify-start sm:gap-x-3 sm:gap-y-6">
                {street.cards.map((card) => (
                  <div key={card.id}>
                    <ModelRoom
                      card={card}
                      lang={lang}
                      spritesBase={spritesBase}
                      overlaysNeeded={overlaysNeeded}
                      pruning={pruning}
                    />
                    {card.newer && <NewerNote model={card.newer} lang={lang} />}
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* 长尾与社区微调厂商按需拉取，既不占首页 HTML 体积，展开后与主力屋完全同款 */}
          {view.othersCount > 0 && (
            <MoreVendors
              continent={continent}
              count={view.othersCount}
              lang={lang}
              dataUrl={moreDataUrl}
              spritesBase={spritesBase}
            />
          )}
        </SectionFrame>
      </div>
    );
  };

  return (
    <div>
      {CONTINENT_ORDER.filter((c) => byContinent.has(c)).map((c, i) => (
        <section key={c} aria-labelledby={`region-${c}`} className={i > 0 ? 'mt-10' : undefined}>
          {renderContinent(c)}
        </section>
      ))}
    </div>
  );
}
