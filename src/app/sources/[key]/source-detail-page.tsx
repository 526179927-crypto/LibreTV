'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/client-api';
import { useAppStore } from '@/lib/store';
import { EmptyState } from '@/components/states';
import { SourceDetailBrowser } from '@/components/source-detail-browser';

/** 单源分类浏览页（数据源浏览 → 进入浏览） */
export function SourceDetailPage({ sourceKey }: { sourceKey: string }) {
  const customAPIs = useAppStore((s) => s.customAPIs);
  const envSources = useAppStore((s) => s.envSources);
  const source = [...envSources, ...customAPIs].find((s) => s.key === sourceKey);

  const capsQuery = useQuery({
    queryKey: ['source-cap', source?.url ?? ''],
    queryFn: ({ signal }) => api.sourceCapabilities(source!, signal),
    enabled: !!source,
    staleTime: 30 * 60 * 1000,
    retry: 1,
  });

  if (!source) {
    return (
      <EmptyState
        icon="alert"
        title="未找到该数据源"
        description="源可能已被删除。返回数据源浏览列表重新选择。"
      />
    );
  }

  return (
    <>
      <nav className="mb-3 text-xs text-muted">
        <Link href="/sources" className="hover:text-accent">
          数据源浏览
        </Link>
        <span className="mx-1.5 text-faint">/</span>
        <span className="text-content">{source.name}</span>
      </nav>

      {capsQuery.isError ? (
        <div className="text-center text-sm text-faint py-10">
          <p>能力检测失败，无法加载分类</p>
          <button className="btn-ghost btn-sm mt-2" onClick={() => void capsQuery.refetch()}>
            重试
          </button>
        </div>
      ) : capsQuery.isLoading || !capsQuery.data ? (
        <div className="text-sm text-faint py-10 text-center" role="status">
          正在检测该源能力（分类、分页、响应速度）...
        </div>
      ) : (
        <SourceDetailBrowser source={source} capabilities={capsQuery.data} />
      )}
    </>
  );
}
