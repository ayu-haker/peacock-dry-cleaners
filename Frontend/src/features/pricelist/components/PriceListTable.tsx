import type { PriceListItem } from '../../../api/pricelist';
import { formatPaiseAsInr } from '../../../lib/money';

interface PriceListTableProps {
  items: PriceListItem[];
  canEdit: boolean;
  onEdit: (item: PriceListItem) => void;
  onDelete: (item: PriceListItem) => void;
}

/** Human-readable price cell: a per-kg rate, or the per-piece size variants. */
function PriceCell({ item }: { item: PriceListItem }) {
  if (item.pricingMode === 'per_kg') {
    return (
      <span className="text-ink/80">
        {formatPaiseAsInr(item.ratePerKg ?? 0)} <span className="text-ink/50">/ kg</span>
        {item.minKg ? <span className="text-ink/50"> · min {item.minKg} kg</span> : null}
      </span>
    );
  }
  // Single "Standard" variant reads as just the price; sizes list each option.
  if (item.variants.length === 1 && item.variants[0]!.label.toLowerCase() === 'standard') {
    return <span className="text-ink/80">{formatPaiseAsInr(item.variants[0]!.pricePaise)}</span>;
  }
  return (
    <span className="flex flex-wrap gap-x-3 gap-y-1">
      {item.variants.map((v) => (
        <span key={v._id} className="text-ink/80">
          <span className="text-ink/50">{v.label}</span> {formatPaiseAsInr(v.pricePaise)}
        </span>
      ))}
    </span>
  );
}

export function PriceListTable({ items, canEdit, onEdit, onDelete }: PriceListTableProps) {
  if (items.length === 0) {
    return <p className="py-10 text-center text-sm text-ink/50">No items in this category yet.</p>;
  }

  return (
    <div className="overflow-x-auto rounded-lg ring-1 ring-ink/10">
      <table className="w-full min-w-[420px] border-collapse text-left text-sm">
        <thead>
          <tr className="bg-pine text-cream">
            <th className="px-4 py-2.5 font-medium">Item</th>
            <th className="px-4 py-2.5 font-medium">Price</th>
            {canEdit ? <th className="px-4 py-2.5 text-right font-medium">Actions</th> : null}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item._id} className="border-t border-ink/10 bg-cream">
              <td className="px-4 py-2.5 text-ink">
                {item.name}
                {item.pricingMode === 'per_kg' ? (
                  <span className="ml-2 rounded bg-pine/10 px-1.5 py-0.5 text-xs font-medium text-pine">by weight</span>
                ) : null}
              </td>
              <td className="px-4 py-2.5">
                <PriceCell item={item} />
              </td>
              {canEdit ? (
                <td className="px-4 py-2.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onEdit(item)}
                    className="mr-4 text-sm font-medium text-pine hover:underline"
                  >
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item)}
                    className="text-error text-sm hover:underline"
                  >
                    Delete
                  </button>
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
