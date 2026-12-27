---
name: Shipment SKU matching
description: Product matching and catalog-update rules for incoming inventory shipments.
---

When a shipment SKU exactly matches an active storefront product, add the received pieces to that product and update its inventory cost. Preserve the product's sale price and other catalog details during receipt.

**Why:** The user confirmed that receiving stock should update quantity and cost only; a supplier purchase should not silently change the selling price.

**How to apply:** Match on the exact SKU. Do not infer a match from name alone, and do not change price, name, category, or activation state unless the user requests it.
