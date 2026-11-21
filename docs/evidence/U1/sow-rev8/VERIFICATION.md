# SOW V2 revision 8 / prompt pack 2.4 verification

21 November 2026 | D-242 | documentation only

- Edits prepared on copies in ignored `tmp/rev8/` (project deny rule on `documents/`); each replacement asserted one exact match. Installed into `documents/` on the user's instruction ("you copy").
- `documents/SOW_V2.md`/`.docx` and `documents/prompt-pack/MANAGEMENT_SCOPE_REVISION_20261028.md` are byte-identical to their `docs/` copies.
- `PACK_MANIFEST.json`: every file, external-source and current-scope hash matches.
- `tools/extract-phase.ps1`: 26/26 prompts (P00-P13, P01B, P02B, P07B, P08B, R01-R05, R02B, Repair, Resume) extract; 25 carry the revision-8 Bootstrap text (Resume has no Bootstrap).
- Word copy exported to PDF with a hidden Word instance: 18 pages (17 before). Pages 1, 4, 5, 7, 8 and 10 inspected; no clipping, overlap, lost bold text or table damage.
- Document checks: 32/32 PASS (listed in `documents/prompt-pack/PACK_VALIDATION.md`).
- No runtime, tool, model or reference-data change. U1 remains NOT APPROVED.

D-243 amendment (21 November 2026, commit 1253e45): SOW 4.1/9.7, README, S07, AM08, changelog, validation, manifest and 2.4 ZIP amended. Word copy re-exported through Word before commit: 18 pages; the changed page 4 inspected, no layout damage. Copies identical, manifest hashes match. Focused R02B repeat PASS.
