/**
 * Short service identifiers shown on the garment tag AND the bill, so both agree.
 * Per-piece services map directly; per-kg laundry abbreviates by the wash item
 * (since every per-kg garment shares the service "laundry").
 */
export const SERVICE_ABBR: Record<string, string> = {
  dry_cleaning: 'DC',
  steam_iron: 'SI',
};

/** Premium Laundry → PI, Wash & Fold → WF, Wash & Iron → WI; else the initials. */
export function laundryAbbr(itemName: string): string {
  const n = itemName.toLowerCase();
  if (n.includes('premium')) return 'PI';
  if (n.includes('fold')) return 'WF';
  if (n.includes('iron')) return 'WI';
  return itemName
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
    .slice(0, 3);
}
