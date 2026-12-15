import type { AppSettings } from './settings-store';
import { profiledKey } from '@/lib/utils/profile-storage';

export const SEARCH_HISTORY_KEY = 'kvideo-search-history';
export const WATCH_HISTORY_KEY = 'kvideo-watch-history';

export const sortOptions = {
    'default': '預設（相關性＋畫質流暢）',
    'quality-smooth': '畫質＋流暢度最佳',
    'relevance': '按相關性',
    'latency-asc': '延遲低到高',
    'date-desc': '發布時間（新到舊）',
    'date-asc': '發布時間（舊到新）',
    'rating-desc': '按評分（高到低）',
    'name-asc': '按名稱（A-Z）',
    'name-desc': '按名稱（Z-A）',
} as const;

export function exportSettings(settings: AppSettings, includeHistory: boolean = true): string {
    const exportData: Record<string, unknown> = {
        settings,
    };

    if (includeHistory && typeof window !== 'undefined') {
        const searchHistory = localStorage.getItem(profiledKey(SEARCH_HISTORY_KEY));
        const watchHistory = localStorage.getItem(profiledKey(WATCH_HISTORY_KEY));

        if (searchHistory) exportData.searchHistory = JSON.parse(searchHistory);
        if (watchHistory) exportData.watchHistory = JSON.parse(watchHistory);
    }

    return JSON.stringify(exportData, null, 2);
}

import { parseSourcesFromJson, mergeSources } from '@/lib/utils/source-import-utils';

export function importSettings(
    jsonString: string,
    saveSettings: (settings: AppSettings) => void,
    currentSettings?: AppSettings
): boolean {
    try {
        const data = JSON.parse(jsonString);
        let imported = false;

        // Case 1: Full Settings Export
        if (data.settings && typeof data.settings === 'object') {
            saveSettings(data.settings);
            imported = true;
        }

        // Case 2: History only (can be independent)
        if (data.searchHistory && typeof window !== 'undefined') {
            localStorage.setItem(profiledKey(SEARCH_HISTORY_KEY), JSON.stringify(data.searchHistory));
            imported = true;
        }
        if (data.watchHistory && typeof window !== 'undefined') {
            localStorage.setItem(profiledKey(WATCH_HISTORY_KEY), JSON.stringify(data.watchHistory));
            imported = true;
        }

        if (imported) return true;

        // Case 3: Source List (Array or Object wrapper)
        // If we didn't find "settings" key, try to parse the whole thing as sources
        if (currentSettings) {
            try {
                const result = parseSourcesFromJson(jsonString);
                if (result.totalCount > 0) {
                    const newSettings = { ...currentSettings };

                    if (result.normalSources.length > 0) {
                        newSettings.sources = mergeSources(newSettings.sources, result.normalSources);
                    }

                    if (result.premiumSources.length > 0) {
                        newSettings.premiumSources = mergeSources(newSettings.premiumSources, result.premiumSources);
                    }

                    saveSettings(newSettings);
                    return true;
                }
            } catch (e) {
                // Not a valid source format either
            }
        }

        return false;
    } catch {
        return false;
    }
}
