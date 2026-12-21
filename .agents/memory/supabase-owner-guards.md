---
name: Supabase owner-only RPC guards
description: Avoid relying on a missing owner helper in production SQL functions.
---

For Voltura owner-only RPCs, verify that any shared owner-check function exists in the target Supabase database. If it does not, check `public.profiles` using `auth.uid()`, `role = 'admin'`, and `is_owner = true`.

**Why:** The production function catalog did not contain `public.is_owner()` even though older migration files referenced it.

**How to apply:** Before adding or invoking an owner-only RPC, inspect the production helper and profile schema; use a verified helper or the explicit owner-profile predicate.
