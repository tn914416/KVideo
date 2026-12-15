/**
 * Combined quality + smoothness score for search-result ordering.
 *
 * Quality is inferred from tags sources put in the title / remarks
 * ([4K], 1080P, BD, HD, TS ...). Smoothness uses the source response
 * latency already measured during search (lower = smoother start;
 * it is a proxy, not measured stream throughput).
 *
 * Combined = quality 55% + smoothness 45%, so a very slow 4K source
 * ranks below a fast 1080P one, and a fast TS/搶先版 never beats a
 * reasonably responsive HD source.
 */
import type { VideoItem } from '@/lib/types';
import { normalizeZh } from './zh-convert';

/** 0-100. Unknown quality is neutral (50, most sources are unlabeled HD), not buried. */
export function qualityScore(video: Pick<VideoItem, 'vod_name' | 'vod_remarks'>): number {
  const text = normalizeZh(`${video.vod_name || ''} ${video.vod_remarks || ''}`).toLowerCase();
  if (/(4k|2160p?|uhd|超高清|超清)/.test(text)) return 100;
  if (/(1080p?|fhd|全高清)/.test(text)) return 85;
  if (/(blu-?ray|bdrip|蓝光|藍光|\bbd\b)/.test(text)) return 80;
  if (/(720p?|\bhd\b|高清)/.test(text)) return 65;
  if (/(dvd|480p?)/.test(text)) return 45;
  if (/(\bts\b|\btc\b|抢先|槍版|枪版|预告|預告|样本|樣本)/.test(text)) return 10;
  return 50;
}

/** 0-100 from source latency ms. Unknown latency is neutral (55). */
export function smoothnessScore(latency?: number): number {
  if (latency === undefined || latency === null || Number.isNaN(latency)) return 55;
  if (latency <= 300) return 100;
  if (latency <= 500) return 90;
  if (latency <= 1000) return 75;
  if (latency <= 2000) return 55;
  if (latency <= 4000) return 35;
  if (latency <= 8000) return 15;
  return 5;
}

export function combinedScore(video: VideoItem): number {
  return qualityScore(video) * 0.55 + smoothnessScore(video.latency) * 0.45;
}

/** Comparator: best combined score first, latency breaks ties. */
export function byCombinedScore(a: VideoItem, b: VideoItem): number {
  const diff = combinedScore(b) - combinedScore(a);
  if (diff !== 0) return diff;
  return (a.latency ?? 99999) - (b.latency ?? 99999);
}
