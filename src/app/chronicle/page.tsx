import { GroundBackdrop } from '@/components/world/Ground';
import { SiteHeader } from '@/components/world/SiteHeader';
import { ChronicleMonths } from '@/components/chronicle/ChronicleMonths';
import { ChronicleArchive } from '@/components/chronicle/ChronicleArchive';
import { loadSnapshot } from '@/lib/snapshot';
import { splitChronicle } from '@/lib/chronicle';
import { DEFAULT_LANG, getDict } from '@/lib/i18n';
import { asset } from '@/lib/asset';

export const metadata = { title: '时间线' };

/**
 * 时间线。
 *
 * 所有模型按发布日期排成一条河，从最早一直流到今天。
 * 这是全站唯一回答「这些年到底发生了什么」的一屏。
 *
 * 一个数据上的讲究：上游的发布日期有三种精度（日/月/年），
 * 只精确到月的必须显示成「2026 年 1 月」而不是补成 1 号，
 * 否则就是在编造一个不存在的确切日期。
 */
export default function ChroniclePage() {
  const lang = DEFAULT_LANG;
  const dict = getDict(lang);
  const snapshot = loadSnapshot();
  const { busiest, recent, archive, archiveModels } = splitChronicle(snapshot.models, lang);

  return (
    <main className="relative min-h-dvh">
      <GroundBackdrop />
      <div className="relative">
        <SiteHeader current="chronicle" lang={lang} />

        <div className="page-shell pb-16 pt-4">
          <h1 className="pixel-outline mb-2 mt-4 text-2xl sm:text-3xl">{dict.nav.chronicle}</h1>
          <p className="mb-8 text-[14px] leading-relaxed text-[var(--color-ghost)]">
            {snapshot.models.length} 个模型按发布月份排列，最新的在上。彩色名字表示有第三方综合评测成绩。
          </p>

          {/*
            每个月一块面板，模型做成一枚枚带厂商徽记的牌子。
            早先是 12px 的纯文字挤在一起，几百个名字连成一片，读者反馈「太挤了」——
            现在牌子有底色、有边框、有 14px 的字，行距放开，一个月一眼能数清有几个。
          */}
          <ol className="relative border-l-2 border-[var(--color-stone-dark)] pl-5 sm:pl-7">
            <ChronicleMonths buckets={recent} busiest={busiest} />
            {archive.length > 0 && (
              <ChronicleArchive
                archiveUrl={asset('/chronicle-archive.json')}
                remainingModels={archiveModels}
                remainingMonths={archive.length}
              />
            )}
          </ol>
        </div>
      </div>
    </main>
  );
}
