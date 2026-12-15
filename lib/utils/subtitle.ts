import { toTraditional } from './zh-convert';

export interface SubtitleCue { start: number; end: number; text: string }

function parseTime(s: string): number {
  const m = s.trim().match(/(?:(\d+):)?(\d{1,2}):(\d{2})[.,](\d{1,3})/);
  if (!m) return NaN;
  return (+(m[1] || 0)) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4].padEnd(3, '0')) / 1000;
}

function clean(text: string): string {
  return toTraditional(
    text.replace(/\{[^}]*\}/g, '').replace(/<[^>]+>/g, '')
      .replace(/\\N/g, '\n').replace(/&nbsp;/g, ' ').trim()
  );
}

/** Parse SRT / WebVTT / ASS subtitle text into cues (Simplified -> Traditional). */
export function parseSubtitles(raw: string): SubtitleCue[] {
  const text = raw.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const cues: SubtitleCue[] = [];

  if (/\[Events\]/i.test(text) || /^Dialogue:/im.test(text)) {
    for (const line of text.split('\n')) {
      if (!line.startsWith('Dialogue:')) continue;
      const parts = line.slice(9).split(',');
      if (parts.length < 10) continue;
      const start = parseTime(parts[1]); const end = parseTime(parts[2]);
      const body = clean(parts.slice(9).join(','));
      if (isFinite(start) && isFinite(end) && body) cues.push({ start, end, text: body });
    }
    return cues.sort((a, b) => a.start - b.start);
  }

  for (const block of text.split(/\n\n+/)) {
    const lines = block.split('\n').filter(Boolean);
    const idx = lines.findIndex(l => l.includes('-->'));
    if (idx < 0) continue;
    const [a, b] = lines[idx].split('-->');
    const start = parseTime(a); const end = parseTime(b);
    const body = clean(lines.slice(idx + 1).join('\n'));
    if (isFinite(start) && isFinite(end) && body) cues.push({ start, end, text: body });
  }
  return cues.sort((a, b) => a.start - b.start);
}

export function cueAt(cues: SubtitleCue[], time: number): string {
  // Binary-search the last cue starting at/before time, then scan back:
  // cues can overlap (signs/songs over dialogue), and a plain binary
  // search misses an active long cue when a short cue sits inside it.
  let lo = 0, hi = cues.length - 1, idx = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid].start <= time) { idx = mid; lo = mid + 1; }
    else hi = mid - 1;
  }
  if (idx < 0) return '';
  const active: string[] = [];
  for (let i = idx; i >= 0 && i > idx - 30; i--) {
    if (time <= cues[i].end && !active.includes(cues[i].text)) {
      active.unshift(cues[i].text);
    }
    // Starts only get earlier going back; stop once far behind.
    if (cues[i].start < time - 30) break;
  }
  return active.join('\n');
}
