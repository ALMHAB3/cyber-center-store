# Voltura Center

Arabic RTL electronics storefront, migrated from the source repository to Replit PostgreSQL and Replit App Storage.

## Run & Operate

- Web preview: `pnpm --filter @workspace/voltura-center run dev`
- API and App Storage routes: `pnpm --filter @workspace/api-server run dev`
- Typecheck all packages: `pnpm run typecheck`
- Web-only typecheck: `pnpm --filter @workspace/voltura-center run typecheck`
- Regenerate API validation types: `pnpm --filter @workspace/api-spec run codegen`
- Required platform configuration: Replit PostgreSQL (`DATABASE_URL`) and App Storage (bucket environment variables).

## Stack

- Next.js 16, React, Tailwind CSS 4
- PostgreSQL with `pg` for the storefront's data and sessions
- Express API server for persistent App Storage image upload and delivery
- pnpm workspace and TypeScript

## Where things live

- `artifacts/voltura-center/src/app/`: storefront, account, and admin routes
- `artifacts/voltura-center/src/app/actions/`: server-side account, store, and admin operations
- `artifacts/voltura-center/src/lib/db.ts`: PostgreSQL pool and shared query helpers
- `artifacts/voltura-center/src/lib/auth.ts`: PostgreSQL-backed account sessions and access checks
- `artifacts/api-server/src/routes/storage.ts`: signed image uploads and object serving
- `lib/api-spec/openapi.yaml`: API source of truth; regenerate Zod validators after edits
- `supabase/`: original source SQL retained for reference only; do not use to run the Replit app

## Architecture decisions

- The application uses PostgreSQL directly; it does not use Supabase clients or Supabase Auth.
- Product images uploaded by admins use Replit App Storage; demo images remain in the app's public assets.
- API upload requests validate the PostgreSQL session and admin role before issuing a signed upload URL.
- Database calculations and business rules that used to depend on Supabase functions run in TypeScript and SQL transactions.

## Product

The app is an Arabic electronics storefront with search, categories, product pages, carts, checkout, order tracking, customer accounts, and an admin dashboard.

## Gotchas

- The API server must be running for admin image upload and persistent image serving.
- Password reset email delivery is not configured; signed-in users can change their password.
- Vanex shipment requests still need to be checked against Vanex's current API documentation.
- Do not include browser-submitted product prices or admin permissions as trusted values; validate and calculate them on the server.
