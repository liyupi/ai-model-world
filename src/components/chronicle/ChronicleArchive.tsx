'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChronicleArchiveData } from '@/lib/chronicle';
import { ChronicleMonths } from './ChronicleMonths';

/**
 * 时间线较早历史月份的按需加载器。
 *
 * 滚近底部时通过 IntersectionObserver 自动无感拉取 `chronicle-archive.json` 并接续
 * 渲染到同一条 `<ol>` 时间轴里；同时提供按钮供手动触发或网络异常时重试。
 */
export function ChronicleArchive({
  archiveUrl,
  remainingModels,
  remainingMonths,
}: {
  archiveUrl: string;
  remainingModels: number;
  remainingMonths: number;
}) {
  const [data, setData] = useState<ChronicleArchiveData | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const sentinelRef = useRef<HTMLLIElement | null>(null);
  const startedRef = useRef(false);

  const load = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    setLoading(true);
    setError(false);
    fetch(archiveUrl)
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json() as Promise<ChronicleArchiveData>;
      })
      .then((d) => {
        setData(d);
        setLoading(false);
      })
      .catch(() => {
        startedRef.current = false;
        setLoading(false);
        setError(true);
      });
  }, [archiveUrl]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          load();
        }
      },
      { rootMargin: '500px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [load]);

  if (data) {
    return <ChronicleMonths buckets={data.buckets} busiest={data.busiest} />;
  }

  return (
    <li ref={sentinelRef} className="relative mb-6">
      <button
        type="button"
        onClick={load}
        disabled={loading}
        className="pixel-button px-3 py-1.5 text-[13px] font-medium text-[var(--color-ink)] disabled:opacity-70"
      >
        {loading
          ? '正在加载更早的发布记录…'
          : error
            ? '加载失败，点击重试'
            : `展开更早的 ${remainingModels} 个模型（${remainingMonths} 个月）`}
      </button>
    </li>
  );
}
