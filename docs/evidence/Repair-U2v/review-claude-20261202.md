# Repair-U2v focused review and re-check (Claude eq-review-opus-high, 2 Dec 2026)

**Review: NEEDS FIXES.**
- **M1:** an automatic re-show did not last; an old untick came back after the flag cleared.
- **L2:** the migration's `Down` had no data guard.
- **L3:** a default re-tick wrote a row and an audit entry.

All were fixed by the builder (D-472 review-fix block). Every untick stores the predicted date, and an untick ends for good on the first record, on a new flag (unless an Admin hid it during that flag) or on a predicted-date change. C# and SQL agree.

**Re-check: PASS.** Web typecheck and lint pass; vitest 261/261. Builder checks on EqU2pV2: .NET 436 (435 passed, 1 live-issuer skip), RepairU2v 20/20, layout 27/27, EF has no pending changes.

Open Low items, accepted and not fixed:
1. Migration `20261202170726` was edited in place. Only the builder's task databases (EqU2pV1/2, now deleted) ran the first version; the user's preview last ran before it existed.
2. Because the rule is evaluated at read time, an untick can apply again if the predicted date returns to the stored value (e.g. an Admin void-latest restoring the earlier replacement) or if the flag ends without a date change (e.g. lowering the due-soon days). **Optional fix:** clear the stored untick on write paths when it ends.
