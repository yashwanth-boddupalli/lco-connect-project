# LCO Connect preview

This branch is for review. Do not promote it to the live domains. It ships a browser-only sample workspace and a separate, unapplied database change. The original production frontend is GitHub commit 131dd820 and the matching historical Edge Function source is on develop1 at 00b23091.

## Run locally

Use a local static server such as `python -m http.server 8080 --bind 127.0.0.1` from the project directory. Open http://127.0.0.1:8080 and use fictional details only. Run `node --test preview.test.cjs` with Node 22 or newer.

The page loads a fixture adapter. Real authentication, uploads, emails, subscription charging and hosted checkout are unavailable. Session storage keeps changes within a tab. Reset demo removes this state. Role switching is a design aid, never an authorization boundary. Registration is a walkthrough. Advanced reports, invitations, account review and broadcast delivery require a connected test backend for full validation. The home chart is illustrative.

## Verification flow

1. In Customer, raise a service request. Switch to Operator in the same tab and assign it to Ravi Kumar.
2. In Technician, start the assignment, add resolution notes and mark it resolved. Switch back to Customer and check the request history and notification.
3. As Operator, record a partial payment against INV-1031. Retry the reference, check the balance and record the remaining amount. As Customer, confirm the bill status.
4. In Platform admin, compare the overview with the demo records. Use Ctrl+K on a dashboard to jump to a section.

## Backend and release boundary

The Vercel configuration blocks network connections from the page. No live secrets belong in this repository. For integration testing use an isolated Supabase instance with a verified schema baseline and synthetic fixtures. For loopback only, load the pinned Supabase client and inject its local publishable key as window.LCOLocalKey before workspace.js. Keep the preview adapter out of any eventual production build. Re-enable forms, file controls, gateway SDK and production network access only for a separately reviewed release.

The phase 16 SQL is a candidate migration. Review existing duplicates and validate phase 15 dependencies before applying it to a disposable database. Duplicate data must stop migration. Never delete financial records to pass a uniqueness check. Validate transactions under concurrent callbacks, stale balances, malformed amounts, cross-operator access, duplicate references, refunds and disabled accounts. The new Cashfree paths require explicit local sandbox opt-in. Razorpay remains off. No webhook or migration has been deployed.

Before release, verify a full database and private-file restore in isolation, test each role using two separate operators, reconcile settlements, confirm operator billing terms and document retention, then review actual email and payment settings. Keep the current domain and deployment until approval. A Vercel rollback cannot roll back database changes.
