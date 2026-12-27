---
name: Warranty PDF rendering
description: The Arabic warranty invoice PDF rendering approach and its text-selectability tradeoff.
---

Generate warranty invoice downloads from the rendered RTL HTML with `html2pdf.js` so Arabic shaping and the on-screen A4 layout remain consistent. The PDF is image-based, so its text is not selectable or searchable.

**Why:** Browser canvas rendering preserves Arabic shaping without embedding and maintaining a custom Arabic font in a PDF text engine.

**How to apply:** Keep the rendered invoice as the visual source of truth. Use an embedded-font PDF approach only if selectable or searchable text becomes a requirement.
