'use client';

import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { api } from '@/lib/client-api';
import { cn } from '@/lib/utils';
import type { BrowseItem, SearchResponse, SearchResultItem, SourceCapabilities, SourceConfig } from '@/lib/types';
import { DetailModal } from './detail-modal';
import { DoubanCard } from './video-card';
import { useSearchHistory } from './search-history';

/** BrowseItem → 播放器可直接使用的结果项（走现有 /api/detail 与播放线路） */
export function toSearchResultItem(item: BrowseItem, source: SourceConfig): SearchResultItem {
  return {
    sourceKey: source.key,
    sourceName: source.name,
    vodId: item.vodId,
    name: item.name,
    pic: item.pic,
    typeName: item.typeName,
    year: item.year,
    remarks: item.remarks || item.description,
    sourceUrl: source.url,
    isAdult: source.isAdult,
  };
}

/** 单源分类浏览：真实分类 + 影片网格 + 分页；不支持分类时保留关键词搜索 */
export function SourceDetailBrowser({
  source,
  capabilities,
}: {
  source: SourceConfig;
  capabilities: SourceCapabilities;
}) {
  const router = useRouter();
  const searchHistory = useSearchHistory('');
  const [typeId, setTypeId] = useState<string | null>(capabilities.categories[0]?.id ?? null);
  const [page, setPage] = useState(1);
  const [detailItem, setDetailItem] = useState<SearchResultItem | null>(null);
  const [keyword, setKeyword] = useState('');

  const hasCategories = capabilities.categories.length > 0;
  const PAGE_SIZE = 20;

  const browseQuery = useQuery({
    queryKey: ['source-browse', source.url, typeId ?? 'all', page, PAGE_SIZE],
    queryFn: ({ signal }) =>
      api.sourceBrowse(source, { typeId: typeId ?? undefined, page, pageSize: PAGE_SIZE }, signal),
    enabled: hasCategories,
  });

  const items = useMemo(() => {
    const list = browseQuery.data?.items ?? [];
    return list.map((item) => toSearchResultItem(item, source));
  }, [browseQuery.data, source]);

  const searchQuery = useQuery({
    queryKey: ['source-search', source.url, keyword],
    queryFn: ({ signal }) => {
      const sp = new URLSearchParams({ wd: keyword, sources: JSON.stringify([source]), filterAdult: '0' });
      return fetch(`/api/search?${sp.toString()}`, { signal })
        .then(async (res) => {
          if (!res.ok) throw new Error(`请求失败 (${res.status})`);
          return (await res.json()) as SearchResponse;
        });
    },
    enabled: !hasCategories && keyword.length > 0,
    retry: false,
  });

  const runSearch = () => {
    const q = keyword.trim();
    if (!q) return;
    // 保留全站搜索入口：跳到首页统一搜索（聚合所有勾选源），本页只做该源内搜索
    searchHistory.record(q);
    router.push(`/?s=${encodeURIComponent(q)}`, { scroll: false });
  };

  return (
    <section aria-label={`${source.name} 分类浏览`}>
      {/* 源信息条 */}
      <div className="card p-3 mb-4">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-content truncate">{source.name}</h1>
            <p className="text-xs text-faint truncate mt-0.5">{source.url}</p>
          </div>
          <LevelBadge level={capabilities.level} />
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2 text-xs text-muted">
          <span>响应速度：{capabilities.ms} ms</span>
          <span>{capabilities.pagination ? '支持分页' : '未检测到分页'}</span>
          <span>分类：{hasCategories ? `${capabilities.categories.length} 个` : '不支持'}</span>
        </div>
        {capabilities.level === 'observed' && (
          <p className="text-[11px] text-warning mt-1.5">该源未提供完整分类目录，以下为列表实际返回的分类（非完整目录）。</p>
        )}
        {capabilities.level === 'search-only' && (
          <p className="text-[11px] text-warning mt-1.5">该源不支持分类浏览，请使用关键词搜索。</p>
        )}
        {capabilities.level === 'down' && (
          <p className="text-[11px] text-danger mt-1.5">
            该源当前不可用：{capabilities.error || '请求失败'}。可稍后重试，或先用关键词在全站搜索。
          </p>
        )}
      </div>

      {/* 分类标签 */}
      {hasCategories && (
        <div className="channel-scroll flex items-center gap-1.5 overflow-x-auto pb-1 mb-4">
          {capabilities.categories.map((c) => (
            <button
              key={c.id}
              className={cn(
                'shrink-0 px-3 py-1.5 rounded-full text-xs transition-colors whitespace-nowrap',
                typeId === c.id
                  ? 'bg-accent text-on-accent'
                  : 'bg-chip text-muted hover:text-content hover:bg-hover'
              )}
              onClick={() => {
                setTypeId(c.id);
                setPage(1);
              }}
              aria-pressed={typeId === c.id}
            >
              {c.name}
            </button>
          ))}
        </div>
      )}

      {/* 影片列表 */}
      {hasCategories ? (
        <>
          {browseQuery.isError ? (
            <div className="text-center text-sm text-faint py-10">
              <p>影片列表加载失败</p>
              <button className="btn-ghost btn-sm mt-2" onClick={() => void browseQuery.refetch()}>重试</button>
            </div>
          ) : browseQuery.isLoading ? (
            <GridSkeleton />
          ) : items.length === 0 ? (
            <p className="text-center text-sm text-faint py-10">该分类暂无影片</p>
          ) : (
            <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5">
              {items.map((item) => (
                <DoubanCard
                  key={item.vodId}
                  item={{ title: item.name, cover: item.pic ?? '', rating: undefined }}
                  onClick={() => setDetailItem(item)}
                />
              ))}
            </div>
          )}

          {/* 分页：页码 + 总数，支持上下页 */}
          {(browseQuery.data?.pagecount ?? 0) > 1 && (
            <div className="flex items-center justify-center gap-2 mt-5 text-sm">
              <button
                className="btn-ghost btn-sm"
                disabled={page <= 1 || browseQuery.isFetching}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                上一页
              </button>
              <span className="text-muted tabular-nums">
                第 {page} / {browseQuery.data?.pagecount ?? 1} 页
                {browseQuery.data?.total ? ` · 共 ${browseQuery.data.total} 部` : ''}
              </span>
              <button
                className="btn-ghost btn-sm"
                disabled={page >= (browseQuery.data?.pagecount ?? 1) || browseQuery.isFetching}
                onClick={() => setPage((p) => p + 1)}
              >
                下一页
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="border border-dashed border-line rounded-xl p-8 text-center max-w-lg mx-auto">
          <h2 className="text-content font-medium mb-2">该源不支持分类浏览</h2>
          <p className="text-sm text-muted leading-relaxed mb-4">
            未在该源检测到分类目录与分类列表接口，仍可用关键词搜索影片。
          </p>
          <div className="flex items-center gap-2 max-w-md mx-auto">
            <input
              className="input flex-1"
              placeholder="输入关键词，回车在该源内搜索..."
              value={keyword}
              maxLength={100}
              onChange={(e) => setKeyword(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  runSearch();
                }
              }}
              aria-label="在该源内搜索"
            />
            <button className="btn-primary" onClick={runSearch}>
              全站搜索
            </button>
          </div>
          {keyword.length > 0 && (
            <div className="mt-4 text-left">
              {searchQuery.isError ? (
                <p className="text-xs text-faint">搜索失败，可直接用上方「全站搜索」。</p>
              ) : searchQuery.isLoading ? (
                <p className="text-xs text-faint">搜索中...</p>
              ) : (searchQuery.data?.list.length ?? 0) > 0 ? (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                  {searchQuery.data!.list.slice(0, 12).map((item) => (
                    <DoubanCard
                      key={`${item.sourceKey}_${item.vodId}`}
                      item={{ title: item.name, cover: item.pic ?? '', rating: undefined }}
                      onClick={() => setDetailItem(item)}
                    />
                  ))}
                </div>
              ) : (
                <p className="text-xs text-faint">该源内未找到「{keyword}」相关影片。</p>
              )}
            </div>
          )}
        </div>
      )}

      <DetailModal item={detailItem} onClose={() => setDetailItem(null)} />
    </section>
  );
}

/** 能力等级徽章：完整分类 / 观测分类 / 仅搜索 / 已失效 */
export function LevelBadge({ level }: { level: SourceCapabilities['level'] }) {
  const map: Record<SourceCapabilities['level'], { text: string; className: string }> = {
    full: { text: '完整分类', className: 'bg-success/15 text-success' },
    observed: { text: '观测分类', className: 'bg-warning/15 text-warning' },
    'search-only': { text: '仅搜索', className: 'bg-chip text-muted' },
    down: { text: '已失效', className: 'bg-danger/15 text-danger' },
  };
  const m = map[level];
  return <span className={cn('tag font-medium shrink-0', m.className)}>{m.text}</span>;
}

export function GridSkeleton() {
  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5">
      {Array.from({ length: 12 }).map((_, i) => (
        <div key={i}>
          <div className="aspect-[2/3] rounded-lg bg-chip animate-pulse" />
          <div className="h-3 mt-2 rounded bg-chip animate-pulse" />
        </div>
      ))}
    </div>
  );
}
