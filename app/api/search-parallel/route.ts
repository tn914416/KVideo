/**
 * Parallel Streaming Search API Route
 * Searches sources with bounded concurrency and streams results as they arrive.
 *
 * Bounds (year queries like wd=2025 match huge catalogues, so an
 * unbounded "fetch every page of every source" never finishes):
 * - at most CONCURRENCY sources in flight at once
 * - per-source deadline; slow sources are skipped, not waited on
 * - only the first MAX_PAGES pages per source on the initial search
 *   (load-more requests fetch exactly the requested page)
 * - stop streaming once MAX_VIDEOS results have been sent
 * - client disconnect (cancel button / new search) stops the work
 */

import { NextRequest } from 'next/server';
import { searchVideos } from '@/lib/api/client';
import { getSourceName } from '@/lib/utils/source-names';

export const runtime = 'edge';

const CONCURRENCY = 12;
const SOURCE_DEADLINE_MS = 9000;
const MAX_PAGES = 3;
const MAX_VIDEOS = 800;

function withDeadline<T>(promise: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    promise,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error('source deadline')), ms)
    ),
  ]);
}

export async function POST(request: NextRequest) {
  const encoder = new TextEncoder();
  let cancelled = false;
  request.signal.addEventListener('abort', () => { cancelled = true; });

  const stream = new ReadableStream({
    async start(controller) {
      const send = (payload: unknown) => {
        if (cancelled) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
        } catch {
          cancelled = true;
        }
      };

      try {
        const body = await request.json();
        const { query, sources: sourceConfigs, page = 1 } = body;

        if (!query || typeof query !== 'string' || query.trim().length === 0) {
          send({ type: 'error', message: 'Invalid query' });
          controller.close();
          return;
        }

        const sources = Array.isArray(sourceConfigs) ? sourceConfigs : [];
        if (sources.length === 0) {
          send({ type: 'error', message: 'No valid sources provided' });
          controller.close();
          return;
        }

        const requestedPage = Math.max(1, Number(page) || 1);
        send({ type: 'start', totalSources: sources.length });

        let completedSources = 0;
        let totalVideosFound = 0;
        let maxPageCount = 1;

        const searchSource = async (source: any) => {
          const startTime = performance.now();
          try {
            const first = await withDeadline(
              searchVideos(query.trim(), [source], requestedPage),
              SOURCE_DEADLINE_MS
            );
            const latency = Math.round(performance.now() - startTime);
            const pagecount = first[0]?.pagecount ?? 1;
            maxPageCount = Math.max(maxPageCount, pagecount);

            const emit = (videos: any[]) => {
              if (videos.length === 0 || totalVideosFound >= MAX_VIDEOS) return;
              const slice = videos.slice(0, MAX_VIDEOS - totalVideosFound);
              totalVideosFound += slice.length;
              send({
                type: 'videos',
                videos: slice.map((video: any) => ({
                  ...video,
                  sourceDisplayName: getSourceName(source.id),
                  latency,
                })),
                source: source.id,
                completedSources,
                totalSources: sources.length,
                latency,
                pagecount,
              });
            };

            emit(first[0]?.results || []);

            // Initial search: a couple of extra pages at most, sequentially,
            // and only while we still need results. Load-more (page > 1)
            // fetches exactly that page.
            if (requestedPage === 1 && pagecount > 1) {
              const lastPage = Math.min(pagecount, MAX_PAGES);
              for (let pg = 2; pg <= lastPage; pg++) {
                if (cancelled || totalVideosFound >= MAX_VIDEOS) break;
                const remaining = SOURCE_DEADLINE_MS - (performance.now() - startTime);
                if (remaining <= 0) break;
                try {
                  const pageResult = await withDeadline(
                    searchVideos(query.trim(), [source], pg),
                    remaining
                  );
                  emit(pageResult[0]?.results || []);
                } catch {
                  break; // slow/failed extra page: keep what we have
                }
              }
            }
          } catch (error) {
            console.error(`[Search Parallel] Source ${source.id} failed/skipped:`, error);
          } finally {
            completedSources++;
            send({
              type: 'progress',
              completedSources,
              totalSources: sources.length,
              totalVideosFound,
            });
          }
        };

        // Bounded-concurrency worker pool
        let nextIndex = 0;
        const workers = Array.from(
          { length: Math.min(CONCURRENCY, sources.length) },
          async () => {
            while (!cancelled && totalVideosFound < MAX_VIDEOS) {
              const index = nextIndex++;
              if (index >= sources.length) return;
              await searchSource(sources[index]);
            }
          }
        );
        await Promise.all(workers);

        send({
          type: 'complete',
          totalVideosFound,
          totalSources: sources.length,
          maxPageCount,
        });
        try { controller.close(); } catch { /* already closed */ }
      } catch (error) {
        console.error('Search error:', error);
        send({
          type: 'error',
          message: error instanceof Error ? error.message : 'Unknown error',
        });
        try { controller.close(); } catch { /* already closed */ }
      }
    },
    cancel() {
      cancelled = true;
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive',
    },
  });
}
