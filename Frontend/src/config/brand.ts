/**
 * White-label branding — the single source of truth for the product name, logo
 * and public domain. Every deploy overrides these at build time via Vite env
 * (set VITE_BRAND_* in the Frontend build environment); the defaults ship as
 * "Laundrify" so an un-configured build still runs.
 *
 * The logo art is white (so it shows on the coloured navbar); on white
 * backgrounds (bill, login, public bill) it is painted dark with a CSS
 * `invert`, so one asset covers both. Drop in your own `/logo.svg` to rebrand.
 */
export const brand = {
  name: import.meta.env.VITE_BRAND_NAME || 'Peacock Dry Cleaners',
  shortName: import.meta.env.VITE_BRAND_SHORT_NAME || 'Peacock',
  domain: import.meta.env.VITE_BRAND_DOMAIN || 'peacockdrycleaners.in',
  logo: import.meta.env.VITE_BRAND_LOGO || '/logo.jpg',
};
