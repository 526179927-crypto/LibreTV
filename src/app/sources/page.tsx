import type { Metadata } from 'next';
import { Header } from '@/components/header';
import { SiteFooter } from '@/components/site-footer';
import { SourceBrowser } from '@/components/source-browser';

export const metadata: Metadata = {
  title: '数据源浏览',
  description: '按数据源独立浏览各采集站影片，查看分类、分页与源状态。',
};

export default function SourcesPage() {
  return (
    <div className="min-h-screen flex flex-col">
      <Header showSearch />
      <main className="relative flex-1 max-w-6xl w-full mx-auto px-4 py-6">
        <SourceBrowser />
      </main>
      <SiteFooter />
    </div>
  );
}
