/** 全站频道导航：桌面横排、手机竖屏横向滑动，与首页推荐内容隔离 */
export const CHANNEL_NAV = [
  { key: 'home', label: '首页', href: '/' },
  { key: 'movie', label: '电影', href: '/channel/movie' },
  { key: 'tv', label: '电视剧', href: '/channel/tv' },
  { key: 'anime', label: '动漫', href: '/channel/anime' },
  { key: 'variety', label: '综艺', href: '/channel/variety' },
  { key: 'sources', label: '数据源', href: '/sources' },
  { key: 'live', label: '直播', href: '/live' },
] as const;

export type ChannelKey = (typeof CHANNEL_NAV)[number]['key'];

/** 四个静态频道页的参数白名单（直播直接复用 /live，数据源浏览另建页面） */
export const CHANNEL_CATEGORIES = ['movie', 'tv', 'anime', 'variety'] as const;
export type ChannelCategory = (typeof CHANNEL_CATEGORIES)[number];

export function isChannelCategory(value: string): value is ChannelCategory {
  return (CHANNEL_CATEGORIES as readonly string[]).includes(value);
}
