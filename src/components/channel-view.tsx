'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client-api';
import { cn } from '@/lib/utils';
import { useSearchHistory } from './search-history';
import { DoubanCard } from './video-card';
import { mergeRecommendationPages, nextRecommendationOffset, RECOMMEND_PAGE_SIZE } from '@/lib/recommendation-pages';
import type { ChannelCategory } from '@/lib/channels';
import type { DoubanItem, DoubanSort } from '@/lib/types';

const WEEKDAYS = ['周一', '周二', '周三', '周四', '周五', '周六', '周日'];

type Filter =
  | { label: string; kind: 'douban'; type: 'movie' | 'tv'; tag: string; sort: DoubanSort }
  | { label: string; kind: 'hot'; id: string }
  | { label: string; kind: 'bangumi' };

/** 所有分类均对应真实上游数据；豆瓣「最新/高分」使用豆瓣原生 sort 参数 */
const CATEGORY_FILTERS: Record<ChannelCategory, Filter[]> = {
  movie: [
    { label: '热门', kind: 'douban', type: 'movie', tag: '热门', sort: 'recommend' },
    { label: '最新', kind: 'douban', type: 'movie', tag: '热门', sort: 'time' },
    { label: '高分', kind: 'douban', type: 'movie', tag: '热门', sort: 'rank' },
    { label: '经典', kind: 'douban', type: 'movie', tag: '经典', sort: 'recommend' },
    { label: '华语', kind: 'douban', type: 'movie', tag: '华语', sort: 'recommend' },
    { label: '欧美', kind: 'douban', type: 'movie', tag: '欧美', sort: 'recommend' },
    { label: '韩国', kind: 'douban', type: 'movie', tag: '韩国', sort: 'recommend' },
    { label: '日本', kind: 'douban', type: 'movie', tag: '日本', sort: 'recommend' },
    { label: '动画', kind: 'douban', type: 'movie', tag: '动画', sort: 'recommend' },
  ],
  tv: [
    { label: '热门', kind: 'douban', type: 'tv', tag: '热门', sort: 'recommend' },
    { label: '最新', kind: 'douban', type: 'tv', tag: '热门', sort: 'time' },
    { label: '高分', kind: 'douban', type: 'tv', tag: '热门', sort: 'rank' },
    { label: '国产剧', kind: 'douban', type: 'tv', tag: '国产剧', sort: 'recommend' },
    { label: '美剧', kind: 'douban', type: 'tv', tag: '美剧', sort: 'recommend' },
    { label: '英剧', kind: 'douban', type: 'tv', tag: '英剧', sort: 'recommend' },
    { label: '韩剧', kind: 'douban', type: 'tv', tag: '韩剧', sort: 'recommend' },
    { label: '日剧', kind: 'douban', type: 'tv', tag: '日剧', sort: 'recommend' },
    { label: '港剧', kind: 'douban', type: 'tv', tag: '港剧', sort: 'recommend' },
    { label: '纪录片', kind: 'douban', type: 'tv', tag: '纪录片', sort: 'recommend' },
  ],
  anime: [
    { label: 'Bangumi 新番', kind: 'bangumi' },
    { label: '豆瓣动画', kind: 'douban', type: 'movie', tag: '动画', sort: 'recommend' },
    { label: '日本动画', kind: 'douban', type: 'tv', tag: '日本动画', sort: 'recommend' },
  ],
  variety: [
    { label: '国内综艺', kind: 'hot', id: 'douban_show_chinese' },
    { label: '海外综艺', kind: 'hot', id: 'douban_show_global' },
    { label: '豆瓣综艺', kind: 'douban', type: 'tv', tag: '综艺', sort: 'recommend' },
  ],
};

const TITLES: Record<ChannelCategory, string> = {
  movie: '电影',
  tv: '电视剧',
  anime: '动漫',
  variety: '综艺',
};

/** 频道内容：分类切换 + 真实推荐数据；点击卡片走全站统一搜索与播放线路 */
export function ChannelView({ category }: { category: ChannelCategory }) {
  const router = useRouter();
  const searchHistory = useSearchHistory('');
  const filters = CATEGORY_FILTERS[category];
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => setActiveIndex(0), [category]);
  const active = filters[activeIndex] ?? filters[0];

  const onPick = (title: string) => {
    searchHistory.record(title);
    router.push(`/?s=${encodeURIComponent(title)}`, { scroll: false });
  };

  return (
    <section aria-label={`${TITLES[category]}频道`}>
      <div className="flex items-baseline justify-between mb-3">
        <h1 className="text-xl font-bold text-content">{TITLES[category]}</h1>
        <span className="text-xs text-faint">推荐内容 · 点击卡片搜索播放</span>
      </div>

      {/* 分类标签：横向可滑动，iPhone 竖屏不换行 */}
      <div className="channel-scroll flex items-center gap-1.5 overflow-x-auto pb-1 mb-4">
        {filters.map((f, i) => (
          <button
            key={`${f.label}-${i}`}
            className={cn(
              'shrink-0 px-3 py-1.5 rounded-full text-xs transition-colors whitespace-nowrap',
              i === activeIndex
                ? 'bg-accent text-on-accent'
                : 'bg-chip text-muted hover:text-content hover:bg-hover'
            )}
            onClick={() => setActiveIndex(i)}
            aria-pressed={i === activeIndex}
          >
            {f.label}
          </button>
        ))}
      </div>

      {active.kind === 'douban' && (
        <DoubanChannelList
          key={`${active.type}:${active.tag}:${active.sort}`}
          type={active.type}
          tag={active.tag}
          sort={active.sort}
          onPick={onPick}
        />
      )}
      {active.kind === 'hot' && <HotChannelList key={active.id} id={active.id} onPick={onPick} />}
      {active.kind === 'bangumi' && <BangumiChannelList onPick={onPick} />}
    </section>
  );
}

/** 豆瓣频道列表：首批 50 条 + 滚动/按钮加载更多，缓存按 type/tag/sort 隔离 */
function DoubanChannelList({
  type,
  tag,
  sort,
  onPick,
}: {
  type: 'movie' | 'tv';
  tag: string;
  sort: DoubanSort;
  onPick: (title: string) => void;
}) {
  const loadMoreRef = useRef<HTMLDivElement>(null);
  const query = useInfiniteQuery({
    queryKey: ['channel-douban', type, tag, sort, RECOMMEND_PAGE_SIZE],
    initialPageParam: 0,
    queryFn: ({ pageParam, signal }) => api.douban(type, tag, pageParam, RECOMMEND_PAGE_SIZE, signal, sort),
    getNextPageParam: (last, pages, offset) => nextRecommendationOffset(last, pages, offset),
    retry: false,
  });

  const items = useMemo(() => mergeRecommendationPages(query.data?.pages ?? []), [query.data]);
  const { hasNextPage, isFetching, isFetchNextPageError, fetchNextPage } = query;

  useEffect(() => {
    const target = loadMoreRef.current;
    if (!target || !hasNextPage || isFetching || isFetchNextPageError || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) void fetchNextPage({ cancelRefetch: false });
    }, { rootMargin: '600px 0px' });
    observer.observe(target);
    return () => observer.disconnect();
  }, [hasNextPage, isFetching, isFetchNextPageError, fetchNextPage, type, tag, sort]);

  return (
    <>
      <RecommendGrid
        items={items}
        isLoading={query.isLoading}
        isError={query.isError && items.length === 0}
        onRetry={() => void query.refetch()}
        onPick={onPick}
      />
      {items.length > 0 && (
        <div ref={loadMoreRef} className="text-center text-sm text-muted py-6">
          {query.isFetchingNextPage ? (
            <p role="status">正在加载更多...</p>
          ) : query.isFetchNextPageError ? (
            <div role="status">
              <p>加载更多失败，已加载内容仍可浏览</p>
              <button className="btn-ghost btn-sm mt-2" onClick={() => void fetchNextPage({ cancelRefetch: false })}>
                重试加载更多
              </button>
            </div>
          ) : hasNextPage ? (
            <button className="btn-ghost btn-sm" onClick={() => void fetchNextPage({ cancelRefetch: false })}>
              加载更多
            </button>
          ) : (
            <p role="status">已显示全部 {items.length} 部推荐</p>
          )}
        </div>
      )}
    </>
  );
}

/** 综艺周榜：真实 60s API 数据 */
function HotChannelList({ id, onPick }: { id: string; onPick: (title: string) => void }) {
  const query = useQuery({
    queryKey: ['channel-hot-list', id],
    queryFn: ({ signal }) => api.hotList(id, signal),
  });
  return (
    <RecommendGrid
      items={query.data?.items ?? []}
      isLoading={query.isLoading}
      isError={query.isError}
      onRetry={() => void query.refetch()}
      onPick={onPick}
    />
  );
}

/** Bangumi 每日放送：全部 / 周一~周日筛选 */
function BangumiChannelList({ onPick }: { onPick: (title: string) => void }) {
  const [weekday, setWeekday] = useState<number | 'all'>('all');
  const query = useQuery({
    queryKey: ['bangumi-calendar'],
    queryFn: ({ signal }) => api.bangumiCalendar(signal),
  });

  const items: DoubanItem[] = useMemo(() => {
    if (!query.data) return [];
    return weekday === 'all'
      ? query.data.days.flatMap((d) => d.items)
      : (query.data.days.find((d) => d.weekday === weekday)?.items ?? []);
  }, [query.data, weekday]);

  return (
    <>
      <div className="flex flex-wrap gap-1.5 mb-4">
        <Chip active={weekday === 'all'} onClick={() => setWeekday('all')}>全部</Chip>
        {WEEKDAYS.map((name, i) => (
          <Chip key={name} active={weekday === i + 1} onClick={() => setWeekday(i + 1)}>{name}</Chip>
        ))}
      </div>
      <RecommendGrid
        items={items}
        isLoading={query.isLoading}
        isError={query.isError}
        onRetry={() => void query.refetch()}
        onPick={onPick}
      />
    </>
  );
}

function RecommendGrid({
  items,
  isLoading,
  isError,
  onRetry,
  onPick,
}: {
  items: DoubanItem[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  onPick: (title: string) => void;
}) {
  if (isError) {
    return (
      <div className="text-center text-sm text-faint py-10">
        <p>推荐内容加载失败</p>
        <button className="btn-ghost btn-sm mt-2" onClick={onRetry}>重试</button>
      </div>
    );
  }
  if (isLoading) {
    return (
      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2.5">
        {Array.from({ length: 16 }).map((_, i) => (
          <div key={i}>
            <div className="aspect-[2/3] rounded-lg bg-chip animate-pulse" />
            <div className="h-3 mt-2 rounded bg-chip animate-pulse" />
          </div>
        ))}
      </div>
    );
  }
  if (items.length === 0) {
    return <p className="text-center text-sm text-faint py-10">该分类暂无推荐内容</p>;
  }
  return (
    <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 gap-2.5">
      {items.map((item) => (
        <DoubanCard key={item.id} item={item} onClick={() => onPick(item.title)} />
      ))}
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      className={cn(
        'px-2.5 py-1 rounded-full text-xs transition-colors',
        active ? 'bg-accent text-on-accent' : 'bg-chip text-muted hover:text-content hover:bg-hover'
      )}
      onClick={onClick}
      aria-pressed={active}
    >
      {children}
    </button>
  );
}
