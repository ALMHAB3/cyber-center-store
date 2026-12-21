---
name: Supplier payment categories
description: Rules for splitting supplier payments between goods and freight/customs.
---

Record goods payments separately from freight and customs. Goods can be paid before the shipment arrives; freight and customs can only be paid after arrival is confirmed.

Keep existing supplier payment rows and paid-before-system totals unclassified until their purpose is verified. Show each component balance and the overall amount still owed; cap a component payment at the overall outstanding amount.

**Why:** Historical records do not identify which invoice component they paid, and the user asked to preserve them rather than infer or delete their purpose.

**How to apply:** Use explicit component types for new payments, preserve unclassified legacy values in the ledger and exports, and do not let categorized payments exceed the full remaining balance.
