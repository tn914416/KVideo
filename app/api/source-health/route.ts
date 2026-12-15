import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'edge';

// Public candidate pool: LunaTV-config "jin18" variant (no adult sources),
// maintained upstream with daily API checks. Candidates are only returned
// after passing the same probe as existing sources.
const CANDIDATE_URL =
  'https://raw.githubusercontent.com/hafrey1/LunaTV-config/refs/heads/main/jin18.json';
// Premium candidate pool: full LunaTV-config, adult-marked (🔞) entries only.
const PREMIUM_CANDIDATE_URL =
  'https://raw.githubusercontent.com/hafrey1/LunaTV-config/refs/heads/main/LunaTV-config.json';

interface ProbeInput { id: string; name: string; baseUrl: string }
interface ProbeResult extends ProbeInput { ok: boolean; latencyMs: number; error?: string }

function isSafeUrl(raw: string): URL | null {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) return null;
    // Block literal private / loopback IPs (SSRF guard)
    if (/^(127\.|10\.|192\.168\.|169\.254\.|0\.)/.test(host)) return null;
    if (/^172\.(1[6-9]|2\d|3[01])\./.test(host)) return null;
    if (host === '::1' || host.startsWith('[::1')) return null;
    return u;
  } catch { return null; }
}

async function probe(input: ProbeInput): Promise<ProbeResult> {
  const start = Date.now();
  const u = isSafeUrl(input.baseUrl);
  if (!u) return { ...input, ok: false, latencyMs: 0, error: 'invalid-url' };
  // AppleCMS probe: list endpoint must return JSON with code/list
  u.searchParams.set('ac', 'list');
  u.searchParams.set('pg', '1');
  try {
    const res = await fetch(u.toString(), {
      headers: { 'User-Agent': 'Mozilla/5.0 KVideo/source-health', Accept: 'application/json' },
      signal: AbortSignal.timeout(7000),
      redirect: 'follow',
    });
    const latencyMs = Date.now() - start;
    if (!res.ok) return { ...input, ok: false, latencyMs, error: `http-${res.status}` };
    const text = (await res.text()).slice(0, 200000);
    let data: unknown;
    try { data = JSON.parse(text); } catch {
      return { ...input, ok: false, latencyMs, error: 'not-json' };
    }
    const d = data as Record<string, unknown>;
    const ok = d.code === 1 || Array.isArray(d.list) || Array.isArray(d.class);
    return { ...input, ok, latencyMs, error: ok ? undefined : 'bad-format' };
  } catch (e) {
    return { ...input, ok: false, latencyMs: Date.now() - start,
      error: e instanceof Error && e.name === 'TimeoutError' ? 'timeout' : 'fetch-failed' };
  }
}

async function probeAll(inputs: ProbeInput[], concurrency = 8): Promise<ProbeResult[]> {
  const results: ProbeResult[] = new Array(inputs.length);
  let next = 0;
  async function worker() {
    while (next < inputs.length) {
      const i = next++;
      results[i] = await probe(inputs[i]);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, inputs.length) }, worker));
  return results;
}

async function fetchCandidates(group: string): Promise<ProbeInput[]> {
  try {
    const res = await fetch(group === 'premium' ? PREMIUM_CANDIDATE_URL : CANDIDATE_URL, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return [];
    const data = await res.json() as { api_site?: Record<string, { name?: string; api?: string }> };
    return Object.entries(data.api_site || {})
      .filter(([, v]) => v && typeof v.api === 'string')
      .filter(([, v]) => group !== 'premium' || String(v.name || '').includes('🔞'))
      .map(([key, v]) => ({
        id: `auto-${key}`,
        name: String(v.name || key).replace(/^[🎬🔞\s-]+/, '').trim() || key,
        baseUrl: String(v.api),
      }));
  } catch { return []; }
}

export async function POST(request: NextRequest) {
  let body: { sources?: ProbeInput[]; includeCandidates?: boolean; group?: string };
  try { body = await request.json(); } catch {
    return NextResponse.json({ error: 'invalid-json' }, { status: 400 });
  }
  const sources = (Array.isArray(body.sources) ? body.sources : [])
    .filter(s => s && typeof s.id === 'string' && typeof s.baseUrl === 'string')
    .slice(0, 120)
    .map(s => ({ id: s.id, name: String(s.name || s.id), baseUrl: s.baseUrl }));

  const results = await probeAll(sources);

  let candidates: ProbeResult[] = [];
  if (body.includeCandidates) {
    const known = new Set(sources.map(s => s.baseUrl.replace(/\/+$/, '').toLowerCase()));
    const pool = (await fetchCandidates(body.group === 'premium' ? 'premium' : 'normal'))
      .filter(c => !known.has(c.baseUrl.replace(/\/+$/, '').toLowerCase()))
      .slice(0, 40);
    candidates = (await probeAll(pool)).filter(c => c.ok);
  }

  return NextResponse.json({
    checkedAt: Date.now(),
    results,
    candidates,
    summary: {
      total: results.length,
      ok: results.filter(r => r.ok).length,
      failed: results.filter(r => !r.ok).length,
      newCandidates: candidates.length,
    },
  });
}
