import { useState } from 'react';
import { Card } from '../components/Card';
import { Tabs } from '../components/Tabs';
import { useAuth } from '../hooks/useAuth';
import * as pricelistApi from '../api/pricelist';
import {
  PRICELIST_SERVICES,
  PRICELIST_SERVICE_LABELS,
  DEFAULT_SAC_BY_SERVICE,
  type PriceListItem,
  type PriceListItemInput,
} from '../api/pricelist';
import { ItemFormDialog } from '../features/pricelist/components/ItemFormDialog';
import { PriceListTable } from '../features/pricelist/components/PriceListTable';
import { AddonsManager } from '../features/pricelist/components/AddonsManager';
import { usePricelist } from '../features/pricelist/hooks/usePricelist';

export default function PriceListPage() {
  const { user } = useAuth();
  const canEdit = user?.role === 'super_admin';

  const {
    categoriesForService,
    loadingCategories,
    selectedService,
    selectService,
    selectedCategoryId,
    setSelectedCategoryId,
    items,
    loadingItems,
    refreshItems,
  } = usePricelist();

  const [dialogState, setDialogState] = useState<{ mode: 'add' } | { mode: 'edit'; item: PriceListItem } | null>(
    null,
  );

  async function handleCreate(input: PriceListItemInput) {
    if (!selectedCategoryId) return;
    await pricelistApi.createItem(selectedCategoryId, input);
    setDialogState(null);
    await refreshItems();
  }

  async function handleUpdate(itemId: string, input: PriceListItemInput) {
    await pricelistApi.updateItem(itemId, input);
    setDialogState(null);
    await refreshItems();
  }

  async function handleDelete(item: PriceListItem) {
    if (!window.confirm(`Delete "${item.name}"? This can't be undone.`)) return;
    await pricelistApi.deleteItem(item._id);
    await refreshItems();
  }

  return (
    <div>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl">{canEdit ? 'Master Price List' : 'Price List'}</h1>
        {canEdit ? (
          <button
            type="button"
            className="btn-cta"
            onClick={() => setDialogState({ mode: 'add' })}
            disabled={!selectedCategoryId}
          >
            + Add item
          </button>
        ) : null}
      </div>

      {!canEdit ? (
        <p className="mb-4 text-sm text-ink/60">
          HQ controls this price list — pick items from here when building a customer's order.
        </p>
      ) : null}

      <AddonsManager />

      <div className="mb-4">
        <Tabs
          options={PRICELIST_SERVICES.map((s) => ({ value: s, label: PRICELIST_SERVICE_LABELS[s] }))}
          value={selectedService}
          onChange={selectService}
        />
      </div>

      {loadingCategories ? (
        <p className="text-sm text-ink/50">Loading…</p>
      ) : categoriesForService.length === 0 ? (
        <Card>
          <p className="text-ink/70">No categories under {PRICELIST_SERVICE_LABELS[selectedService]} yet.</p>
        </Card>
      ) : (
        <>
          <div className="mb-4 border-b border-ink/10 pb-4">
            <Tabs
              options={categoriesForService.map((c) => ({ value: c._id, label: c.name }))}
              value={selectedCategoryId ?? ''}
              onChange={setSelectedCategoryId}
            />
          </div>

          {loadingItems ? (
            <p className="py-10 text-center text-sm text-ink/50">Loading…</p>
          ) : (
            <PriceListTable
              items={items}
              canEdit={canEdit}
              onEdit={(item) => setDialogState({ mode: 'edit', item })}
              onDelete={(item) => void handleDelete(item)}
            />
          )}
        </>
      )}

      {dialogState ? (
        <ItemFormDialog
          initial={dialogState.mode === 'edit' ? dialogState.item : undefined}
          defaultSacCode={DEFAULT_SAC_BY_SERVICE[selectedService]}
          onClose={() => setDialogState(null)}
          onSubmit={(input) =>
            dialogState.mode === 'edit' ? handleUpdate(dialogState.item._id, input) : handleCreate(input)
          }
        />
      ) : null}
    </div>
  );
}
