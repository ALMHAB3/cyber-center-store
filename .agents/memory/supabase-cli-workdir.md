---
name: Supabase CLI workdir
description: Avoid hidden local migration files when running the CLI through pnpm filters.
---

When invoking Supabase CLI through `pnpm --filter <package> exec`, pass an absolute directory to the CLI's `--workdir` option. A relative artifact path is resolved from the filtered package's working directory and can make the CLI list no local migrations even though they exist.

**Why:** The filtered pnpm command changes the process working directory before Supabase CLI resolves relative paths, which can make a production migration check appear to have no local files.

**How to apply:** Use the absolute path to the artifact directory whenever listing or applying migrations through a filtered pnpm command; verify local and remote migration versions before writing.
