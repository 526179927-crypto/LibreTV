import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Header } from '@/components/header';
import { SiteFooter } from '@/components/site-footer';
import { ChannelView } from '@/components/channel-view';
import { CHANNEL_CATEGORIES, isChannelCategory } from '@/lib/channels';

const TITLES = {
  movie: '电影',
  tv: '电视剧',
  anime: '动漫',
  variety: '综艺',
} as const;

/** 四个频道页预生成静态壳，不增加 Workers 服务端路由 */
export function generateStaticParams() {
  return CHANNEL_CATEGORIES.map((category) => ({ category }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ category: string }>;
}): Promise<Metadata> {
  const { category } = await params;
  return { title: isChannelCategory(category) ? `${TITLES[category]}频道` : '频道' };
}

export default async function ChannelPage({ params }: { params: Promise<{ category: string }> }) {
  const { category } = await params;
  if (!isChannelCategory(category)) notFound();

  return (
    <div className="min-h-screen flex flex-col">
      <Header showSearch />
      <main className="relative flex-1 max-w-6xl w-full mx-auto px-4 py-6">
        <ChannelView category={category} />
      </main>
      <SiteFooter />
    </div>
  );
}
