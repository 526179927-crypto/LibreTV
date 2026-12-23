import type { BrowseItem, BrowsePage, SourceCategory } from './types';

/**
 * Apple CMS（资源站）分类浏览解析：分类目录、分类列表、从列表条目观测分类。
 * 纯函数便于单元测试；请求与缓存由 API 路由层负责。
 */

const MAX_CATEGORIES = 40;
const MAX_DESCRIPTION = 80;

/** 解码常见 HTML 实体（部分源简介为双重编码，最多解两轮） */
function decodeEntities(text: string): string {
  let out = text;
  for (let i = 0; i < 2; i++) {
    out = out
      .replace(/&nbsp;/gi, ' ')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&quot;/gi, '"')
      .replace(/&#39;/g, "'")
      .replace(/&amp;/gi, '&');
  }
  return out;
}

/** 去掉 HTML 标签与实体并压缩空白（简介字段常为 HTML） */
function stripHtml(text: string): string {
  return decodeEntities(text.replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
}

function truncate(text: string, max: number): string {
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function str(value: unknown): string {
  return typeof value === 'string' ? value.trim() : value != null ? String(value) : '';
}

/**
 * 解析 `?ac=list` 顶层 `class` 分类目录：`[{type_id, type_pid, type_name, ...}]`。
 * 无 class / 空数组 / 形状不符 → 空数组（调用方据此判断「无完整分类」）。
 */
export function parseCategoryList(data: unknown): SourceCategory[] {
  if (!data || typeof data !== 'object') return [];
  const raw = (data as { class?: unknown }).class;
  if (!Array.isArray(raw)) return [];
  const out: SourceCategory[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const id = str((item as Record<string, unknown>).type_id);
    const name = str((item as Record<string, unknown>).type_name);
    if (!id || !name || seen.has(id)) continue;
    seen.add(id);
    out.push({ id: id.slice(0, 24), name: name.slice(0, 24) });
    if (out.length >= MAX_CATEGORIES) break;
  }
  return out;
}

/**
 * 从影片列表条目里观测真实出现过的分类（type_id + type_name）。
 * 只反映「列表实际返回」的分类，不是完整目录；调用方需如实标注。
 */
export function observeCategoriesFromList(items: BrowseItem[]): SourceCategory[] {
  const out: SourceCategory[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const name = item.typeName;
    if (!name) continue;
    // 类型名可能在不同条目重复；以名称为主键（部分源不回传 type_id 时仍可用）
    const key = name.slice(0, 24);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: key, name: key });
    if (out.length >= MAX_CATEGORIES) break;
  }
  return out;
}

function toBrowseItem(vod: Record<string, unknown>): BrowseItem {
  const description = str(vod.vod_blurb) || str(vod.vod_des) || stripHtml(str(vod.vod_content));
  return {
    vodId: str(vod.vod_id),
    name: str(vod.vod_name),
    pic: str(vod.vod_pic) || undefined,
    year: str(vod.vod_year) || undefined,
    typeName: str(vod.vod_type) || str(vod.type_name) || undefined,
    remarks: str(vod.vod_remarks) || undefined,
    description: description ? truncate(stripHtml(description), MAX_DESCRIPTION) : undefined,
  };
}

/**
 * 解析分类影片列表（`?ac=videolist&t=...&pg=...`）。
 * 无 list / list 非数组 → 空页；条目缺 vod_id/vod_name 的跳过。
 */
export function parseBrowseList(data: unknown, fallbackPage: number): BrowsePage {
  const empty: BrowsePage = { items: [], page: fallbackPage, pagecount: fallbackPage, total: 0 };
  if (!data || typeof data !== 'object') return empty;
  const root = data as Record<string, unknown>;
  const list = root.list;
  const items: BrowseItem[] = [];
  if (Array.isArray(list)) {
    for (const item of list) {
      if (!item || typeof item !== 'object') continue;
      const browse = toBrowseItem(item as Record<string, unknown>);
      if (!browse.vodId || !browse.name) continue;
      items.push(browse);
    }
  }
  const page = Number.isFinite(parseInt(str(root.page), 10)) ? parseInt(str(root.page), 10) : fallbackPage;
  const rawPagecount = parseInt(str(root.pagecount), 10);
  const pagecount = Number.isFinite(rawPagecount) && rawPagecount >= page ? rawPagecount : page;
  const total = parseInt(str(root.total), 10);
  return {
    items,
    page,
    pagecount,
    total: Number.isFinite(total) ? total : items.length,
  };
}

/** 构造 Apple CMS 分类列表地址；typeId 为空表示全部列表 */
export function buildBrowseUrl(baseUrl: string, typeId: string | undefined, page: number, pageSize: number): string {
  const base = baseUrl.replace(/\/+$/, '');
  const sp = new URLSearchParams({ ac: 'videolist', pg: String(page), pagesize: String(pageSize) });
  if (typeId) sp.set('t', typeId);
  return `${base}?${sp.toString()}`;
}

/** 构造分类目录探测地址（ac=list 顶层带 class） */
export function buildCategoryListUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}?ac=list&pg=1&pagesize=1`;
}

/** 构造分类列表探测地址（全字段，用于观测分类与分页能力） */
export function buildListProbeUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}?ac=videolist&pg=1&pagesize=24`;
}

/** 构造关键词搜索兜底探测地址（确认「仅搜索」可用） */
export function buildSearchProbeUrl(baseUrl: string): string {
  return `${baseUrl.replace(/\/+$/, '')}?ac=videolist&wd=test&pg=1`;
}
