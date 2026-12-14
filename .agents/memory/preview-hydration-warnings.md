---
name: Preview hydration warnings
description: How to distinguish injected preview markup from application hydration bugs.
---

An `fdprocessedid` attribute reported as present in server-rendered HTML but absent from the client can be added by a browser-side extension or Replit preview tooling. It may trigger a hydration warning on an otherwise identical control, such as the admin theme button.

**Why:** The warning's diff points only to the injected attribute, and the stack includes the browser-side injected script rather than application state or data.

**How to apply:** Check the warning diff and search the source before changing React code. Verify in a clean browser session before adding hydration suppression; do not hide unrelated hydration problems.
