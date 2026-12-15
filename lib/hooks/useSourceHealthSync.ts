import { useEffect, useRef } from 'react';
import { settingsStore } from '@/lib/store/settings-store';
import { isHealthCheckDue, runSourceHealthCheck } from '@/lib/utils/source-health';

/** Weekly background source health check: disable dead sources (2 consecutive
 *  failures), re-enable recovered ones, add verified new candidates. */
export function useSourceHealthSync() {
  const ranRef = useRef(false);
  useEffect(() => {
    if (ranRef.current) return;
    ranRef.current = true;
    if (!isHealthCheckDue()) return;
    const timer = setTimeout(async () => {
      const settings = settingsStore.getSettings();
      if (!settings.sources?.length) return;
      const result = await runSourceHealthCheck(settings.sources, true);
      if (!result) return;
      if (result.disabled.length || result.added.length) {
        settingsStore.saveSettings({ ...settingsStore.getSettings(), sources: result.sources });
        console.info('[source-health] disabled:', result.disabled, 'added:', result.added);
      }
    }, 8000); // after subscription sync, off the critical path
    return () => clearTimeout(timer);
  }, []);
}
