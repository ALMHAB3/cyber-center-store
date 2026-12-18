# Voltura Center

Arabic RTL electronics storefront from `ALMHAB3/Voltura.Center`, using Supabase for authentication, PostgreSQL, and image storage.

## Run & Operate

- Web preview: `pnpm --filter @workspace/voltura-center run dev`
- Typecheck all packages: `pnpm run typecheck`
- Web-only typecheck: `pnpm --filter @workspace/voltura-center run typecheck`
- Required app configuration: `NEXT_PUBLIC_SITE_URL`, `NEXT_PUBLIC_SUPABASE_URL`, and `NEXT_PUBLIC_SUPABASE_ANON_KEY`.
- `SUPABASE_SERVICE_ROLE_KEY` is server-only for admin setup and role verification; never expose it to the browser.

## Stack

- Next.js 16, React, Tailwind CSS 4
- Supabase Auth, PostgreSQL, and Storage
- pnpm workspace and TypeScript

## Where things live

- `artifacts/voltura-center/src/app/`: storefront, account, and admin routes
- `artifacts/voltura-center/src/app/actions/`: server-side account, store, and admin operations
- `artifacts/voltura-center/src/lib/supabase/`: browser, server, and session-aware Supabase clients
- `artifacts/voltura-center/supabase/migrations/`: database schema and function migrations
- `artifacts/voltura-center/supabase/seed.sql`: initial categories, cities, and home banners

## Architecture decisions

- Supabase provides authentication, database access, row-level security, and product image storage.
- Product image uploads use the Supabase Storage `media` bucket.
- Database functions and policies are part of the checked-in Supabase migrations.

## Product

The app is an Arabic electronics storefront with search, categories, product pages, guest carts and checkout, and order tracking. Customer self-registration is disabled. The owner signs in at `/admin` and can create manager accounts using a username and password, then configure their module and action permissions. New manager accounts do not receive email invitations; the owner can edit their usernames, names, permissions, and passwords. Existing managers without saved permissions retain the legacy product-creation and daily-sales access until the owner changes them. Username accounts use a non-routable internal Auth email.

## Gotchas

- Apply the Supabase migrations and seed before using store pages or admin tools.
- Use `next/script` with `afterInteractive` for theme initialization; a raw script in the root layout causes React warnings, and putting it in `<head>` can conflict with Replit's injected devtools script.
- The seed has no products or admin user; add products in `/admin` and create the first admin with `scripts/create-admin.mjs`.
- Keep Supabase Auth signups disabled; it is used only for existing administrator sign-in and password recovery.
- Vanex shipment requests still need to be checked against Vanex's current API documentation.
- Do not include browser-submitted product prices or admin permissions as trusted values; validate and calculate them on the server.
