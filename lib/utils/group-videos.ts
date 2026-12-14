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

export interface GroupedVideo {
  /** Default source opened on click (fastest responding source) */
  representative: Video;
  /** One entry per distinct source, fastest first */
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
    .toLowerCase()
    // trailing quality / language tokens some sources append to the name
    .replace(/(?:[\s\-_·・:：]*(?:hd|bd|ts|tc|4k|1080p|720p|國語|国语|中字|高清|藍光|蓝光|完整版))+$/i, '')
    .replace(/[\s\-_·・:：,，。!！?？'"‘’“”《》〈〉【】[\]()（）]/g, '');
}

/** Extract a 4-digit year from vod_year ("2025", "2025-01-01", ...). */
export function groupYearKey(vodYear?: string): string {
  const m = (vodYear || '').match(/(?:19|20)\d{2}/);
  return m ? m[0] : '';
}

function byLatency(a: Video, b: Video): number {
  if (a.latency === undefined) return 1;
  if (b.latency === undefined) return -1;
  return a.latency - b.latency;
}

export function groupVideos(videos: Video[]): GroupedVideo[] {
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

  return order.map((key) => {
    // One entry per distinct source (same source may list the title
    // twice); keep its fastest entry so "N 源" counts real sources.
    const bySource = new Map<string, Video>();
    for (const video of [...buckets.get(key)!].sort(byLatency)) {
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
