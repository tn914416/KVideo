import { NextResponse } from 'next/server';

export const runtime = 'edge';

const HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36',
  'Referer': 'https://movie.douban.com/',
};

// Genre tags merged into the homepage tag list. Douban's
// search_subjects only curates a few tags (热门/最新/...);
// bare genre names mostly return 0-2 subjects (恐怖=0, 悬疑=1,
// 喜剧=0 measured 2026-12-15), while the user-tag form
// 恐怖片/悬疑片/喜剧片 returns a full page. TV genre tags
// return nothing at all, so TV falls back to the genre
// classification endpoint (new_search_subjects genres=).
export const GENRE_TAGS = ['恐怖', '悬疑', '动作', '喜剧', '爱情', '科幻', '犯罪', '动画', '战争', '纪录片'];
const TV_TAG_ALIAS: Record<string, string> = { '动画': '日本动画' };

function proxyCover(item: any) {
  return {
    ...item,
    cover: item.cover ? `/api/douban/image?url=${encodeURIComponent(item.cover)}` : item.cover,
  };
}

async function fetchSearchSubjects(type: string, tag: string, pageLimit: string, pageStart: string) {
  const url = `https://movie.douban.com/j/search_subjects?type=${type}&tag=${encodeURIComponent(tag)}&sort=recommend&page_limit=${pageLimit}&page_start=${pageStart}`;
  const response = await fetch(url, { headers: HEADERS, next: { revalidate: 3600 } });
  if (!response.ok) throw new Error(`Douban API returned ${response.status}`);
  const data = await response.json();
  return Array.isArray(data.subjects) ? data.subjects : [];
}

async function fetchGenreSubjects(type: string, genre: string, pageStart: string) {
  const form = type === 'tv' ? '电视剧' : '电影';
  const url = `https://movie.douban.com/j/new_search_subjects?sort=T&range=0,10&tags=${encodeURIComponent(form)}&genres=${encodeURIComponent(genre)}&start=${pageStart}`;
  const response = await fetch(url, { headers: HEADERS, next: { revalidate: 3600 } });
  if (!response.ok) throw new Error(`Douban genre API returned ${response.status}`);
  const data = await response.json();
  const list = Array.isArray(data.data) ? data.data : [];
  return list.map((item: any) => ({
    id: String(item.id ?? ''),
    title: item.title ?? '',
    rate: item.rate ?? '',
    url: item.url ?? (item.id ? `https://movie.douban.com/subject/${item.id}/` : ''),
    cover: item.cover ?? '',
    is_new: false,
    playable: false,
    episodes_info: item.episodes_info ?? '',
  })).filter((item: any) => item.title);
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const tag = searchParams.get('tag') || '热门';
  const pageLimit = searchParams.get('page_limit') || '20';
  const pageStart = searchParams.get('page_start') || '0';
  const type = searchParams.get('type') || 'movie'; // movie or tv

  try {
    let subjects = await fetchSearchSubjects(type, tag, pageLimit, pageStart);

    // Genre fallback: bare genre tags are (near-)empty on Douban.
    if (subjects.length < 5 && GENRE_TAGS.includes(tag)) {
      const attempts: Array<() => Promise<any[]>> = [];
      if (type === 'tv' && TV_TAG_ALIAS[tag]) {
        attempts.push(() => fetchSearchSubjects(type, TV_TAG_ALIAS[tag], pageLimit, pageStart));
      }
      if (type === 'movie') {
        attempts.push(() => fetchSearchSubjects(type, `${tag}片`, pageLimit, pageStart));
      }
      attempts.push(() => fetchGenreSubjects(type, tag, pageStart));
      for (const attempt of attempts) {
        try {
          const fallback = await attempt();
          if (fallback.length > subjects.length) {
            subjects = fallback;
            if (subjects.length >= 5) break;
          }
        } catch {
          // try next fallback
        }
      }
    }

    return NextResponse.json({ subjects: subjects.map(proxyCover) });
  } catch (error) {
    console.error('Douban API error:', error);
    return NextResponse.json(
      { subjects: [], error: 'Failed to fetch recommendations' },
      { status: 500 }
    );
  }
}
