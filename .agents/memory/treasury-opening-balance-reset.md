---
name: Treasury opening balance reset
description: How to reset treasury opening balances without erasing financial history.
---

Rebase treasury openings only after the owner supplies verified amounts and an effective date. Preserve every treasury transaction, invoice, and inventory record. Set the new opening date after the latest existing transaction, then calculate current balances from the new opening amount plus transactions effective on or after that date. Record the reset and new values in the owner audit log.

**Why:** The user asked to correct opening balances while keeping all historical treasury movements, and the account totals must not count pre-reset movements twice.

**How to apply:** Show existing amounts and dates first, require an owner confirmation for changes after transactions exist, and reject a rebase date that overlaps past movements.
