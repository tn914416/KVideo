import type {
    VideoSource,
    VideoItem,
    ApiSearchResponse,
} from '@/lib/types';
import { fetchWithTimeout, withRetry } from './http-utils';
import { queryVariants } from '@/lib/utils/zh-convert';
import { titleQueryExpansions } from '@/lib/utils/tw-title';
/**
 * Search videos from a single source with one exact query string
 */
async function fetchSourcePage(
    query: string,
    source: VideoSource,
    page: number = 1
): Promise<{ results: VideoItem[]; source: string; responseTime: number; pagecount: number }> {
    const startTime = Date.now();

    const url = new URL(`${source.baseUrl}${source.searchPath}`);
    url.searchParams.set('ac', 'detail');
    url.searchParams.set('wd', query);
    url.searchParams.set('pg', page.toString());

    try {
        const response = await withRetry(async () => {
            const res = await fetchWithTimeout(url.toString(), {
                method: 'GET',
                headers: {
                    'User-Agent': 'Mozilla/5.0',
                    ...source.headers,
                },
            }, 8000);

            if (!res.ok) {
                throw new Error(`HTTP ${res.status}: ${res.statusText}`);
            }

            return res;
        }, 1); // one retry only: a dead source must not hold the stream

        const data: ApiSearchResponse = await response.json();

        if (data.code !== 1 && data.code !== 0) {
            throw new Error(data.msg || 'Invalid API response');
        }

        const results: VideoItem[] = (data.list || []).map(item => ({
            ...item,
            source: source.id,
        }));

        return {
            results,
            source: source.id,
            responseTime: Date.now() - startTime,
            pagecount: data.pagecount ?? 1,
        };
    } catch (error) {
        console.error(`Search failed for source ${source.name}:`, error);
        throw {
            code: 'SEARCH_FAILED',
            message: `Failed to search from ${source.name}`,
            source: source.id,
            retryable: true,
        };
    }
}


/**
 * Search one source, sending the query exactly as entered first.
 * Script variants (Simplified / Traditional) and Taiwan/Mainland
 * title expansions are only sent afterwards, one at a time, while
 * the merged result set is still empty or very small. This keeps
 * Traditional queries able to reach mostly-Simplified sources (and
 * 玩命關頭 able to reach 速度与激情) without doubling the request
 * load on every one of the ~56 sources when the original query
 * already works.
 */
const ENOUGH_RESULTS = 3;

async function searchVideosBySource(
    query: string,
    source: VideoSource,
    page: number = 1
): Promise<{ results: VideoItem[]; source: string; responseTime: number; pagecount: number }> {
    const original = query.trim();
    // Title expansions first (most likely to unlock a source that
    // uses the other region's title), then script variants.
    const fallbacks = [...new Set([
        ...titleQueryExpansions(original).flatMap(q => queryVariants(q)),
        ...queryVariants(original).slice(1),
    ])].filter(variant => variant !== original);

    const startTime = Date.now();
    const seen = new Set<string>();
    const results: VideoItem[] = [];
    let pagecount = 1;
    let succeeded = false;
    let firstError: unknown;

    for (const variant of [original, ...fallbacks]) {
        if (succeeded && results.length >= ENOUGH_RESULTS) break;
        try {
            const value = await fetchSourcePage(variant, source, page);
            succeeded = true;
            pagecount = Math.max(pagecount, value.pagecount);
            for (const item of value.results) {
                const key = String(item.vod_id);
                if (!seen.has(key)) {
                    seen.add(key);
                    results.push(item);
                }
            }
        } catch (error) {
            firstError ??= error;
        }
    }

    if (!succeeded) {
        // Every variant failed: surface the first error as before.
        throw firstError;
    }

    return {
        results,
        source: source.id,
        responseTime: Date.now() - startTime,
        pagecount,
    };
}

/**
 * Search videos from multiple sources in parallel
 */
export async function searchVideos(
    query: string,
    sources: VideoSource[],
    page: number = 1
): Promise<Array<{ results: VideoItem[]; source: string; responseTime?: number; pagecount?: number; error?: string }>> {
    const searchPromises = sources.map(async source => {
        try {
            return await searchVideosBySource(query, source, page);
        } catch (error) {
            return {
                results: [],
                source: source.id,
                error: error instanceof Error ? error.message : 'Unknown error',
            };
        }
    });

    return Promise.all(searchPromises);
}
