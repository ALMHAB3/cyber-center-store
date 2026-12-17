---
name: Temporary PostgreSQL tests
description: Run isolated PostgreSQL migration checks in this Replit workspace without connecting to the shared server.
---

Start disposable PostgreSQL clusters with their Unix socket directory inside the temporary cluster directory, and export `PGHOST` and `PGPORT` before running every client command.

**Why:** The default socket directory may not exist, and a client without explicit connection settings can silently target the shared PostgreSQL service.

**How to apply:** Use a temporary data directory, start `pg_ctl` with `-k "$TEST_DIR"` and a dedicated port, export `PGHOST=127.0.0.1` and `PGPORT`, then stop and remove the temporary cluster.
