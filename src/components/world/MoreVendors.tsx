'use client';

import { useState } from 'react';
import { ModelRoom, NewerNote } from '@/components/character/ModelRoom';
import type { PlazaMoreData } from '@/lib/plaza-data';
import type { Continent } from '@/lib/types';
import { getDict, type Lang } from '@/lib/i18n';

/**
 * 首页折叠区（「其他 N 家厂商」）。
 *
 * 长尾与社区微调厂商默认收起，随上游持续增长。改在点开时才按需拉取
 * `plaza-more.json` 并复用同一套 ModelRoom 渲染，既不牺牲展开后的体验，
 * 又让首页 HTML 体积与长尾厂商数量彻底脱钩。
 */

let cached: Promise<PlazaMoreData> | null = null;

function loadMore(url: string): Promise<PlazaMoreData> {
  if (!cached) {
    cached = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      return r.json() as Promise<PlazaMoreData>;
    });
  }
  return cached;
}

export function MoreVendors({
  continent,
  count,
  lang,
  dataUrl,
  spritesBase,
}: {
  continent: Continent;
  count: number;
  lang: Lang;
  dataUrl: string;
  spritesBase: string;
}) {
  const dict = getDict(lang);
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<PlazaMoreData | null>(null);
  const [error, setError] = useState(false);

  const onToggle = (isOpen: boolean) => {
    setOpen(isOpen);
    if (!isOpen || data) return;
    setError(false);
    loadMore(dataUrl)
      .then((d) => setData(d))
      .catch(() => {
        cached = null;
        setError(true);
      });
  };

  const cards = data?.byContinent[continent] ?? null;

  return (
    <details
      className="mt-6 border-t border-white/10 pt-4"
      onToggle={(e) => onToggle(e.currentTarget.open)}
    >
      <summary className="cursor-pointer list-none text-[13px] text-[var(--color-ghost)] hover:text-[var(--color-parchment)]">
        ▸ {dict.plaza.moreVendors(count)}
      </summary>
      {open &&
        (error ? (
          <p className="mt-4 text-[13px] text-[var(--color-ghost)]">
            加载失败，请收起后重试。
          </p>
        ) : cards == null ? (
          <p className="mt-4 text-[13px] text-[var(--color-ghost)]">加载中…</p>
        ) : (
          <div className="mt-4 flex flex-wrap justify-center gap-x-2 gap-y-5 sm:justify-start sm:gap-x-3 sm:gap-y-6">
            {cards.map((card) => (
              <div key={card.id}>
                <ModelRoom
                  card={card}
                  lang={lang}
                  spritesBase={spritesBase}
                  overlaysNeeded={data!.overlaysNeeded}
                  pruning={data!.pruning}
                />
                {card.newer && <NewerNote model={card.newer} lang={lang} />}
              </div>
            ))}
          </div>
        ))}
    </details>
  );
}
