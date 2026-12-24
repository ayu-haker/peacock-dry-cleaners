import { Tabs } from '../../../components/Tabs';
import { formatPaiseAsInr } from '../../../lib/money';
import { PRICELIST_SERVICES, PRICELIST_SERVICE_LABELS } from '../../../api/pricelist';
import type { PriceListItem, PriceVariant } from '../../../api/pricelist';
import { usePricelist } from '../../pricelist/hooks/usePricelist';

interface ItemPickerProps {
  onAddPiece: (item: PriceListItem, variant: PriceVariant) => void;
  onAddKg: (item: PriceListItem) => void;
}

function ItemCard({ item, onAddPiece, onAddKg }: { item: PriceListItem } & ItemPickerProps) {
  if (item.pricingMode === 'per_kg') {
    return (
      <button
        type="button"
        onClick={() => onAddKg(item)}
        className="rounded-lg bg-cream p-3 text-left ring-1 ring-ink/10 shadow-sm transition-colors hover:ring-pine"
      >
        <span className="inline-block rounded bg-pine/10 px-1.5 py-0.5 text-xs font-medium text-pine">by weight</span>
        <p className="mt-1.5 text-sm font-medium text-ink">{item.name}</p>
        <p className="text-xs text-ink/60">{formatPaiseAsInr(item.ratePerKg ?? 0)} / kg</p>
      </button>
    );
  }

  const single = item.variants.length === 1;
  return (
    <div className="rounded-lg bg-cream p-3 ring-1 ring-ink/10 shadow-sm">
      <p className="text-sm font-medium text-ink">{item.name}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        {item.variants.map((v) => (
          <button
            key={v._id}
            type="button"
            onClick={() => onAddPiece(item, v)}
            className="rounded bg-marigold px-2 py-1 text-xs font-medium text-ink transition-opacity hover:opacity-90"
          >
            {single ? formatPaiseAsInr(v.pricePaise) : `${v.label} · ${formatPaiseAsInr(v.pricePaise)}`}
          </button>
        ))}
      </div>
    </div>
  );
}

export function ItemPicker({ onAddPiece, onAddKg }: ItemPickerProps) {
  const {
    categoriesForService,
    loadingCategories,
    selectedService,
    selectService,
    selectedCategoryId,
    setSelectedCategoryId,
    items,
    loadingItems,
  } = usePricelist();

  return (
    <div>
      <div className="mb-3">
        <Tabs
          options={PRICELIST_SERVICES.map((s) => ({ value: s, label: PRICELIST_SERVICE_LABELS[s] }))}
          value={selectedService}
          onChange={selectService}
        />
      </div>

      {loadingCategories ? (
        <p className="text-sm text-ink/50">Loading…</p>
      ) : (
        <div className="mb-4 border-b border-ink/10 pb-4">
          <Tabs
            options={categoriesForService.map((c) => ({ value: c._id, label: c.name }))}
            value={selectedCategoryId ?? ''}
            onChange={setSelectedCategoryId}
          />
        </div>
      )}

      {loadingItems ? (
        <p className="py-10 text-center text-sm text-ink/50">Loading…</p>
      ) : items.length === 0 ? (
        <p className="py-10 text-center text-sm text-ink/50">No items in this category yet.</p>
      ) : (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {items.map((item) => (
            <ItemCard key={item._id} item={item} onAddPiece={onAddPiece} onAddKg={onAddKg} />
          ))}
        </div>
      )}
    </div>
  );
}
