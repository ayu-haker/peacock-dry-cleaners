import { useEffect, useState } from 'react';
import * as dashboardApi from '../../../api/dashboard';
import type { DashboardOverview } from '../../../api/dashboard';
import { cachedFetch, getCachedValue } from '../../../lib/cache';

const CACHE_KEY = 'dashboard:overview';

export function useOverview() {
  const cached = getCachedValue<DashboardOverview>(CACHE_KEY);
  const [overview, setOverview] = useState<DashboardOverview | null>(() => cached ?? null);
  const [loading, setLoading] = useState(!cached);

  useEffect(() => {
    let cancelled = false;
    cachedFetch(CACHE_KEY, () => dashboardApi.getOverview(), { staleTime: 60_000 })
      .then((data) => {
        if (!cancelled) setOverview(data);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return { overview, loading };
}
