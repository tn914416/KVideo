'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { parseSubtitles, cueAt, type SubtitleCue } from '@/lib/utils/subtitle';
import { groupTitleKey } from '@/lib/utils/group-videos';
import { toTaiwanTitle } from '@/lib/utils/tw-title';

// The player remounts on source/proxy switch (stall watchdog), which
// used to wipe the selected subtitle seconds after picking it. Keep the
// chosen cues in a module cache + sessionStorage so they survive remounts.
interface SavedSub { cues: SubtitleCue[]; name: string; offset: number; fontSize: number; scale?: number }
const subCache = new Map<string, SavedSub>();
function cacheKey(title: string) { return 'kvideo-sub:' + title.replace(/\s+/g, ''); }
function loadSaved(title: string): SavedSub | null {
  const k = cacheKey(title);
  if (subCache.has(k)) return subCache.get(k)!;
  try {
    const raw = sessionStorage.getItem(k);
    if (raw) { const v = JSON.parse(raw) as SavedSub; subCache.set(k, v); return v; }
  } catch { /* ignore */ }
  return null;
}
function saveSaved(title: string, v: SavedSub | null) {
  const k = cacheKey(title);
  try {
    if (v && v.cues.length) { subCache.set(k, v); sessionStorage.setItem(k, JSON.stringify(v)); }
    else { subCache.delete(k); sessionStorage.removeItem(k); }
  } catch { if (v) subCache.set(k, v); }
}

// Remember the tuned offset per TITLE in localStorage (persistent across
// sessions, unlike the sessionStorage cue cache). Keyed by the normalized
// Taiwan title (groupTitleKey: 釜山行/屍速列車 and quality-tag variants
// fold to one key), so switching source or subtitle file for the same
// film keeps the alignment instead of re-tuning from zero.
const OFFSET_KEY = 'kvideo-sub-offsets';
function offsetKey(title: string) { return groupTitleKey(title); }
function loadOffset(title: string): number {
  try {
    const map = JSON.parse(localStorage.getItem(OFFSET_KEY) || '{}');
    const k = offsetKey(title);
    if (typeof map[k] === 'number' && Number.isFinite(map[k])) return map[k];
    // Migrate legacy "title|fileName" entries for this film.
    for (const [key, v] of Object.entries(map)) {
      if (key.includes('|') && offsetKey(key.split('|')[0]) === k
        && typeof v === 'number' && Number.isFinite(v)) return v;
    }
    return 0;
  } catch { return 0; }
}
function saveOffset(title: string, offset: number) {
  if (!title) return;
  try {
    const map = JSON.parse(localStorage.getItem(OFFSET_KEY) || '{}');
    const k = offsetKey(title);
    map[k] = offset;
    for (const key of Object.keys(map)) {
      if (key.includes('|') && offsetKey(key.split('|')[0]) === k) delete map[key];
    }
    localStorage.setItem(OFFSET_KEY, JSON.stringify(map));
  } catch { /* ignore */ }
}

interface SubResult {
  id: string; fileName: string; lang: string; download: string;
  movie: string; year: string; downloads: number;
}

export function SubtitleOverlay({ videoTitle, videoYear = '', currentTime }: {
  videoTitle: string; videoYear?: string; currentTime: number;
}) {
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SubResult[] | null>(null);
  const [cues, setCues] = useState<SubtitleCue[]>(() => loadSaved(videoTitle)?.cues ?? []);
  const [activeName, setActiveName] = useState(() => loadSaved(videoTitle)?.name ?? '');
  const [fontSize, setFontSize] = useState(() => loadSaved(videoTitle)?.fontSize ?? 22);
  const [offset, setOffset] = useState(() => loadSaved(videoTitle)?.offset ?? 0);
  const [scale, setScale] = useState(() => loadSaved(videoTitle)?.scale ?? 1);
  const anchorRef = useRef<{ t: number; cue: number } | null>(null);
  const [msg, setMsg] = useState('');
  // Lip-sync calibration: freeze one upcoming cue as the target; when the
  // user hears that line start (or sees it in the burned-in subtitles) and
  // taps, offset = cue.start - now, aligning in one tap instead of nudging.
  const [syncIdx, setSyncIdx] = useState<number | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // Scale subtitle font with player width so fullscreen (wider container)
  // shows proportionally larger text instead of the same fixed px.
  const overlayRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [playerSize, setPlayerSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    // measureRef (subtitle button) is always mounted, so player size is
    // known before cues load; overlayRef only exists once cues are set.
    const el = measureRef.current?.parentElement || overlayRef.current?.parentElement;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(entries => {
      const r = entries[0]?.contentRect;
      if (r?.width) setPlayerSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const text = useMemo(
    () => (cues.length ? cueAt(cues, currentTime * scale + offset) : ''),
    [cues, currentTime, offset]
  );
  // Font fills the black band: band height is derived from the font with
  // only slim padding (lines*1.2 + 0.3em), and the font is enlarged 1.3x
  // over the width-scaled size, capped by longest-line width and by the
  // band staying within 22% of player height so text never overflows.
  const subLines = text ? text.split('\n').slice(0, 3) : [''];
  const lineCount = subLines.length;
  const longest = Math.max(1, ...subLines.map(l =>
    [...l].reduce((n, ch) => n + (ch.charCodeAt(0) > 255 ? 1 : 0.55), 0)));
  const scaled = playerSize.w
    ? Math.min(fontSize * 2.4, Math.max(fontSize * 0.75, fontSize * playerSize.w / 800))
    : fontSize;
  const byWidth = playerSize.w ? (playerSize.w - 40) / longest : Infinity;
  const byHeight = playerSize.h ? (playerSize.h * 0.22) / (lineCount * 1.2 + 0.3) : Infinity;
  const effFontSize = Math.max(12, Math.floor(Math.min(scaled * 1.3, byWidth, byHeight)));
  const bandHeight = Math.round(effFontSize * (lineCount * 1.2 + 1.1));

  // Title can change when switching grouped sources (different naming);
  // never wipe a user-selected subtitle for that. Restore saved cues for
  // the new title only when nothing is currently loaded.
  useEffect(() => {
    setResults(null); setMsg('');
    if (!cues.length) {
      const saved = loadSaved(videoTitle);
      if (saved?.cues.length) {
        setCues(saved.cues); setActiveName(saved.name);
        setOffset(saved.offset); setFontSize(saved.fontSize);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoTitle]);

  useEffect(() => {
    if (cues.length) saveSaved(videoTitle, { cues, name: activeName, offset, fontSize, scale });
  }, [cues, activeName, offset, fontSize, scale, videoTitle]);

  // Persist offset for this title (shared across sources/subtitle files,
  // kept even after closing the subtitle). Guarded on activeName so the
  // initial 0 on mount never overwrites a stored alignment.
  useEffect(() => {
    if (activeName) saveOffset(videoTitle, offset);
  }, [videoTitle, activeName, offset]);

  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(''), 4000);
    return () => clearTimeout(id);
  }, [msg]);

  // Panel is a fixed portal overlay (see below); lock body scroll while open.
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [open]);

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
      else { setCues(parsed); setSyncIdx(null); setActiveName(r.fileName); setOffset(loadOffset(videoTitle)); setOpen(false); }
    } catch { setMsg('字幕下載失敗，換一個試試'); }
    setLoading(false);
  }

  // Auto-apply the best subtitle (highest downloads, Traditional first)
  // once per title when nothing is loaded yet, so playback starts with
  // subtitles without opening the panel. Offset memory still applies.
  const autoTried = useRef('');
  useEffect(() => {
    if (!videoTitle || cues.length || autoTried.current === videoTitle) return;
    autoTried.current = videoTitle;
    (async () => {
      try {
        const res = await fetch(`/api/subtitle?action=search&title=${encodeURIComponent(videoTitle)}`);
        const data = await res.json();
        const list: SubResult[] = data.results || [];
        if (!list.length) return;
        setResults(list);
        const yearMatch = (videoYear || videoTitle).match(/(19|20)\d{2}/);
        const sameYear = yearMatch ? list.filter(r => r.year === yearMatch[0]) : [];
        const pool = sameYear.length ? sameYear : list;
        const best = [...pool].sort((a, b) => b.downloads - a.downloads)[0];
        await load(best);
        setMsg(`已自動套用下載量最高字幕（${best.year || ''}，下載 ${best.downloads}）`);
      } catch { /* manual search still available */ }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [videoTitle]);

  async function upload(file: File) {
    const parsed = parseSubtitles(await file.text());
    if (!parsed.length) { setMsg('字幕檔解析不到內容'); return; }
    setCues(parsed); setSyncIdx(null); setActiveName(file.name); setOffset(loadOffset(videoTitle)); setOpen(false);
  }


  // Auto lip-sync prototype: sample audio loudness while playing and
  // correlate speech activity with cue intervals to estimate offset.
  // Needs same-origin/proxied media; direct cross-origin sources give
  // silence to WebAudio and we report that instead of guessing.
  const [autoSync, setAutoSync] = useState(false);
  const autoRef = useRef<{ stop: () => void } | null>(null);
  function toggleAutoSync() {
    if (autoRef.current) { autoRef.current.stop(); return; }
    const video = measureRef.current?.closest('div')?.parentElement
      ?.querySelector('video') || document.querySelector('video');
    if (!video || !cues.length) { setMsg('先載入字幕並開始播放'); return; }
    try {
      // MediaElementSource can be created only once per element and
      // closing its context silences playback, so cache it module-wide
      // and never close; stopping only stops sampling.
      const cache = (globalThis as any).__kvideoAudio ||= new WeakMap();
      let entry = cache.get(video);
      if (!entry) {
        const ctx = new AudioContext();
        const src = ctx.createMediaElementSource(video);
        const an = ctx.createAnalyser(); an.fftSize = 2048;
        src.connect(an); an.connect(ctx.destination);
        entry = { ctx, an }; cache.set(video, entry);
      }
      entry.ctx.resume().catch(() => {});
      const an = entry.an;
      const buf = new Float32Array(an.fftSize);
      const samples: { t: number; rms: number }[] = [];
      setAutoSync(true); setMsg('自動對嘴聆聽中…播約 1 分鐘後自動校正');
      const timer = setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let sum = 0; for (const v of buf) sum += v * v;
        samples.push({ t: video.currentTime, rms: Math.sqrt(sum / buf.length) });
        if (samples.length % 100 === 0 && samples.length >= 600) {
          const sorted = [...samples].map(x => x.rms).sort((a, b) => a - b);
          const thresh = Math.max(0.005, sorted[Math.floor(sorted.length * 0.6)] || 0.02);
          const loud = samples.filter(x => x.rms > thresh);
          if (loud.length < 30) {
            setMsg('讀不到聲音（直連來源擋住），請切代理模式或用一按對嘴');
            autoRef.current?.stop(); return;
          }
          // Onset scoring: speech starts should land near cue starts.
          const onsets: number[] = [];
          for (let i = 1; i < samples.length; i++) {
            if (samples[i].rms > thresh && samples[i - 1].rms <= thresh &&
                (onsets.length === 0 || samples[i].t - onsets[onsets.length - 1] > 1)) {
              onsets.push(samples[i].t);
            }
          }
          let best = { off: 0, score: -1 };
          for (let off = -300; off <= 300; off += 1) {
            let score = 0;
            for (const t of onsets) {
              score += cues.some(c => Math.abs(c.start - (t + off)) <= 1) ? 3 : -1;
            }
            for (const x of samples) {
              const inCue = cues.some(c => x.t + off >= c.start && x.t + off <= c.end);
              score += (x.rms > thresh) ? (inCue ? 1 : -1) : (inCue ? -0.25 : 0.25);
            }
            if (score > best.score) best = { off, score };
          }
          const conf = best.score / (samples.length + onsets.length * 3);
          if (conf > 0.35) {
            setOffset(Math.round(best.off * 10) / 10);
            setMsg(`自動對嘴完成：偏移 ${best.off >= 0 ? '提前' : '延後'} ${Math.abs(best.off)} 秒（信心 ${Math.round(conf * 100)}%）`);
            autoRef.current?.stop();
          } else if (samples.length >= 1800) {
            setMsg(`自動對嘴信心不足（${Math.round(conf * 100)}%，最佳偏移 ${best.off} 秒），未套用；換對白段落再試或用一按對嘴`);
            autoRef.current?.stop();
          }
        }
      }, 100);
      autoRef.current = { stop: () => {
        clearInterval(timer); setAutoSync(false); autoRef.current = null;
      } };
    } catch {
      setMsg('此來源無法讀取聲音，請切代理模式或用一按對嘴');
    }
  }

  function startSync() {
    if (!cues.length) return;
    const t = currentTime + offset;
    let idx = cues.findIndex(c => c.start > t + 0.5);
    if (idx < 0) idx = cues.length - 1;
    setSyncIdx(idx); setOpen(false);
  }
  function applySync() {
    if (syncIdx === null || !cues[syncIdx]) return;
    // +0.2s compensates human reaction time after hearing the line start.
    const cueStart = cues[syncIdx].start + 0.2;
    const anchor = anchorRef.current;
    if (anchor && Math.abs(currentTime - anchor.t) > 60) {
      // Second anchor far from the first: solve drift rate + offset.
      const sc = (cueStart - anchor.cue) / (currentTime - anchor.t);
      if (sc > 0.9 && sc < 1.1) {
        const off = cueStart - sc * currentTime;
        setScale(sc); setOffset(Math.round(off * 10) / 10);
        setMsg(`漂移校正完成：速率 ${sc.toFixed(4)}，整部貼合`);
        anchorRef.current = null; setSyncIdx(null); return;
      }
    }
    anchorRef.current = { t: currentTime, cue: cueStart };
    const next = Math.round((cueStart - currentTime * scale) * 10) / 10;
    setOffset(next); setSyncIdx(null);
    setMsg(`對嘴校正完成，偏移 ${next >= 0 ? '提前' : '延後'} ${Math.abs(next)} 秒；隔幾分鐘再對一次可算漂移速率`);
  }
  // Enter key also confirms, so calibration works without aiming at a button.
  useEffect(() => {
    if (syncIdx === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); applySync(); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); setSyncIdx(i => Math.max(0, (i ?? 1) - 1)); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); setSyncIdx(i => Math.min(cues.length - 1, (i ?? 0) + 1)); }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncIdx, currentTime, cues]);

  const btn = 'px-2 py-1 rounded bg-white/10 hover:bg-white/20 text-xs';
  // Calibration box scales with the PLAYER size (not viewport): in a small
  // window or on mobile the player may be ~360px wide while vw is large,
  // and the old fixed 520px box covered most of the picture.
  const compactSync = playerSize.w > 0 && (playerSize.w < 760 || playerSize.h < 440);
  const tinySync = playerSize.w > 0 && playerSize.w < 480;
  // offset > 0: subtitle shown earlier (提前); offset < 0: shown later (延後)
  const fmtOffset = (o: number) => {
    if (!o) return '0 秒';
    const sign = o > 0 ? '提前 ' : '延後 ';
    const a = Math.abs(o);
    const m = Math.floor(a / 60);
    const s = a - m * 60;
    const sTxt = Number.isInteger(s) ? String(s) : s.toFixed(1);
    return sign + (m ? `${m} 分 ${sTxt} 秒` : `${sTxt} 秒`);
  };

  return (
    <>
      {cues.length > 0 && syncIdx === null && (
        <div ref={overlayRef} className="absolute left-0 right-0 bottom-0 z-20 pointer-events-none" style={{ height: bandHeight, maxHeight: '30%', fontSize: effFontSize }}>
          <div
            className="w-full h-full flex items-center justify-center text-center font-semibold text-white whitespace-pre-line px-4 py-1 overflow-hidden"
            style={{
              fontSize: effFontSize, lineHeight: 1.2,
              background: 'rgba(0,0,0,0.97)',
              backdropFilter: 'blur(8px)', WebkitBackdropFilter: 'blur(8px)',
              textShadow: '0 1px 2px #000',
            }}
          >{text || '\u00a0'}</div>
        </div>
      )}
      {msg && !open && syncIdx === null && (
        <div className="absolute left-1/2 -translate-x-1/2 bottom-[24%] z-50 rounded-full bg-black/85 text-green-300 text-sm px-4 py-2 backdrop-blur-md">{msg}</div>
      )}
      {syncIdx !== null && cues[syncIdx] && (
        <div
          className="absolute left-1/2 -translate-x-1/2 z-50 rounded-2xl bg-black/70 text-white backdrop-blur-md shadow-2xl overflow-y-auto"
          onTouchStart={e => e.stopPropagation()}
          onTouchMove={e => e.stopPropagation()}
          style={{
            top: '6%',
            width: tinySync ? 'min(92%,320px)' : compactSync ? 'min(88%,400px)' : 'min(80%,520px)',
            maxHeight: compactSync ? '62%' : '70%',
            padding: tinySync ? 10 : compactSync ? 12 : 16,
            touchAction: 'pan-y',
            overscrollBehavior: 'contain',
            WebkitOverflowScrolling: 'touch',
          }}
        >
          <div className="text-green-300 mb-1 leading-snug" style={{ fontSize: tinySync ? 11 : 12 }}>🎯 對嘴校正：聽到這句臺詞開始、或內嵌字幕出現這句時，立刻按按鈕（或 Enter）</div>
          <div className="font-bold whitespace-pre-line" style={{ fontSize: tinySync ? 15 : compactSync ? 17 : 20, margin: compactSync ? '6px 0' : '8px 0', minHeight: (tinySync ? 15 : compactSync ? 17 : 20) * 2.6, display: 'flex', alignItems: 'center' }}>{cues[syncIdx].text}</div>
          <button
            className="w-full rounded-xl bg-green-600 hover:bg-green-500 font-bold"
            style={{ padding: tinySync ? '8px 12px' : compactSync ? '10px 14px' : '12px 16px', fontSize: tinySync ? 15 : compactSync ? 16 : 18 }}
            onClick={applySync}
          >就是現在！</button>
          <div className="flex gap-2" style={{ marginTop: compactSync ? 6 : 8 }}>
            <button className={btn} onClick={() => setSyncIdx(i => Math.max(0, (i ?? 1) - 1))}>上一句</button>
            <button className={btn} onClick={() => setSyncIdx(i => Math.min(cues.length - 1, (i ?? 0) + 1))}>換下一句</button>
            <button className={`${btn} ml-auto`} onClick={() => setSyncIdx(null)}>取消</button>
          </div>
        </div>
      )}
      <div ref={measureRef} className="absolute top-3 left-3 z-40">
        <button
          className="px-3 py-1.5 rounded-full bg-black/60 text-white text-sm backdrop-blur-md hover:bg-black/80"
          onClick={() => { setOpen(o => !o); if (!results && !loading) search(); }}
        >字幕{cues.length ? ' ✓' : ''}</button>
        {open && typeof document !== 'undefined' && createPortal(
          // Fixed full-screen portal to <body>: ancestors (aspect-video
          // player, rounded overflow-hidden wrappers) clipped the panel
          // on mobile, hiding options below the fold with no way to scroll.
          <div
            className="fixed inset-0 z-[9999] flex items-start justify-center bg-black/60 p-3"
            onClick={() => setOpen(false)}
            onTouchStart={e => e.stopPropagation()}
            onTouchMove={e => e.stopPropagation()}
            onWheel={e => e.stopPropagation()}
          >
          <div
            className="overflow-y-auto rounded-xl bg-black/90 text-white p-3 backdrop-blur-md shadow-2xl"
            onClick={e => e.stopPropagation()}
            style={{
              width: 'min(94vw,420px)',
              maxHeight: '92dvh',
              touchAction: 'pan-y',
              overscrollBehavior: 'contain',
              WebkitOverflowScrolling: 'touch',
            }}
          >
            <div className="flex items-center gap-2 mb-2">
              <span className="text-sm font-semibold flex-1">外掛字幕</span>
              <button className={btn} onClick={() => setFontSize(s => Math.max(14, s - 2))}>A-</button>
              <button className={btn} onClick={() => setFontSize(s => Math.min(40, s + 2))}>A+</button>
              <button className={btn} aria-label="關閉字幕面板" onClick={() => setOpen(false)}>✕</button>
            </div>
            <div className="mb-2 rounded-lg bg-white/5 p-2">
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-xs text-white/70 flex-1">字幕時間偏移：<b className="text-white">{fmtOffset(offset)}</b></span>
                <button className={btn} onClick={() => setOffset(0)} disabled={!offset}>歸零</button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[-60, -30, -10, -1, 1, 10, 30, 60].map(d => (
                  <button key={d} className={btn} onClick={() => setOffset(o => Math.round((o + d) * 10) / 10)}>
                    {d < 0 ? `延後${-d >= 60 ? '1分' : -d + '秒'}` : `提前${d >= 60 ? '1分' : d + '秒'}`}
                  </button>
                ))}
              </div>
              <button
                className="mt-2 w-full px-3 py-2 rounded-lg bg-green-600 hover:bg-green-500 text-sm font-semibold disabled:opacity-40"
                onClick={startSync} disabled={!cues.length}
              >🎯 對嘴校正（一按對齊）</button>
              <button className={`${btn} w-full mt-2`} onClick={toggleAutoSync} disabled={!cues.length}>
                {autoSync ? '⏹ 停止自動對嘴聆聽' : '👂 自動對嘴（聽聲音校正，約播 1 分鐘）'}
              </button>
              <div className="text-xs text-white/50 mt-1.5">差很多先用「對嘴校正」一按對齊；字幕比臺詞早出現按「延後」，晚出現按「提前」微調。偏移量依片名記住，同片名換來源或字幕檔都共用，下次開啟自動套用。</div>
            </div>
            {activeName && <div className="text-xs text-green-300 mb-2 break-all">使用中：{activeName}
              <button className={`${btn} ml-2`} onClick={() => { setCues([]); setActiveName(''); saveSaved(videoTitle, null); }}>關閉</button></div>}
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
                <div className="text-sm break-all">
                  {toTaiwanTitle(videoTitle)}（{r.year || '年份不明'}）· {r.lang === 'zht' ? '繁體字幕' : '中文字幕'}
                </div>
                <div className="text-xs text-white/60 break-all">
                  英文原名 {r.movie} · 下載 {r.downloads} · {r.fileName}
                </div>
              </button>
            ))}
            <div className="flex gap-2 mt-2">
              <button className={btn} onClick={() => search()}>重新搜尋</button>
              <button className={btn} onClick={() => fileRef.current?.click()}>上傳字幕檔</button>
              <input ref={fileRef} type="file" accept=".srt,.vtt,.ass" className="hidden"
                onChange={e => e.target.files?.[0] && upload(e.target.files[0])} />
            </div>
            <div className="text-xs text-white/50 mt-2">簡體自動轉繁體；底色可遮硬字幕。時間不對用上方提前/延後按鈕調整。</div>
          </div>
          </div>,
          document.fullscreenElement || document.body
        )}
      </div>
    </>
  );
}
