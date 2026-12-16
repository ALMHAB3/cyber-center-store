---
name: Order status workflow
description: Owner-approved order transitions, WhatsApp drafts, final states, and inventory returns.
---

Only allow these transitions: pending → confirmed or rejected; confirmed → prepared; prepared → out for delivery; out for delivery → delivered or not delivered. Rejected, cancelled, delivered, and not-delivered orders are final. Rejection and failed delivery restore the ordered stock and reverse the associated sold and coupon counts. Generate a formatted Arabic WhatsApp message draft for each status change; never send it automatically. The confirmation draft must match the selected payment method; include the OnePay account or LyPay IBAN, and say the customer may transfer at any convenient time before receiving the order or when the courier contacts them.

**Why:** The user requested a two-choice confirmation step, a preparation and delivery progression, terminal delivery outcomes, stock restoration when an order is rejected or not delivered, payment-specific confirmation messages, and clarified that transfers may happen any time before receipt or when the courier contacts the customer.

**How to apply:** Keep the admin action buttons, server-side transition validation, database guard trigger, stock-return trigger, customer status labels, and WhatsApp drafts in sync. Read payment details from the shared payment-method configuration rather than duplicating account numbers. Retain cancelled as a final state for existing orders, but do not add it to the pending confirmation choices.
