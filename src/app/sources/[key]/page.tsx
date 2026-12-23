import type { Metadata } from 'next';
import { Header } from '@/components/header';
import { SiteFooter } from '@/components/site-footer';
import { SourceDetailPage } from './source-detail-page';

export const metadata: Metadata = {
  title: '数据源浏览',
};

export default async function SourceDetailRoute({
  params,
}: {
  params: Promise<{ key: string }>;
}) {
  const { key } = await params;
  const sourceKey = decodeURIComponent(key);

  return (
    <div className="min-h-screen flex flex-col">
      <Header showSearch />
      <main className="relative flex-1 max-w-6xl w-full mx-auto px-4 py-6">
        <SourceDetailPage sourceKey={sourceKey} />
      </main>
      <SiteFooter />
    </div>
  );
}
