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

// Users type Traditional Chinese titles; OpenSubtitles matches English
// original titles best. Resolve zh title -> English original via Douban
// subject_suggest (sub_title field), trying Simplified + mainland-title
// expansions (全面啟動 -> 盗梦空间 -> Inception).
const ENGLISH_ALIASES: Record<string,string> = {
  '屍速列車':'Train to Busan','釜山行':'Train to Busan','尸速列车':'Train to Busan',
  '屍速列車：感染半島':'Peninsula','釜山行2：半岛':'Peninsula',
  '寄生上流':'Parasite','寄生虫':'Parasite','原罪犯':'Oldboy','老男孩':'Oldboy',
  '雞不可失':'Extreme Job','极限职业':'Extreme Job','神隱少女':'Spirited Away','千与千寻':'Spirited Away',
  '你的名字':'Your Name','模犯生':'Bad Genius','天才枪手':'Bad Genius','淒厲人妻':'Pee Mak','鬼夫':'Pee Mak',
  '全面啟動':'Inception','盗梦空间':'Inception','紅色追緝令':'Red Notice','红色通缉令':'Red Notice','冥界警局':'R.I.P.D.','通緝令':'Wanted',
};
async function resolveEnglishTitles(clean: string): Promise<string[]> {
  const alias = ENGLISH_ALIASES[clean] || titleQueryExpansions(clean).map(q=>ENGLISH_ALIASES[q]).find(Boolean);
  if (alias) return [alias];
  const zhQueries = [...new Set([
    clean, ...queryVariants(clean), ...titleQueryExpansions(clean),
  ])].filter(q => /[\u4e00-\u9fff]/.test(q)).slice(0, 3);
  const found: string[] = [];
  await Promise.all(zhQueries.map(async q => {
    const bare = q.replace(/第[0-9一二三四五六七八九十]+[季部集]/g, '').trim();
    try {
      const res = await fetch(
        `https://movie.douban.com/j/subject_suggest?q=${encodeURIComponent(bare)}`,
        { headers: { 'User-Agent': 'Mozilla/5.0', Referer: 'https://movie.douban.com/' },
          signal: AbortSignal.timeout(6000) });
      if (!res.ok) return;
      const data = await res.json();
      for (const item of Array.isArray(data) ? data.slice(0, 2) : []) {
        const sub = String(item.sub_title || '').trim();
        if (sub && /[A-Za-z]/.test(sub) && !found.includes(sub)) found.push(sub);
      }
    } catch { /* best effort */ }
  }));
  return found.slice(0, 2);
}

async function handleSearch(title: string) {
  const clean = title.replace(/\[[^\]]*\]/g, '').trim();
  const english = /[\u4e00-\u9fff]/.test(clean) ? await resolveEnglishTitles(clean) : [];
  const queries = [...new Set([
    ...english, clean, ...queryVariants(clean), ...titleQueryExpansions(clean),
  ])].filter(Boolean).slice(0, 5);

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
    const norm=(x:string)=>x.toLowerCase().replace(/[^a-z0-9\u4e00-\u9fff]/g,'');
    const movieMatch = english.some(e => norm(movie)===norm(e) || norm(movie).includes(norm(e)));
    const zhMatch = queries.some(q=>/[\u4e00-\u9fff]/.test(q) && (movie.includes(q)||fileName.includes(q)));
    if (english.length ? !movieMatch : !zhMatch) continue;
    if (movieMatch) score += 50;
    if (/\.(srt|vtt|ass)$/i.test(fileName)) score += 5;
    if (/chs|cht|chi|zht|中文|繁|简/i.test(fileName)) score += 5;
    byId.set(id, {
      id, fileName, lang: String(item.SubLanguageID || ''), download,
      movie, year, downloads: +item.SubDownloadsCnt || 0, score,
    });
  }
  const results = [...byId.values()].sort((a, b) => b.score - a.score).slice(0, 20);
  return NextResponse.json({ results, queries, english }, { headers: CORS });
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
