# Repair-U2q focused review (Claude eq-review-opus-high, 30 Nov 2026)

Verdict: NEEDS FIXES, then fixed inline by the orchestrator (D-443), final PASS.

- **High, U2-C35 root cause not proven:** the generic "The request failed." appears only for a non-ApiError. Every HTTP response becomes an ApiError, so the builder's blank-description 422 would have shown a specific message. The user had a description filled in. Most likely cause: `crypto.randomUUID()` (used for every POST idempotency key) throws a TypeError outside a secure context, for example the Portal LAN preview on plain `http://<LAN IP>:5174`. Other possible causes: an invalid 2xx JSON body, or an error thrown in onSuccess. **Fix:** `newIdempotencyKey()` falls back to `crypto.getRandomValues` (v4 UUID), and every `crypto.randomUUID()` call in jobs uses it. `ProblemText` shows "Details: <name>: <message>" for non-API errors, so any remaining cause becomes visible. Test: `src/eq-web/src/api/idempotencyKey.test.tsx`.
- **Low, popup scrollbar mousedown could close the list:** `.searchable-select-popup` now prevents mousedown.
- **Low, control swap while the list loads:** a select that has become searchable stays searchable.
- **Low, thin SearchableSelect tests:** left open (behaviour covered indirectly by the 248 web tests).
- U2-C34 and U2-C36 otherwise checked with no defect.

Checks after the fixes: vitest 248/248 (22 files), typecheck, lint. Not reproduced: the user's own preview (read-only for agents), so the LAN-address cause is likely but not confirmed.
