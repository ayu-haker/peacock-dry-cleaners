import { useCallback, useEffect, useMemo, useState } from 'react';
import * as pricelistApi from '../../../api/pricelist';
import type { PriceListCategory, PriceListItem, PriceListService } from '../../../api/pricelist';

export function usePricelist(defaultService: PriceListService = 'laundry') {
  const [categories, setCategories] = useState<PriceListCategory[]>([]);
  const [loadingCategories, setLoadingCategories] = useState(true);

  const [selectedService, setSelectedService] = useState<PriceListService>(defaultService);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);

  const [items, setItems] = useState<PriceListItem[]>([]);
  const [loadingItems, setLoadingItems] = useState(false);

  useEffect(() => {
    let cancelled = false;
    pricelistApi
      .listCategories()
      .then((cats) => {
        if (cancelled) return;
        setCategories(cats);
        const first = cats.find((c) => c.service === defaultService);
        if (first) setSelectedCategoryId(first._id);
      })
      .finally(() => {
        if (!cancelled) setLoadingCategories(false);
      });
    return () => {
      cancelled = true;
    };
    // Only ever runs once — categories are static enough for a session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const categoriesForService = useMemo(
    () =>
      categories
        .filter((c) => c.service === selectedService)
        .sort((a, b) => a.sortOrder - b.sortOrder),
    [categories, selectedService],
  );

  function selectService(service: PriceListService) {
    setSelectedService(service);
    const first = categories.find((c) => c.service === service);
    setSelectedCategoryId(first ? first._id : null);
  }

  const refreshItems = useCallback(async () => {
    if (!selectedCategoryId) {
      setItems([]);
      return;
    }
    setLoadingItems(true);
    try {
      const list = await pricelistApi.listItems(selectedCategoryId);
      setItems(list);
    } finally {
      setLoadingItems(false);
    }
  }, [selectedCategoryId]);

  useEffect(() => {
    void refreshItems();
  }, [refreshItems]);

  return {
    categories,
    categoriesForService,
    loadingCategories,
    selectedService,
    selectService,
    selectedCategoryId,
    setSelectedCategoryId,
    items,
    loadingItems,
    refreshItems,
  };
}
