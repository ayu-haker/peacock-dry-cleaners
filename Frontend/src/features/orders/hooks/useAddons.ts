import { useCallback, useEffect, useState } from 'react';
import * as addonsApi from '../../../api/addons';
import type { Addon } from '../../../api/addons';

function sortAddons(list: Addon[]): Addon[] {
  return [...list].sort((a, b) => a.scope.localeCompare(b.scope) || a.name.localeCompare(b.name));
}

/** Loads the add-on pick list (global + own store) and manages catalog writes. */
export function useAddons() {
  const [addons, setAddons] = useState<Addon[]>([]);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setAddons(sortAddons(await addonsApi.listAddons()));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const list = await addonsApi.listAddons();
        if (alive) setAddons(sortAddons(list));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, []);

  const create = useCallback(async (name: string, pricePaise: number): Promise<Addon> => {
    const addon = await addonsApi.createAddon({ name, pricePaise });
    setAddons((prev) => sortAddons([...prev, addon]));
    return addon;
  }, []);

  const remove = useCallback(async (id: string): Promise<void> => {
    await addonsApi.deleteAddon(id);
    setAddons((prev) => prev.filter((a) => a._id !== id));
  }, []);

  return { addons, loading, refresh, create, remove };
}
