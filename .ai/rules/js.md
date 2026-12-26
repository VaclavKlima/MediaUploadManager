---
paths:
  - 'resources/js/**'
---

# Js

## Use Shows in public copy
Use “Shows” for every user-facing label, heading, breadcrumb, action, empty state, and accessibility name. Keep Series in internal models, routes, module paths, types, root kinds, and backend identifiers.

## Defer admission in the mixed upload queue
Waiting titles are page-local review drafts, not reservations. Only the active title may fingerprint, reserve and start; even assigned Shows must not auto-admit during queue review. Wait for server validation, not tus completion. Independent movie failures can advance, but a Show stays active until its ordered batch is reconciled, including explicit skips.
