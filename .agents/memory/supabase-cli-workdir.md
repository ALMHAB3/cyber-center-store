---
name: Supabase CLI workdir
description: Avoid hidden local migration files when running the CLI through pnpm filters.
---

When invoking Supabase CLI through `pnpm --filter <package> exec`, pass an absolute directory to the CLI's `--workdir` option. A relative artifact path is resolved from the filtered package's working directory and can make the CLI list no local migrations even though they exist.

Do not invoke Supabase CLI through pnpm with a secret connection URL in its arguments: pnpm can print the expanded command after a CLI failure, exposing the URL. Invoke the CLI directly, and rotate the database credential if it is ever printed.

**Why:** The filtered pnpm command changes the process working directory before Supabase CLI resolves relative paths. Its failure output can also include expanded arguments, so production migration checks must not expose credentials.

**How to apply:** Use the absolute path to the artifact directory whenever invoking the CLI. If a secret URL is required, avoid pnpm wrappers and confirm that error output cannot echo it. Verify local and remote migration versions before writing.
