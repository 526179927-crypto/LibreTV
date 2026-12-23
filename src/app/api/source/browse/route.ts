import { NextResponse } from 'next/server';
import { guardRequest } from '@/lib/api-guard';
import { cmsRequestHeaders, parseCmsJson } from '@/lib/cms-parser';
import { fetchUpstream, getCache, setCache } from '@/lib/fetch-utils';
import { checkUpstreamAllowed } from '@/lib/ssrf';
import { buildBrowseUrl, parseBrowseList } from '@/lib/source-browse';
import type { BrowsePage, SourceConfig } from '@/lib/types';

export const runtime = 'nodejs';

/** 分类列表缓存：90 秒（翻页/换分类都会命中缓存，不打爆源站） */
const BROWSE_CACHE_TTL = 90 * 1000;
const MAX_PAGE_SIZE = 30;

function parseSource(raw: string | null): SourceConfig | null {
  if (!raw) return null;
  try {
    const obj = JSON.parse(raw) as SourceConfig;
    if (!obj || !/^https?:\/\//.test(obj.url || '')) return null;
    return obj;
  } catch {
    return null;
  }
}

/**
 * 按分类拉取单源影片列表（分页由源真实 pagecount 决定）。
 * 只在用户进入该源时请求，绝不抓取所有源的全部影片。
 */
export async function GET(req: Request) {
  const guarded = guardRequest(req);
  if (guarded) return guarded;

  const url = new URL(req.url);
  const source = parseSource(url.searchParams.get('source'));
  const typeId = (url.searchParams.get('typeId') || '').trim().slice(0, 24);
  const page = Math.max(1, parseInt(url.searchParams.get('pg') || '1', 10) || 1);
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, parseInt(url.searchParams.get('pagesize') || '20', 10) || 20));

  if (!source) {
    return NextResponse.json({ error: '无效的点播源配置' }, { status: 400 });
  }

  const base = source.url.replace(/\/+$/, '');
  const cacheKey = `source:browse:${base}:${typeId || 'all'}:${page}:${pageSize}`;
  const cached = getCache<BrowsePage>(cacheKey);
  if (cached) return NextResponse.json(cached);

  try {
    // 用户可控地址发起服务端请求，先过 SSRF 校验（协议白名单 + 内网/保留地址）
    const verdict = await checkUpstreamAllowed(base);
    if (!verdict.ok) {
      return NextResponse.json({ error: verdict.reason }, { status: 400 });
    }

    const api = buildBrowseUrl(base, typeId || undefined, page, pageSize);
    const res = await fetchUpstream(api, { timeoutMs: 10000, headers: cmsRequestHeaders() });
    if (!res.ok) {
      return NextResponse.json({ error: `源站返回 HTTP ${res.status}` }, { status: 502 });
    }

    const data = parseCmsJson(await res.text());
    const browse = parseBrowseList(data, page);
    // 部分源 pagesize 不生效（仍返回默认 20 条），按实际条数回填 total 下限，便于分页控件判断
    if (browse.total < browse.items.length) browse.total = browse.items.length;
    setCache(cacheKey, browse, BROWSE_CACHE_TTL);
    return NextResponse.json(browse);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '分类列表获取失败' },
      { status: 502 }
    );
  }
}
