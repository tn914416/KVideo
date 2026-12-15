import { useEffect, useRef } from 'react';
import { settingsStore } from '@/lib/store/settings-store';
import { applySharedHealthStatus, isHealthCheckDue, runSourceHealthCheck } from '@/lib/utils/source-health';

/** Weekly background source health check (normal + premium): disable dead
 *  sources (2 consecutive failures), re-enable recovered ones, add verified
 *  new candidates. Site-wide shared status applied first on every open. */
export function useSourceHealthSync() {
  const ranRef = useRef(false);
  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;
    const timer = setTimeout(async () => {
      for (const group of ['normal', 'premium'] as const) {
        const key = group === 'premium' ? 'premiumSources' : 'sources';
        const settings = settingsStore.getSettings();
        if (!settings[key]?.length) continue;
        const shared = await applySharedHealthStatus(settings[key], group);
        if (shared && (shared.disabled.length || shared.added.length)) {
          const cur = settingsStore.getSettings();
          settingsStore.saveSettings(group === 'premium' ? { ...cur, premiumSources: shared.sources } : { ...cur, sources: shared.sources });
          console.info(`[source-health:${group}] shared disabled:`, shared.disabled, 'added:', shared.added);
        }
        if (!isHealthCheckDue(group)) continue;
        const result = await runSourceHealthCheck(settingsStore.getSettings()[key], true, group);
        if (!result) continue;
        if (result.disabled.length || result.added.length) {
          const cur = settingsStore.getSettings();
          settingsStore.saveSettings(group === 'premium' ? { ...cur, premiumSources: result.sources } : { ...cur, sources: result.sources });
          console.info(`[source-health:${group}] disabled:`, result.disabled, 'added:', result.added);
        }
      }
    }, 8000); // after subscription sync, off the critical path
    return () => clearTimeout(timer);
  }, []);
}
