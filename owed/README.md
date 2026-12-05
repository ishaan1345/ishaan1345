# Owed

We get trade shops paid on the warranty claims manufacturers and home warranty companies short-pay, deny, hold, or never pay. 25% of what comes back. Nothing if nothing does.

Why this wins: trade shops now have payers the way doctors have insurers, and nobody built the billing office for them. Every shop doing warranty work has a pile of unpaid claims, the pile grows every week, and each payer's rules are learnable. Every claim we work teaches us that payer's denial patterns, which makes the next one faster. Later: file every claim right the first time (per-claim fee), then advance cash against approved claims.

- `app/` the claim board: import claims (CSV), the engine sorts each one (paperwork error, missing auth, late, proof, short pay, stuck on hold, approved-unpaid, never submitted, dead), puts a dollar amount and deadline on it, writes the letter, and tracks recovered money and the 25% share. `node test/engine.test.js` runs the tests.
- `site/` the page a shop owner sees.
- `outreach.md` who to call and what to say.

Payer rules carry their source. Where a window isn't confirmed, the app assumes 30 days and says so until the shop enters the number from its own agreement.
