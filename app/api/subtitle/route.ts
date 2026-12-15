import { NextRequest, NextResponse } from 'next/server';
import { queryVariants } from '@/lib/utils/zh-convert';
import { titleQueryExpansions } from '@/lib/utils/tw-title';

export const runtime = 'edge';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};
const UA = { 'User-Agent': 'KVideo/4.4.9 (subtitle search)' };

export async function OPTIONS() {
  return new NextResponse(null, { headers: CORS });
}

interface SubResult {
  id: string; fileName: string; lang: string; download: string;
  movie: string; year: string; downloads: number; score: number;
}

async function searchOne(query: string, lang: string): Promise<any[]> {
  const url = `https://rest.opensubtitles.org/search/query-${encodeURIComponent(query)}/sublanguageid-${lang}`;
  try {
    const res = await fetch(url, { headers: UA, signal: AbortSignal.timeout(8000) });
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data) ? data : [];
  } catch { return []; }
}

async function handleSearch(title: string) {
  const clean = title.replace(/\[[^\]]*\]/g, '').trim();
  const queries = [...new Set([
    clean, ...queryVariants(clean), ...titleQueryExpansions(clean),
  ])].filter(Boolean).slice(0, 4);

  const batches = await Promise.all(
    queries.flatMap(q => [searchOne(q, 'zht'), searchOne(q, 'chi')])
  );
  const byId = new Map<string, SubResult>();
  for (const item of batches.flat()) {
    const id = String(item.IDSubtitleFile || '');
    const download = String(item.SubDownloadLink || '');
    if (!id || !download || byId.has(id)) continue;
    const fileName = String(item.SubFileName || '');
    const movie = String(item.MovieName || '');
    const year = String(item.MovieYear || '');
    let score = Math.min(20, Math.log10(1 + (+item.SubDownloadsCnt || 0)) * 5);
    if (item.SubLanguageID === 'zht') score += 15;
    if (/\.(srt|vtt|ass)$/i.test(fileName)) score += 5;
    if (/chs|cht|chi|zht|中文|繁|简/i.test(fileName)) score += 5;
    byId.set(id, {
      id, fileName, lang: String(item.SubLanguageID || ''), download,
      movie, year, downloads: +item.SubDownloadsCnt || 0, score,
    });
  }
  const results = [...byId.values()].sort((a, b) => b.score - a.score).slice(0, 20);
  return NextResponse.json({ results, queries }, { headers: CORS });
}

async function handleDownload(url: string) {
  let parsed: URL;
  try { parsed = new URL(url); } catch {
    return NextResponse.json({ error: 'bad url' }, { status: 400, headers: CORS });
  }
  if (!/(^|\.)opensubtitles\.org$/.test(parsed.hostname)) {
    return NextResponse.json({ error: 'host not allowed' }, { status: 400, headers: CORS });
  }
  const res = await fetch(parsed.toString(), { headers: UA, signal: AbortSignal.timeout(12000) });
  if (!res.ok || !res.body) {
    return NextResponse.json({ error: `download ${res.status}` }, { status: 502, headers: CORS });
  }
  let buf = new Uint8Array(await res.arrayBuffer());
  // OpenSubtitles serves .gz; decompress when gzip magic present
  if (buf[0] === 0x1f && buf[1] === 0x8b) {
    const stream = new Blob([buf as BlobPart]).stream()
      .pipeThrough(new DecompressionStream('gzip'));
    buf = new Uint8Array(await new Response(stream).arrayBuffer());
  }
  let text = new TextDecoder('utf-8').decode(buf);
  if ((text.match(/\uFFFD/g) || []).length > 20) {
    try { text = new TextDecoder('gbk').decode(buf); } catch { /* keep utf-8 */ }
  }
  return new NextResponse(text, {
    headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8' },
  });
}

export async function GET(request: NextRequest) {
  const { searchParams } = request.nextUrl;
  const action = searchParams.get('action');
  if (action === 'search') {
    const title = searchParams.get('title') || '';
    if (!title) return NextResponse.json({ error: 'missing title' }, { status: 400, headers: CORS });
    return handleSearch(title);
  }
  if (action === 'download') {
    const url = searchParams.get('url') || '';
    if (!url) return NextResponse.json({ error: 'missing url' }, { status: 400, headers: CORS });
    return handleDownload(url);
  }
  return NextResponse.json({ error: 'unknown action' }, { status: 400, headers: CORS });
}
