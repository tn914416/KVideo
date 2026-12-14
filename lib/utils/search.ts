/**
 * Search Utilities
 * Search relevance scoring and optimization
 */

import type { VideoItem } from '@/lib/types';
import { normalizeZh } from '@/lib/utils/zh-convert';
import { titleQueryExpansions, toTaiwanTitle } from '@/lib/utils/tw-title';

/**
 * Check if title contains at least 2 consecutive characters from search query
 * This filters out irrelevant results
 */
export function hasMinimumMatch(title: string, query: string): boolean {
  // Year keyword search (homepage year chips): don't filter by title,
  // the year filter narrows results to that year.
  if (/^\d{4}$/.test(query.trim())) return true;
  const normalizedTitle = normalizeZh(title);
  const normalizedQuery = normalizeZh(query);
  // Taiwan/mainland title equivalents count as a match
  // (query 玩命關頭 matches title 速度与激情 and vice versa).
  const altTitle = normalizeZh(toTaiwanTitle(title));
  for (const q of [normalizedQuery, ...titleQueryExpansions(query).map(normalizeZh)]) {
    for (let i = 0; i <= q.length - 2; i++) {
      const sub = q.slice(i, i + 2);
      if (normalizedTitle.includes(sub) || altTitle.includes(sub)) return true;
    }
  }

  // Extract all 2+ character substrings from query
  for (let i = 0; i <= normalizedQuery.length - 2; i++) {
    const substring = normalizedQuery.slice(i, i + 2);
    if (normalizedTitle.includes(substring)) {
      return true;
    }
  }

  return false;
}

/**
 * Calculate search relevance score
 * Higher score = more relevant to the search query
 */
export function calculateRelevanceScore(item: VideoItem, query: string): number {
  let score = 0;
  const normalizedQuery = normalizeZh(query);
  const normalizedTitle = normalizeZh(item.vod_name);
  const altTitle = normalizeZh(toTaiwanTitle(item.vod_name));
  if (altTitle === normalizedQuery || altTitle.startsWith(normalizedQuery)) score += 500;
  else if (altTitle.includes(normalizedQuery)) score += 200;

  // Split query into words for partial matching
  const queryWords = normalizedQuery.split(/\s+/);

  // 1. Exact title match (highest priority)
  if (normalizedTitle === normalizedQuery) {
    score += 1000;
    return score; // Early return for perfect match
  }

  // 2. Title starts with query (very high priority)
  if (normalizedTitle.startsWith(normalizedQuery)) {
    score += 500;
  }

  // 3. Title contains full query as substring
  if (normalizedTitle.includes(normalizedQuery)) {
    score += 200;

    // Bonus for query appearing earlier in title
    const position = normalizedTitle.indexOf(normalizedQuery);
    score += Math.max(0, 50 - position * 2);
  }

  // 4. All query words present in title
  const allWordsPresent = queryWords.every(word =>
    normalizedTitle.includes(word)
  );
  if (allWordsPresent && queryWords.length > 1) {
    score += 100;
  }

  // 5. Individual word matches
  queryWords.forEach(word => {
    if (word.length < 2) return; // Skip very short words

    if (normalizedTitle.includes(word)) {
      score += 30;

      // Bonus if word is at the start
      if (normalizedTitle.startsWith(word)) {
        score += 20;
      }
    }
  });

  // 6. Actor match
  if (item.vod_actor) {
    const normalizedActor = normalizeZh(item.vod_actor);
    if (normalizedActor.includes(normalizedQuery)) {
      score += 80;
    }
    queryWords.forEach(word => {
      if (word.length >= 2 && normalizedActor.includes(word)) {
        score += 15;
      }
    });
  }

  // 7. Director match
  if (item.vod_director) {
    const normalizedDirector = normalizeZh(item.vod_director);
    if (normalizedDirector.includes(normalizedQuery)) {
      score += 60;
    }
    queryWords.forEach(word => {
      if (word.length >= 2 && normalizedDirector.includes(word)) {
        score += 10;
      }
    });
  }

  // 8. Content/description match (if available)
  if (item.vod_content) {
    const normalizedContent = normalizeZh(item.vod_content);
    if (normalizedContent.includes(normalizedQuery)) {
      score += 20;
    }
  }

  // Year keyword search: exact vod_year match ranks first
  if (/^\d{4}$/.test(normalizedQuery) && item.vod_year?.trim() === normalizedQuery) score += 500;

  // 9. Recent year bonus (favor newer content)
  const currentYear = new Date().getFullYear();
  const itemYear = parseInt(item.vod_year || '0');
  if (itemYear > 0) {
    const yearDiff = currentYear - itemYear;
    if (yearDiff === 0) {
      score += 15; // Current year
    } else if (yearDiff === 1) {
      score += 10; // Last year
    } else if (yearDiff <= 3) {
      score += 5; // Within 3 years
    }
  }

  // 10. Penalty for very long titles (might be less relevant)
  if (item.vod_name.length > 50) {
    score -= 5;
  }

  // 11. Bonus for HD/quality indicators in remarks
  if (item.vod_remarks) {
    const remarks = normalizeZh(item.vod_remarks);
    if (remarks.includes('hd') || remarks.includes('1080') || remarks.includes('4k')) {
      score += 5;
    }
    if (remarks.includes('完结') || remarks.includes('全集')) {
      score += 3;
    }
  }

  return Math.max(0, score); // Ensure non-negative
}

