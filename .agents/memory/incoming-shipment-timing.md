---
name: Incoming shipment timing
description: User requirements for supplier invoices and payments before goods arrive.
---

Supplier payments may be recorded before or after a shipment arrives. Registering a supplier invoice does not mean the goods have arrived.

**Why:** The user explicitly requested payment flexibility before and after arrival, while distinguishing an incoming invoice from received inventory.

**How to apply:** Keep payments and attachments connected to the same shipment invoice. Do not increase stock or inventory cost until someone confirms physical arrival; record the actual arrival date and make that stock update idempotent.
