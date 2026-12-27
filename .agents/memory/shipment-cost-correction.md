---
name: Shipment cost correction
description: User policy for correcting the cost of a received shipment.
---

Allow at most one financial or inventory correction per received shipment. Preserve its products and quantities. Block the correction after any stock from the shipment has moved out.

**Why:** The user requested a one-time correction for an earlier shipment and explicitly rejected corrections after sales to protect historical profit.

**How to apply:** Keep this limit per shipment, not global. Verify outbound stock movements before recalculating costs, and do not edit quantities in the one-time correction path.
