'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client-api';
import { useAppStore } from '@/lib/store';
import { cn } from '@/lib/utils';
import type { SearchResponse, SearchResultItem, SourceConfig } from '@/lib/types';
import { DetailModal } from './detail-modal';
import { DoubanCard } from './video-card';
import { LevelBadge, GridSkeleton, toSearchResultItem } from './source-detail-browser';

/** 数据源浏览总览：全部源懒加载预览 + 单个源独立入口；按源隔离请求与失败 */
export function SourceBrowser() {
  const [view, setView] = useState<'all' | 'single'>('all');
  const customAPIs = useAppStore((s) => s.customAPIs);
  const envSources = useAppStore((s) => s.envSources);
  const [detailItem, setDetailItem] = useState<SearchResultItem | null>(null);

  const sources = [...envSources, ...customAPIs];

  return (
    <section aria-label="数据源浏览">
      <div className="flex items-baseline justify-between mb-3">
        <h1 className="text-xl font-bold text-content">数据源浏览</h1>
        <span className="text-xs text-faint">按源独立浏览，不合并搜索结果</span>
      </div>

      <div className="flex items-center gap-1.5 mb-4">
        <TabButton active={view === 'all'} onClick={() => setView('all')}>
          全部源
        </TabButton>
        <TabButton active={view === 'single'} onClick={() => setView('single')}>
          单个源
        </TabButton>
      </div>

      {sources.length === 0 ? (
        <div className="border border-dashed border-line rounded-xl p-10 text-center max-w-lg mx-auto">
          <h2 className="text-content font-medium mb-2">还没有添加点播源</h2>
          <p className="text-sm text-muted leading-relaxed">
            点击右上角「设置 → 添加 API」，填入 Apple CMS 采集站地址后即可在此按源浏览影片。
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {sources.map((source) => (
            <SourceCard
              key={source.key}
              source={source}
              mode={view}
              onPick={(item) => setDetailItem(item)}
            />
          ))}
        </div>
      )}

      <DetailModal item={detailItem} onClose={() => setDetailItem(null)} />
    </section>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      className={cn(
        'px-3.5 py-1.5 rounded-md text-sm transition-colors',
        active ? 'bg-accent text-on-accent' : 'bg-chip text-muted hover:text-content hover:bg-hover'
      )}
      onClick={onClick}
      aria-pressed={active}
    >
      {children}
    </button>
  );
}

/** 单个源卡片：名称/URL/状态/速度/分类支持；单个源视图可点进完整浏览页 */
function SourceCard({
  source,
  mode,
  onPick,
}: {
  source: SourceConfig;
  mode: 'all' | 'single';
  onPick: (item: SearchResultItem) => void;
}) {
  const capsQuery = useQuery({
    queryKey: ['source-cap', source.url],
    queryFn: ({ signal }) => api.sourceCapabilities(source, signal),
    // 单源失败隔离：不重试到无限，卡片内显示错误即可
    retry: 1,
    staleTime: 30 * 60 * 1000,
  });

  const caps = capsQuery.data;
  const href = `/sources/${encodeURIComponent(source.key)}`;

  return (
    <article className="card p-3">
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <Link href={href} className="font-semibold text-content truncate hover:text-accent">
              {source.name}
            </Link>
            {source.isAdult && <span className="tag bg-pink-500/15 text-pink-600 dark:text-pink-400">18+</span>}
            {capsQuery.isFetching && !caps && <span className="text-xs text-faint">检测中...</span>}
            {caps && <LevelBadge level={caps.level} />}
          </div>
          <p className="text-xs text-faint truncate mt-0.5">{source.url}</p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs text-muted">
            {capsQuery.isError && <span className="text-danger">能力检测失败</span>}
            {caps && (
              <>
                <span>响应速度：{caps.ms} ms</span>
                <span>分类：{caps.categories.length > 0 ? `${caps.categories.length} 个` : '不支持'}</span>
                <span>{caps.pagination ? '支持分页' : '未检测到分页'}</span>
              </>
            )}
            {caps?.error && <span className="text-warning truncate max-w-[240px]">{caps.error}</span>}
          </div>
        </div>
        <div className="flex flex-col items-end gap-1.5 shrink-0">
          <Link href={href} className="btn-ghost btn-sm">
            进入浏览
          </Link>
          {capsQuery.isError && (
            <button className="btn-ghost btn-sm" onClick={() => void capsQuery.refetch()}>
              重试
            </button>
          )}
        </div>
      </div>

      {/* 全部源视图：点击才加载该源第一页预览，避免一次性抓所有源的全部影片 */}
      {mode === 'all' && <SourcePreview source={source} enabled={!!caps && caps.level !== 'down'} onPick={onPick} />}
    </article>
  );
}

function SourcePreview({
  source,
  enabled,
  onPick,
}: {
  source: SourceConfig;
  enabled: boolean;
  onPick: (item: SearchResultItem) => void;
}) {
  const [load, setLoad] = useState(false);
  const [queryKeyword, setQueryKeyword] = useState('');

  const browseQuery = useQuery({
    queryKey: ['source-browse', source.url, 'all', 1, 12],
    queryFn: ({ signal }) => api.sourceBrowse(source, { page: 1, pageSize: 12 }, signal),
    enabled: load && enabled,
    retry: 1,
  });

  const searchQuery = useQuery({
    queryKey: ['source-search-preview', source.url, queryKeyword],
    queryFn: async ({ signal }) => {
      const sp = new URLSearchParams({
        wd: queryKeyword,
        sources: JSON.stringify([source]),
        filterAdult: '0',
      });
      const res = await fetch(`/api/search?${sp.toString()}`, { signal });
      if (!res.ok) throw new Error(`请求失败 (${res.status})`);
      return (await res.json()) as SearchResponse;
    },
    enabled: load && enabled && queryKeyword.length > 0,
    retry: 1,
  });

  const items = (browseQuery.data?.items ?? []).map((item) => toSearchResultItem(item, source));
  const searchItems: SearchResultItem[] = queryKeyword ? (searchQuery.data?.list ?? []) : items;

  return (
    <div className="mt-2.5 pt-2.5 border-t border-line">
      {!load ? (
        <button className="btn-ghost btn-sm" disabled={!enabled} onClick={() => setLoad(true)}>
          {enabled ? '加载预览内容' : '该源暂不可用'}
        </button>
      ) : (
        <>
          <div className="flex items-center gap-2 mb-2">
            <input
              className="input h-8 text-xs flex-1 max-w-xs"
              placeholder="在该源内搜索关键词..."
              value={queryKeyword}
              maxLength={100}
              onChange={(e) => setQueryKeyword(e.target.value)}
              aria-label="在该源内搜索"
            />
            <span className="text-[11px] text-faint">
              {queryKeyword
                ? `“${queryKeyword}” 的结果`
                : `默认展示该源第 1 页 ${items.length} 条`}
            </span>
          </div>

          {browseQuery.isError && !queryKeyword ? (
            <div className="text-xs text-faint">
              预览加载失败：
              {browseQuery.error instanceof Error ? browseQuery.error.message : '请求失败'}
              <button className="btn-ghost btn-sm ml-2" onClick={() => void browseQuery.refetch()}>
                重试
              </button>
            </div>
          ) : (queryKeyword && searchQuery.isError) ? (
            <div className="text-xs text-faint">
              该源内搜索失败，可点「进入浏览」后重试。
            </div>
          ) : (queryKeyword && searchQuery.isLoading) || (!queryKeyword && browseQuery.isLoading) ? (
            <GridSkeleton />
          ) : searchItems.length === 0 ? (
            <p className="text-xs text-faint">{queryKeyword ? `该源内未找到「${queryKeyword}」相关影片` : '该源暂无影片数据'}</p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 gap-2">
              {searchItems.slice(0, 12).map((item) => (
                <DoubanCard
                  key={`${item.sourceKey}_${item.vodId}`}
                  item={{ title: item.name, cover: item.pic ?? '', rating: undefined }}
                  onClick={() => onPick(item)}
                />
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
