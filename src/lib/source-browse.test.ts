import { describe, expect, it } from 'vitest';
import {
  buildBrowseUrl,
  buildCategoryListUrl,
  buildListProbeUrl,
  buildSearchProbeUrl,
  observeCategoriesFromList,
  parseBrowseList,
  parseCategoryList,
} from './source-browse';
import type { BrowseItem } from './types';

describe('parseCategoryList', () => {
  it('解析 ac=list 顶层 class 数组（完整分类目录）', () => {
    const data = {
      class: [
        { type_id: 1, type_pid: 0, type_name: '电影' },
        { type_id: 2, type_pid: 0, type_name: '电视剧' },
        { type_id: 1, type_pid: 0, type_name: '电影' }, // 重复 type_id 丢弃
        { type_id: 3, type_name: '' }, // 缺名丢弃
      ],
    };
    expect(parseCategoryList(data)).toEqual([
      { id: '1', name: '电影' },
      { id: '2', name: '电视剧' },
    ]);
  });

  it('无 class / class 非数组 / 形状不符 → 空数组', () => {
    expect(parseCategoryList(null)).toEqual([]);
    expect(parseCategoryList({})).toEqual([]);
    expect(parseCategoryList({ class: 'oops' })).toEqual([]);
    expect(parseCategoryList({ class: [null, 42] })).toEqual([]);
  });
});

describe('observeCategoriesFromList', () => {
  it('从列表条目提取真实出现过的分类（非完整目录）', () => {
    const items: BrowseItem[] = [
      { vodId: '1', name: 'A', typeName: '动作片' },
      { vodId: '2', name: 'B', typeName: '动作片' }, // 重复合并
      { vodId: '3', name: 'C', typeName: '剧情片' },
      { vodId: '4', name: 'D' }, // 无类型跳过
    ];
    expect(observeCategoriesFromList(items)).toEqual([
      { id: '动作片', name: '动作片' },
      { id: '剧情片', name: '剧情片' },
    ]);
  });
});

describe('parseBrowseList', () => {
  it('解析分类列表并保留大整数 vod_id、分页信息', () => {
    const data = {
      page: 2,
      pagecount: 9,
      total: 175,
      limit: 20,
      list: [
        {
          // parseCmsJson 会把 16 位以上整数转成字符串（保住精度），此处直接给字符串形态
          vod_id: '629547627293179909',
          vod_name: '测试片',
          vod_pic: 'https://img.example.com/p.jpg',
          vod_year: '2024',
          type_name: '动作片',
          vod_remarks: '更新至3集',
          vod_blurb: '<p>简<b>介</b>内容</p>',
        },
        { vod_id: '', vod_name: '缺 id 丢弃' },
      ],
    };
    const page = parseBrowseList(data, 1);
    expect(page.page).toBe(2);
    expect(page.pagecount).toBe(9);
    expect(page.total).toBe(175);
    expect(page.items).toHaveLength(1);
    expect(page.items[0]).toMatchObject({
      vodId: '629547627293179909',
      name: '测试片',
      pic: 'https://img.example.com/p.jpg',
      year: '2024',
      typeName: '动作片',
      remarks: '更新至3集',
    });
    // 简介去 HTML 并截断
    expect(page.items[0].description).toBe('简 介 内容');
  });

  it('list 为 null / 无 list → 空页，pagecount 不低于当前页', () => {
    expect(parseBrowseList({ list: null, page: 1, pagecount: 0 }, 1)).toMatchObject({
      items: [],
      page: 1,
      pagecount: 1,
    });
    expect(parseBrowseList(undefined, 3).pagecount).toBe(3);
  });

  it('简介解码 HTML 实体（含双重编码）并截断', () => {
    const long = 'x'.repeat(120);
    const page = parseBrowseList(
      {
        list: [
          { vod_id: '1', vod_name: 'A', vod_blurb: '&nbsp;前&nbsp;后' },
          { vod_id: '2', vod_name: 'B', vod_blurb: `<p>${long}</p>` },
        ],
      },
      1
    );
    expect(page.items[0].description).toBe('前 后');
    expect(page.items[1].description).toHaveLength(81); // 80 字 + 省略号
    expect(page.items[1].description?.endsWith('…')).toBe(true);
  });
});

describe('build*Url', () => {
  it('分类列表地址带 t/pg/pagesize，typeId 为空不带 t', () => {
    expect(buildBrowseUrl('https://a.example.com/api.php/provide/vod/', '12', 2, 20)).toBe(
      'https://a.example.com/api.php/provide/vod?ac=videolist&pg=2&pagesize=20&t=12'
    );
    expect(buildBrowseUrl('https://a.example.com/api.php/provide/vod', undefined, 1, 12)).toBe(
      'https://a.example.com/api.php/provide/vod?ac=videolist&pg=1&pagesize=12'
    );
  });

  it('探测地址分别指向 ac=list / ac=videolist', () => {
    expect(buildCategoryListUrl('https://x.test/api.php/provide/vod')).toContain('ac=list');
    expect(buildListProbeUrl('https://x.test/api.php/provide/vod')).toContain('ac=videolist');
    expect(buildSearchProbeUrl('https://x.test/api.php/provide/vod')).toContain('wd=test');
  });
});
