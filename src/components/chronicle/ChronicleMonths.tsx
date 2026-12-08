import Link from 'next/link';
import { VendorCrest } from '@/components/character/VendorCrest';
import type { ChronicleMonth } from '@/lib/chronicle';

/** 时间线月份节点列表，SSR 最新月份与客户端按需展开的历史归档共用这一份渲染。 */
export function ChronicleMonths({
  buckets,
  busiest,
}: {
  buckets: ChronicleMonth[];
  busiest: number;
}) {
  return (
    <>
      {buckets.map((b) => {
        const ratio = b.items.length / busiest;
        const size = 10 + Math.round(ratio * 8);
        const offset = Math.round(ratio * 4);
        return (
          <li key={b.key} className="relative mb-10">
            {/* 时间轴上的节点，大小随当月发布数量变化 */}
            <span
              className="absolute top-2 block bg-[var(--color-gold)]"
              style={{
                left: -22 - offset - 5,
                width: size,
                height: size,
                marginTop: -offset,
                boxShadow: '0 0 8px rgb(242 207 106 / 0.45)',
              }}
              aria-hidden
            />
            <h2 className="flex items-baseline gap-3">
              <span className="font-pixel text-[18px] leading-none text-[var(--color-parchment)]">
                {b.year}.{String(b.month).padStart(2, '0')}
              </span>
              <span className="text-[13px] text-[var(--color-ghost)]">{b.items.length} 个发布</span>
            </h2>

            <div className="mt-3 flex flex-wrap gap-2">
              {b.items.map((m) => (
                <Link
                  key={m.id}
                  href={`/model/${m.slug}/`}
                  title={m.title}
                  className={m.textColor ? 'chr-c' : 'chr-c text-[var(--color-ghost)]'}
                  style={m.textColor ? { color: m.textColor } : undefined}
                >
                  <VendorCrest motif={m.motif} accentColor={m.accentColor} size={13} />
                  <span>{m.name}</span>
                </Link>
              ))}
            </div>
          </li>
        );
      })}
    </>
  );
}
