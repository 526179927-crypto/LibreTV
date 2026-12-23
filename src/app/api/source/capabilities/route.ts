import { NextResponse } from 'next/server';
import { guardRequest } from '@/lib/api-guard';
import { cmsRequestHeaders, parseCmsJson } from '@/lib/cms-parser';
import { fetchUpstream, getCache, setCache } from '@/lib/fetch-utils';
import { checkUpstreamAllowed } from '@/lib/ssrf';
import {
  buildCategoryListUrl,
  buildListProbeUrl,
  buildSearchProbeUrl,
  observeCategoriesFromList,
  parseBrowseList,
  parseCategoryList,
} from '@/lib/source-browse';
import type { SourceCapabilities, SourceConfig, SourceCategory } from '@/lib/types';

export const runtime = 'nodejs';

/** 能力探测缓存：30 分钟（分类目录与响应速度变化不频繁） */
const CAP_TTL = 30 * 60 * 1000;
const STEP_TIMEOUT = 8000;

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

async function tryParseJson(url: string, signal?: AbortSignal): Promise<unknown> {
  const res = await fetchUpstream(url, {
    timeoutMs: STEP_TIMEOUT,
    headers: cmsRequestHeaders(),
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return parseCmsJson(await res.text());
}

/**
 * 单点播源能力探测：分类目录 → 分类列表（观测分类 + 分页）→ 关键词搜索兜底。
 * 三步都失败视为「已失效」；单源失败不影响其他源（前端逐源独立请求）。
 */
async function detect(source: SourceConfig): Promise<SourceCapabilities> {
  const start = Date.now();
  const base = source.url.replace(/\/+$/, '');
  const verdict = await checkUpstreamAllowed(base);
  if (!verdict.ok) {
    return { ok: false, ms: Date.now() - start, level: 'down', categories: [], pagination: false, error: verdict.reason };
  }

  let lastError = '';
  let categories: SourceCategory[] = [];
  let pagination = false;

  // 1) 完整分类目录：ac=list 顶层 class
  try {
    const data = await tryParseJson(buildCategoryListUrl(base));
    categories = parseCategoryList(data);
    if (categories.length > 0) {
      return {
        ok: true,
        ms: Date.now() - start,
        level: 'full',
        categories,
        pagination: true, // 完整目录源普遍支持分页；browse 接口会用真实 pagecount 校正
      };
    }
  } catch (err) {
    lastError = err instanceof Error ? err.message : '分类目录请求失败';
  }

  // 2) 分类列表：从真实返回条目观测分类，顺便看分页能力
  try {
    const data = await tryParseJson(buildListProbeUrl(base));
    const page = parseBrowseList(data, 1);
    if (page.items.length > 0) {
      categories = observeCategoriesFromList(page.items);
      pagination = page.pagecount > 1 || page.total > page.items.length;
      return {
        ok: true,
        ms: Date.now() - start,
        level: 'observed',
        categories,
        pagination,
      };
    }
  } catch (err) {
    lastError = err instanceof Error ? err.message : '列表请求失败';
  }

  // 3) 仅关键词搜索：至少确认搜索可用（不伪造分类）
  try {
    const data = await tryParseJson(buildSearchProbeUrl(base));
    const page = parseBrowseList(data, 1);
    return {
      ok: true,
      ms: Date.now() - start,
      level: 'search-only',
      categories: [],
      pagination: page.pagecount > 1,
    };
  } catch (err) {
    lastError = err instanceof Error ? err.message : lastError || '所有接口均不可用';
  }

  return {
    ok: false,
    ms: Date.now() - start,
    level: 'down',
    categories: [],
    pagination: false,
    error: lastError || '所有接口均不可用',
  };
}

/** 数据源能力探测：POST body { source } 或 GET ?source=JSON */
export async function POST(req: Request) {
  const guarded = guardRequest(req);
  if (guarded) return guarded;

  let source: SourceConfig | null = null;
  try {
    const body = (await req.json()) as { source?: SourceConfig };
    source = body.source && /^https?:\/\//.test(body.source.url || '') ? body.source : null;
  } catch {
    source = null;
  }
  if (!source) {
    return NextResponse.json({ error: '无效的点播源配置' }, { status: 400 });
  }

  const cacheKey = `source:cap:${source.url}`;
  const cached = getCache<SourceCapabilities>(cacheKey);
  if (cached) return NextResponse.json(cached);

  try {
    const caps = await detect(source);
    setCache(cacheKey, caps, CAP_TTL);
    return NextResponse.json(caps);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '能力探测失败' },
      { status: 502 }
    );
  }
}

export async function GET(req: Request) {
  const guarded = guardRequest(req);
  if (guarded) return guarded;

  const source = parseSource(new URL(req.url).searchParams.get('source'));
  if (!source) {
    return NextResponse.json({ error: '无效的点播源配置' }, { status: 400 });
  }

  const cacheKey = `source:cap:${source.url}`;
  const cached = getCache<SourceCapabilities>(cacheKey);
  if (cached) return NextResponse.json(cached);

  try {
    const caps = await detect(source);
    setCache(cacheKey, caps, CAP_TTL);
    return NextResponse.json(caps);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '能力探测失败' },
      { status: 502 }
    );
  }
}
