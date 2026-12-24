# Laundrify

A multi-store **laundry & dry-cleaning franchise CRM** — white-label, self-hosted.
One Node service runs the API and serves the built web app from the same origin.

## Features

- **Orders** — booking, per-garment QR tags, GST tax invoices, printable + WhatsApp bill link.
- **HQ plant workflow** — 2-stage QR scan (receive at HQ → dispatch to store), per-garment tracking.
- **Payments** — cash / UPI / wallet, partial collection, round-off, idempotent + atomic (never overpays).
- **Multi-store** — HQ + franchise branches, per-store sequences and challan numbers.
- **Customers, pricing, add-ons, expenses, reports** (Excel export), **per-user roles & capabilities**.

## Stack

React + Vite (TypeScript) · Node + Express 5 · MongoDB (Mongoose) · JWT cookie auth · PWA.

## White-labelling

Branding is config-driven — no code edits to rebrand:

- **Name / domain / logo**: set `VITE_BRAND_*` in the build environment (see `Frontend/.env.example`)
  and drop your own `Frontend/public/logo.svg` (white art) + `Frontend/public/favicon.svg`.
- **Backend**: `COOKIE_NAME` and the rest are env-driven (see `Backend/.env.example`).

Single source of truth: [`Frontend/src/config/brand.ts`](Frontend/src/config/brand.ts).

## Quick start (local)

```bash
# 1. Backend
cd Backend
cp .env.example .env            # set MONGODB_URI + JWT_SECRET
npm install
npm run seed                    # creates one HQ store + a super_admin (prints the password)
npm run dev                     # API on :4000

# 2. Frontend (new terminal)
cd Frontend
cp .env.example .env.development
npm install
npm run dev                     # app on :5173
```

Then sign in with the seeded admin, create your stores and price list in-app.

```bash
npm run seed:pricelist          # optional: a sample price list to start from
npm run admin:set               # (re)set the super_admin password
```

## Tests

```bash
npm --prefix Backend test                                   # unit tests
TEST_MONGODB_URI=mongodb://127.0.0.1:27017/laundrify_test \
  npm --prefix Backend test                                 # + DB integration tests
```

## Deploy

See [DEPLOY.md](DEPLOY.md) — one Render Web Service hosts the API and the built app.
