'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import type { YearBadge } from '@/lib/types';

/**
 * Collect and filter by vod_year values from video results.
 * Years are shown newest first; videos without a year are
 * excluded only while a year filter is active.
 * Mirrors useLanguageBadges pattern.
 */
export function useYearBadges<T extends { vod_year?: string }>(videos: T[], initialYears: string[] = []) {
  const [selectedYears, setSelectedYears] = useState<Set<string>>(() => new Set(initialYears));

  const yearBadges = useMemo<YearBadge[]>(() => {
    const yearMap = new Map<string, number>();

    videos.forEach(video => {
      const year = video.vod_year?.trim();
      if (year && /^\d{4}$/.test(year)) {
        yearMap.set(year, (yearMap.get(year) || 0) + 1);
      }
    });

    // Keep preselected years visible even before matching results stream in
    selectedYears.forEach(year => { if (!yearMap.has(year)) yearMap.set(year, 0); });
    return Array.from(yearMap.entries())
      .map(([year, count]) => ({ year, count }))
      .sort((a, b) => b.year.localeCompare(a.year));
  }, [videos, selectedYears]);

  const filteredVideos = useMemo(() => {
    if (selectedYears.size === 0) {
      return videos;
    }
    return videos.filter(video =>
      video.vod_year && selectedYears.has(video.vod_year.trim())
    );
  }, [videos, selectedYears]);

  const toggleYear = useCallback((year: string) => {
    setSelectedYears(prev => {
      const newSet = new Set(prev);
      if (newSet.has(year)) {
        newSet.delete(year);
      } else {
        newSet.add(year);
      }
      return newSet;
    });
  }, []);

  useEffect(() => {
    const availableYears = new Set(yearBadges.map(b => b.year));
    setSelectedYears(prev => {
      const filtered = new Set(
        Array.from(prev).filter(year => availableYears.has(year))
      );
      return filtered.size !== prev.size ? filtered : prev;
    });
  }, [yearBadges]);

  return {
    yearBadges,
    selectedYears,
    filteredVideos,
    toggleYear,
  };
}
