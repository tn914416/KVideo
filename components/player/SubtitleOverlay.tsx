'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { parseSubtitles, cueAt, type SubtitleCue } from '@/lib/utils/subtitle';

interface SubResult {
  id: string; fileName: string; lang: string; download: string;
  movie: string; year: string; downloads: number;
}

export function SubtitleOverlay({ videoTitle, currentTime }: {
  videoTitle: string; currentTime: number;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SubResult[] | null>(null);
  const [cues, setCues] = useState<SubtitleCue[]>([]);
  const [activeName, setActiveName] = useState('');
  const [fontSize, setFontSize] = useState(22);
  const [offset, setOffset] = useState(0);
  const [msg, setMsg] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => { setCues([]); setResults(null); setActiveName(''); setMsg(''); }, [videoTitle]);

  const text = useMemo(
    () => (cues.length ? cueAt(cues, currentTime + offset) : ''),
    [cues, currentTime, offset]
  );

  const [query, setQuery] = useState('');
  useEffect(() => { setQuery(videoTitle); }, [videoTitle]);

  async function search(q = query || videoTitle) {
    if (!q) { setMsg('沒有片名可搜尋'); return; }
    setLoading(true); setMsg('');
    try {
      const res = await fetch(`/api/subtitle?action=search&title=${encodeURIComponent(q)}`);
      const data = await res.json();
      setResults(data.results || []);
      if (!data.results?.length) setMsg('找不到外掛字幕，可上傳字幕檔');
    } catch { setMsg('字幕搜尋失敗，請稍後再試'); }
    setLoading(false);
  }

  async function load(r: SubResult) {
    setLoading(true); setMsg('');
    try {
      // Direct browser download (CORS-open); edge egress is blocked by source
      const res = await fetch(r.download);
      let buf = new Uint8Array(await res.arrayBuffer());
      if (buf[0] === 0x1f && buf[1] === 0x8b) {
        const stream = new Blob([buf as BlobPart]).stream()
          .pipeThrough(new DecompressionStream('gzip'));
        buf = new Uint8Array(await new Response(stream).arrayBuffer());
      }
      let raw = new TextDecoder('utf-8').decode(buf);
      if ((raw.match(/\uFFFD/g) || []).length > 20) {
        try { raw = new TextDecoder('gbk').decode(buf); } catch { /* keep */ }
      }
      const parsed = parseSubtitles(raw);
      if (!parsed.length) { setMsg('這個字幕檔解析不到內容，換一個試試'); }
      else { setCues(parsed); setActiveName(r.fileName); setOpen(false); }
    } catch { setMsg('字幕下載失敗，換一個試試'); }
    setLoading(false);
  }

  async function upload(file: File) {
    const parsed = parseSubtitles(await file.text());
    if (!parsed.length) { setMsg('字幕檔解析不到內容'); return; }
    setCues(parsed); setActiveName(file.name); setOpen(false);
  }

  const btn = 'px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-xs';

  return (
    <>
      {text && (
        <div className="absolute left-0 right-0 bottom-[9%] z-20 flex justify-center pointer-events-none px-4">
          <div
            className="max-w-[92%] text-center font-semibold text-white whitespace-pre-line rounded px-3 py-1"
            style={{ fontSize, lineHeight: 1.35, background: 'rgba(0,0,0,0.78)', textShadow: '0 1px 2px #000' }}
          >{text}</div>
        </div>
      )}
      <div className="absolute top-3 left-3 z-40">
        <button
          className="px-3 py-1.5 rounded-full bg-black/60 text-white text-sm backdrop-blur-md hover:bg-black/80"
          onClick={() => { setOpen(o => !o); if (!results && !loading) search(); }}
        >字幕{cues.length ? ' ✓' : ''}</button>
        {open && (
          <div className="mt-2 w-[min(88vw,380px)] max-h-[65vh] overflow-auto rounded-xl bg-black/85 text-white p-3 backdrop-blur-md">
            <div className="flex items-center gap-2 mb-2">
              <span className="text-sm font-semibold flex-1">外掛字幕</span>
              <button className={btn} onClick={() => setFontSize(s => Math.max(14, s - 2))}>A-</button>
              <button className={btn} onClick={() => setFontSize(s => Math.min(40, s + 2))}>A+</button>
              <button className={btn} onClick={() => setOffset(o => o - 0.5)}>慢0.5</button>
              <button className={btn} onClick={() => setOffset(o => o + 0.5)}>快0.5</button>
            </div>
            {activeName && <div className="text-xs text-green-300 mb-2 break-all">使用中：{activeName}
              <button className={`${btn} ml-2`} onClick={() => { setCues([]); setActiveName(''); }}>關閉</button></div>}
            <div className="flex gap-2 mb-2">
              <input value={query} onChange={e => setQuery(e.target.value)}
                placeholder="繁體中文片名（自動對照英文原名）"
                className="flex-1 min-w-0 rounded bg-white/10 px-2 py-1.5 text-sm outline-none" />
              <button className={btn} onClick={() => search()}>搜尋</button>
            </div>
            {loading && <div className="text-sm py-2">搜尋中…</div>}
            {msg && <div className="text-sm text-amber-300 py-1">{msg}</div>}
            {results?.map(r => (
              <button key={r.id} onClick={() => load(r)}
                className="block w-full text-left px-2 py-2 rounded hover:bg-white/10">
                <div className="text-sm break-all">{r.fileName}</div>
                <div className="text-xs text-white/60">
                  {r.lang === 'zht' ? '繁體' : '中文'} · {r.movie} {r.year} · 下載 {r.downloads}
                </div>
              </button>
            ))}
            <div className="flex gap-2 mt-2">
              <button className={btn} onClick={() => search()}>重新搜尋</button>
              <button className={btn} onClick={() => fileRef.current?.click()}>上傳字幕檔</button>
              <input ref={fileRef} type="file" accept=".srt,.vtt,.ass" className="hidden"
                onChange={e => e.target.files?.[0] && upload(e.target.files[0])} />
            </div>
            <div className="text-xs text-white/50 mt-2">簡體自動轉繁體；底色可遮硬字幕。時間不對用快/慢微調。</div>
          </div>
        )}
      </div>
    </>
  );
}
