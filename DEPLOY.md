# Deploy — one Render Web Service (per client)

Laundrify is a **single service**: the Express API serves the built web app from
the same origin, so one URL runs everything. Each client gets their own service
+ database + brand env. Nothing sensitive lives in the repo.

## 1. Database

Create a **MongoDB Atlas** cluster (or any MongoDB). Copy the connection string —
it becomes `MONGODB_URI`. Use a **separate database per client**.

## 2. Create the service on Render

The repo ships a `render.yaml` blueprint.

- Render Dashboard → **New → Blueprint** → pick this repo.
- It creates one Web Service: `buildCommand: npm run build`, `startCommand: npm start`,
  health check `/api/health`.

## 3. Environment variables (Render → the service → Environment)

Required:

| Key | Value |
| --- | --- |
| `MONGODB_URI` | your Atlas connection string |
| `JWT_SECRET` | a long random string (Render can generate it) |
| `CORS_ORIGINS` | the service's public URL, e.g. `https://<service>.onrender.com` (or the custom domain) |
| `COOKIE_NAME` | e.g. `laundrify_session` |
| `NODE_ENV` | `production` |

Branding (build-time — set before the build runs; leave unset for the Laundrify defaults):

| Key | Example |
| --- | --- |
| `VITE_BRAND_NAME` | `Acme Cleaners` |
| `VITE_BRAND_SHORT_NAME` | `Acme` |
| `VITE_BRAND_DOMAIN` | `acmecleaners.in` |

Also commit the client's own `Frontend/public/logo.svg` (white art) and
`Frontend/public/favicon.svg` before deploying, or keep the defaults.

## 4. First admin

After the first deploy, create the HQ admin. Easiest: run the seed once against
the production DB (locally, with `MONGODB_URI` pointing at it):

```bash
npm --prefix Backend run seed        # creates HQ store + super_admin, prints the password
# or set your own:
ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-strong-pass' npm --prefix Backend run admin:set
```

Then sign in and create the real stores, users and price list **in-app**.

## 5. Custom domain (optional)

Add the domain in Render, point DNS, then add it to `CORS_ORIGINS`.

---

**Updates**: push to `main` → Render auto-builds and redeploys (`autoDeployTrigger: commit`).
