import type { VideoSource } from '@/lib/types';

export interface SourceHealthResult {
  id: string; name: string; baseUrl: string;
  ok: boolean; latencyMs: number; error?: string;
}
export interface SourceHealthReport {
  checkedAt: number;
  results: SourceHealthResult[];
  candidates: SourceHealthResult[];
  summary: { total: number; ok: number; failed: number; newCandidates: number };
}

const STATE_KEY = 'kvideo-source-health-state';
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

interface HealthState { lastCheckedAt: number; failCounts: Record<string, number>; autoDisabled: string[] }

function stateKey(group: string) { return group === 'premium' ? `${STATE_KEY}-premium` : STATE_KEY; }
function loadState(group = 'normal'): HealthState {
  try {
    const raw = localStorage.getItem(stateKey(group));
    if (raw) { const p = JSON.parse(raw); return { lastCheckedAt: p.lastCheckedAt || 0, failCounts: p.failCounts || {}, autoDisabled: p.autoDisabled || [] }; }
  } catch { /* ignore */ }
  return { lastCheckedAt: 0, failCounts: {}, autoDisabled: [] };
}
function saveState(s: HealthState, group = 'normal') {
  try { localStorage.setItem(stateKey(group), JSON.stringify(s)); } catch { /* ignore */ }
}

export function isHealthCheckDue(group: 'normal' | 'premium' = 'normal'): boolean {
  if (typeof window === 'undefined') return false;
  return Date.now() - loadState(group).lastCheckedAt > WEEK_MS;
}

/**
 * Probe all sources server-side, then apply:
 * - source failing 2 consecutive checks -> enabled=false (kept, not deleted;
 *   re-enabled automatically if a later check passes)
 * - verified new candidates from the public pool -> appended enabled
 * Returns updated sources + report, or null on network failure (no changes).
 */
export async function runSourceHealthCheck(
  sources: VideoSource[],
  includeCandidates = true,
  group: 'normal' | 'premium' = 'normal',
): Promise<{ sources: VideoSource[]; report: SourceHealthReport; disabled: string[]; added: string[] } | null> {
  let report: SourceHealthReport;
  try {
    const res = await fetch('/api/source-health', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sources: sources.map(s => ({ id: s.id, name: s.name, baseUrl: s.baseUrl })),
        includeCandidates,
        group,
      }),
    });
    if (!res.ok) return null;
    report = await res.json();
  } catch { return null; }

  const state = loadState(group);
  const byId = new Map(report.results.map(r => [r.id, r]));
  const disabled: string[] = [];
  const updated = sources.map(s => {
    const r = byId.get(s.id);
    if (!r) return s;
    if (r.ok) {
      delete state.failCounts[s.id];
      // Re-enable only sources we auto-disabled (never override manual off)
      if (state.autoDisabled.includes(s.id)) {
        state.autoDisabled = state.autoDisabled.filter(id => id !== s.id);
        return { ...s, enabled: true };
      }
      return s;
    }
    state.failCounts[s.id] = (state.failCounts[s.id] || 0) + 1;
    if (state.failCounts[s.id] >= 2 && s.enabled !== false) {
      disabled.push(s.name);
      if (!state.autoDisabled.includes(s.id)) state.autoDisabled.push(s.id);
      return { ...s, enabled: false };
    }
    return s;
  });

  const knownUrls = new Set(updated.map(s => s.baseUrl.replace(/\/+$/, '').toLowerCase()));
  const added: string[] = [];
  for (const c of report.candidates) {
    if (knownUrls.has(c.baseUrl.replace(/\/+$/, '').toLowerCase())) continue;
    updated.push({
      id: c.id, name: c.name, baseUrl: c.baseUrl,
      searchPath: '', detailPath: '', enabled: true,
      priority: updated.length + 1, group,
    });
    added.push(c.name);
  }

  state.lastCheckedAt = report.checkedAt;
  saveState(state, group);
  return { sources: updated, report, disabled, added };
}

const MANUAL_KEY = 'kvideo-source-manual-overrides';
export function markManualOverride(baseUrl: string) {
  try {
    const list: string[] = JSON.parse(localStorage.getItem(MANUAL_KEY) || '[]');
    const key = baseUrl.replace(/\/+$/, '').toLowerCase();
    if (!list.includes(key)) { list.push(key); localStorage.setItem(MANUAL_KEY, JSON.stringify(list)); }
  } catch { /* ignore */ }
}

/** Site-wide shared health status (public/source-health-shared.json, updated
 *  weekly by the maintainer): on open, disable shared-dead sources and add
 *  shared verified new ones on every device/account. Sources the user
 *  toggled manually are never overridden. */
export async function applySharedHealthStatus(sources: VideoSource[], group: 'normal' | 'premium' = 'normal'): Promise<{ sources: VideoSource[]; disabled: string[]; added: string[] } | null> {
  let sharedAll: { disabled?: { name: string; baseUrl: string }[]; added?: { id: string; name: string; baseUrl: string }[]; premium?: { disabled?: { name: string; baseUrl: string }[]; added?: { id: string; name: string; baseUrl: string }[] } };
  try {
    const res = await fetch('/source-health-shared.json', { cache: 'no-cache' });
    if (!res.ok) return null;
    sharedAll = await res.json();
  } catch { return null; }
  const shared = group === 'premium' ? (sharedAll.premium || {}) : sharedAll;
  let manual: string[] = [];
  try { manual = JSON.parse(localStorage.getItem(MANUAL_KEY) || '[]'); } catch { /* ignore */ }
  const dead = new Set((shared.disabled || []).map(d => d.baseUrl.replace(/\/+$/, '').toLowerCase()));
  const disabled: string[] = [];
  const updated = sources.map(s => {
    const key = s.baseUrl.replace(/\/+$/, '').toLowerCase();
    if (dead.has(key) && s.enabled !== false && !manual.includes(key)) {
      disabled.push(s.name);
      return { ...s, enabled: false };
    }
    return s;
  });
  const known = new Set(updated.map(s => s.baseUrl.replace(/\/+$/, '').toLowerCase()));
  const added: string[] = [];
  for (const c of shared.added || []) {
    if (known.has(c.baseUrl.replace(/\/+$/, '').toLowerCase())) continue;
    updated.push({ id: c.id, name: c.name, baseUrl: c.baseUrl, searchPath: '', detailPath: '', enabled: true, priority: updated.length + 1, group });
    added.push(c.name);
  }
  return { sources: updated, disabled, added };
}
