import { useCallback, useEffect, useMemo, useState } from 'react';

/**
 * Checkbox selection for a list of rows keyed by `_id`. Selection is pruned
 * when rows change (page/filter switch, silent refresh) so a hidden row can
 * never stay silently selected.
 */
export function useRowSelection<T extends { _id: string }>(rows: T[]) {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

  const visibleIds = useMemo(() => rows.map((r) => r._id), [rows]);

  useEffect(() => {
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const present = new Set(visibleIds);
      const next = new Set<string>();
      prev.forEach((id) => {
        if (present.has(id)) next.add(id);
      });
      return next.size === prev.size ? prev : next;
    });
  }, [visibleIds]);

  const toggle = useCallback((id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const clear = useCallback(() => setSelectedIds(new Set()), []);

  const setAll = useCallback(
    (on: boolean) => setSelectedIds(on ? new Set(visibleIds) : new Set()),
    [visibleIds],
  );

  return { selectedIds, toggle, clear, setAll };
}
