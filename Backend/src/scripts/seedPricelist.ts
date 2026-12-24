import { connectDb, disconnectDb } from '../config/db';
import { User } from '../modules/users/users.model';
import { PriceListCategory, type PriceListService } from '../modules/pricelist/pricelistCategory.model';
import {
  PriceListItem,
  DEFAULT_GST_RATE,
  DEFAULT_SAC_BY_SERVICE,
} from '../modules/pricelist/pricelistItem.model';

/**
 * Seeds a sample price list.
 *
 * This is a full reset of the master price list: it deletes every category +
 * item and recreates them. That's safe for history — orders and invoices
 * snapshot price/SAC/GST at creation and never dereference the live price
 * list (GUARDRAIL #3), so wiping the catalogue never touches a past bill.
 *
 * Pricing:
 *  - Laundry is per-kg (weight × rate). Minimum load 0.5 kg.
 *  - Dry cleaning + steam iron are per-piece. Items with multiple prices are
 *    size variants (Small / Medium / Large); two-price items are Regular /
 *    Large; single-price items are "Standard".
 *  - GST is 0 for now (small shops) — the field is kept so HQ can raise it.
 */

type SeedItem =
  | { name: string; mode: 'per_kg'; ratePerKg: number; minKg?: number }
  | { name: string; mode: 'per_piece'; prices: number[] };

interface SeedCategory {
  name: string;
  items: SeedItem[];
}

const piece = (name: string, ...prices: number[]): SeedItem => ({ name, mode: 'per_piece', prices });
const perKg = (name: string, ratePerKg: number, minKg = 0.5): SeedItem => ({ name, mode: 'per_kg', ratePerKg, minKg });

const VARIANT_LABELS: Record<number, string[]> = {
  1: ['Standard'],
  2: ['Regular', 'Large'],
  3: ['Small', 'Medium', 'Large'],
};

const PRICE_LIST: Record<PriceListService, SeedCategory[]> = {
  laundry: [
    {
      name: 'Wash (per Kg)',
      items: [perKg('Wash & Fold', 119), perKg('Wash & Iron', 149), perKg('Premium Laundry', 219)],
    },
  ],
  dry_cleaning: [
    {
      name: "Men's Wear",
      items: [
        piece('Shirt', 99),
        piece('Pant', 99),
        piece('Kurta', 129, 149, 189),
        piece('Jodhpuri / Suit 1 Pc', 249, 299),
        piece('Jodhpuri / Suit 2 Pcs', 349, 399),
        piece('Jodhpuri / Suit 3 Pcs', 449, 499),
        piece('Waist Coat', 149),
        piece('Shorts', 89),
        piece('Starch', 30, 50),
        piece('Sweater', 199, 299),
        piece('Shoes', 349),
      ],
    },
    {
      name: "Women's Wear",
      items: [
        piece('Blouse / Top', 79, 99, 149),
        piece('Saree', 199, 299, 399),
        piece('Kurta 1 Pc', 149, 199, 299),
        piece('Kurta 2 Pcs', 229, 329, 429),
        piece('Kurta 3 Pcs', 299, 399, 499),
        piece('Dupatta', 99, 129, 199),
        piece('Palazzo', 149, 199, 249),
        piece('Lehenga', 299, 399, 499),
        piece('Lehenga Choli', 399, 499, 599),
        piece('Lehenga Choli + Dupatta', 499, 599, 699),
        piece('Skirt', 199),
        piece('Shorts', 79),
        piece('Pant', 99),
      ],
    },
    {
      name: 'Kids Wear',
      items: [
        piece('Blouse / Top', 79),
        piece('Lehenga Choli Dupatta', 349),
        piece('Dress Heavy', 249),
        piece('Skirt', 99),
        piece('Frock', 229),
        piece('Kurta + Pant + Dupatta', 349),
        piece('Shorts', 59),
        piece('T-Shirt', 69),
        piece('Suit', 199),
        piece('2 Pc Suit', 249),
        piece('3 Pc Suit', 319),
        piece('Sweater (Full Sleeves)', 129),
        piece('Sweater (Sleeveless)', 99),
      ],
    },
    {
      name: 'Household',
      items: [
        piece('Carpet (per sq ft)', 50),
        piece('Curtain', 399),
        piece('Bath Mat', 59),
        piece('Bath Robe', 149),
        piece('Bath Towel', 79),
        piece('Bed Cover Single', 149),
        piece('Bed Cover Double', 249),
        piece('Blanket Single', 299),
        piece('Blanket Double', 399),
        piece('Cushion Cover', 79),
        piece('Quilt Single', 449),
        piece('Quilt Double', 649),
        piece('Bag', 199),
      ],
    },
  ],
  steam_iron: [
    {
      name: "Men's Wear",
      items: [
        piece('Shirt', 15),
        piece('Pant', 15),
        piece('Kurta', 20),
        piece('Jodhpuri / Suit 1 Pc', 59, 79),
        piece('Jodhpuri / Suit 2 Pcs', 79, 99),
        piece('Jodhpuri / Suit 3 Pcs', 99, 119),
        piece('Waist Coat', 49),
        piece('Shorts', 15),
      ],
    },
    {
      name: "Women's Wear",
      items: [
        piece('Blouse / Top', 29, 39, 49),
        piece('Saree', 60, 70, 80),
        piece('Kurta 1 Pc', 20, 30, 40),
        piece('Kurta 2 Pcs', 40, 50, 60),
        piece('Kurta 3 Pcs', 60, 70, 80),
        piece('Dupatta', 30, 40, 50),
        piece('Palazzo', 20, 30, 40),
        piece('Lehenga', 100, 120, 140),
        piece('Lehenga Choli', 120, 140, 160),
        piece('Lehenga Choli + Dupatta', 140, 160, 180),
        piece('Skirt', 40),
        piece('Shorts', 15),
        piece('Pant', 15),
      ],
    },
    {
      name: 'Kids Wear',
      items: [
        piece('Blouse / Top', 29),
        piece('Lehenga Choli Dupatta', 159),
        piece('Dress Heavy', 129),
        piece('Skirt', 39),
        piece('Frock', 119),
        piece('Kurta + Pant + Dupatta', 149),
        piece('Shorts', 19),
        piece('T-Shirt', 29),
        piece('Suit', 99),
        piece('2 Pc Suit', 119),
        piece('3 Pc Suit', 179),
        piece('Sweater (Full Sleeves)', 55),
        piece('Sweater (Sleeveless)', 45),
      ],
    },
  ],
};

function variantsFor(prices: number[]): Array<{ label: string; pricePaise: number }> {
  const labels = VARIANT_LABELS[prices.length] ?? prices.map((_, i) => `Option ${i + 1}`);
  return prices.map((price, i) => ({ label: labels[i]!, pricePaise: Math.round(price * 100) }));
}

async function seed(): Promise<void> {
  await connectDb();

  const admin = await User.findOne({ role: 'super_admin' });
  if (!admin) {
    // eslint-disable-next-line no-console
    console.error('[seed:pricelist] no super_admin found — run `npm run seed` first.');
    await disconnectDb();
    process.exit(1);
  }

  await PriceListItem.deleteMany({});
  await PriceListCategory.deleteMany({});

  let categoryCount = 0;
  let itemCount = 0;

  for (const [service, categories] of Object.entries(PRICE_LIST) as [PriceListService, SeedCategory[]][]) {
    for (let i = 0; i < categories.length; i += 1) {
      const seedCat = categories[i]!;
      const category = await PriceListCategory.create({ service, name: seedCat.name, sortOrder: i });
      categoryCount += 1;

      for (const item of seedCat.items) {
        await PriceListItem.create({
          categoryId: category._id,
          name: item.name,
          pricingMode: item.mode,
          variants: item.mode === 'per_piece' ? variantsFor(item.prices) : [],
          ratePerKg: item.mode === 'per_kg' ? Math.round(item.ratePerKg * 100) : null,
          minKg: item.mode === 'per_kg' ? (item.minKg ?? null) : null,
          sacCode: DEFAULT_SAC_BY_SERVICE[service],
          gstRate: DEFAULT_GST_RATE,
          createdBy: admin._id,
        });
        itemCount += 1;
      }
    }
  }

  // eslint-disable-next-line no-console
  console.log(`[seed:pricelist] reset done — ${categoryCount} categories, ${itemCount} items.`);

  await disconnectDb();
}

seed().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('[seed:pricelist] failed:', err);
  process.exit(1);
});
