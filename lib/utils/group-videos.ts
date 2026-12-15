/**
 * Group search results so the same title from many sources shows as ONE
 * card ("N 源") instead of N near-identical cards. Clicking the card opens
 * the player with all sources attached (groupedSources), where the user
 * picks / switches source.
 *
 * Group key = Taiwan-localized title + year, so 速度与激情9 (2021) and
 * 玩命關頭9 (2021) merge, while a same-name remake from another year
 * stays separate. Grouping runs on the already-filtered list, so the
 * source / type / language / year badge filters keep working and the
 * "N 源" count reflects only the sources still visible.
 */
import type { Video } from '@/lib/types';
import { parseVideoTitle } from './video';
import { toTaiwanTitle } from './tw-title';
import { byCombinedScore } from './quality-score';

export interface GroupedVideo {
  /** Default source opened on click (best quality+smoothness score) */
  representative: Video;
  /** One entry per distinct source, best combined score first */
  videos: Video[];
  /** Display name (representative's raw vod_name; card Taiwanizes it) */
  name: string;
  /** First poster found in the group, if the representative has none */
  poster?: string;
}

/** Normalize a title for grouping: strip quality tags, Taiwanize, fold case/punct. */
export function groupTitleKey(rawTitle: string): string {
  const { cleanTitle } = parseVideoTitle(rawTitle || '');
  return toTaiwanTitle(cleanTitle)
    // full-width -> half-width so ＨＤ / １０８０Ｐ variants fold together
    .replace(/[！-～]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .toLowerCase()
    // bracketed tags anywhere: 【中文字幕】[直播] etc. (parseVideoTitle
    // only strips []); premium sources prefix/suffix these inconsistently
    .replace(/【[^】]*】/g, '')
    .replace(/\([^)]*(?:字幕|高清|完整|hd|4k|1080|720)[^)]*\)/gi, '')
    // leading/trailing dates some sources stamp on the title
    .replace(/^(?:20\d{2}[-./]?\d{1,2}[-./]?\d{1,2})[\s\-_·・:：]*/, '')
    .replace(/[\s\-_·・:：]*(?:20\d{2}[-./]?\d{1,2}[-./]?\d{1,2})$/, '')
    // quality / language tokens anywhere, not just trailing
    .replace(/(?:hd|bd|ts|tc|4k|1080p|720p|國語|中字|中文字幕|中文|字幕|高清|藍光|完整版|未刪減|未删减)/gi, '')
    .replace(/[\s\-_·・:：,，。!！?？'"‘’“”《》〈〉【】[\]()（）/\\|+~～@#*]/g, '');
}

/** Extract a 4-digit year from vod_year ("2025", "2025-01-01", ...). */
export function groupYearKey(vodYear?: string): string {
  const m = (vodYear || '').match(/(?:19|20)\d{2}/);
  return m ? m[0] : '';
}

export interface GroupOptions {
  /** Premium lists: also merge same-poster and title-containment variants */
  fuzzy?: boolean;
}

export function groupVideos(videos: Video[], options: GroupOptions = {}): GroupedVideo[] {
  // Pass 1: bucket by title+year. Entries without a year are held aside:
  // they join the title's only year-bucket when there is exactly one
  // (missing year shouldn't spawn a duplicate card), otherwise they
  // form their own no-year bucket rather than guessing between remakes.
  const buckets = new Map<string, Video[]>();
  const yearless = new Map<string, Video[]>();
  const titleYears = new Map<string, Set<string>>();
  const order: string[] = []; // bucket keys in first-appearance order

  const push = (map: Map<string, Video[]>, key: string, video: Video) => {
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(video);
  };

  for (const video of videos) {
    const title = groupTitleKey(video.vod_name);
    const year = groupYearKey(video.vod_year);
    if (!year) {
      push(yearless, title, video);
      continue;
    }
    const key = `${title}|${year}`;
    if (!buckets.has(key)) order.push(key);
    push(buckets, key, video);
    if (!titleYears.has(title)) titleYears.set(title, new Set());
    titleYears.get(title)!.add(year);
  }

  for (const [title, group] of yearless) {
    const years = titleYears.get(title);
    if (years && years.size === 1) {
      const key = `${title}|${[...years][0]}`;
      for (const video of group) push(buckets, key, video);
    } else {
      const key = `${title}|`;
      if (!buckets.has(key)) order.push(key);
      for (const video of group) push(buckets, key, video);
    }
  }

  if (options.fuzzy) {
    // Union buckets that are clearly the same item under title variants:
    // identical poster URL, or one normalized title containing the other
    // (source added a prefix/suffix phrase). Guards keep distinct
    // episodes apart: containment needs >=80% length ratio and >=8 chars.
    const parent = new Map<string, string>();
    const find = (k: string): string => {
      let r = k;
      while (parent.get(r) && parent.get(r) !== r) r = parent.get(r)!;
      return r;
    };
    const union = (a: string, b: string) => {
      const ra = find(a), rb = find(b);
      if (ra !== rb) parent.set(rb, ra);
    };
    order.forEach((k) => parent.set(k, k));
    const byPoster = new Map<string, string>();
    for (const key of order) {
      for (const v of buckets.get(key)!) {
        if (!v.vod_pic) continue;
        const prev = byPoster.get(v.vod_pic);
        if (prev) union(prev, key); else byPoster.set(v.vod_pic, key);
      }
    }
    const titles = order.map((k) => k.split('|')[0]);
    for (let i = 0; i < order.length; i++) {
      for (let j = i + 1; j < order.length; j++) {
        const a = titles[i], b = titles[j];
        if (!a || !b || a === b) continue;
        const [short, long] = a.length <= b.length ? [a, b] : [b, a];
        if (short.length >= 8 && short.length / long.length >= 0.8 && long.includes(short)) {
          union(order[i], order[j]);
        }
      }
    }
    const merged = new Map<string, Video[]>();
    const mergedOrder: string[] = [];
    for (const key of order) {
      const root = find(key);
      if (!merged.has(root)) { merged.set(root, []); mergedOrder.push(root); }
      merged.get(root)!.push(...buckets.get(key)!);
    }
    buckets.clear();
    merged.forEach((v, k) => buckets.set(k, v));
    order.length = 0;
    order.push(...mergedOrder);
  }

  return order.map((key) => {
    // One entry per distinct source (same source may list the title
    // twice); keep its best-scoring entry so "N 源" counts real sources.
    const bySource = new Map<string, Video>();
    for (const video of [...buckets.get(key)!].sort(byCombinedScore)) {
      if (!bySource.has(video.source)) bySource.set(video.source, video);
    }
    const group = [...bySource.values()];
    const representative = group[0];
    return {
      representative,
      videos: group,
      name: representative.vod_name,
      poster: group.find((v) => v.vod_pic)?.vod_pic,
    };
  });
}
