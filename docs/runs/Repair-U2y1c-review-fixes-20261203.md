Runner: Codex CLI gpt-6.2-sol / high, started by the orchestrator | Repair-U2y step 1c: fixes from the focused Claude review of the 03_12 lists

Builder in F:\CODEX\EQ_MAINTENANCE. Data work only (Python -I). Keep records short.

Authority: docs/DECISIONS.md D-487..D-495, both amendment paragraphs at the end ("Repair-U2y step 1 review" and "Repair-U2y focused review"). Review findings: the reviewer's scripts and notes in tmp/u2y-review/ (overdue.py, brands.py etc.). Builders tmp/u2y/make_qc_03.py, make_rtg_03.py, check_03.py. Regenerate (overwrite) only the two outputs/*03_12_2026* files.

1. F1: in make_qc_03.py (~507-510) apply one rule to all 296 never-replaced QC parts with a measured lifetime (240 with a source commissioning date, 56 default Originals: gear oil & oil filter x3 and Boom Wire Rope on each QC): due = commissioning + life, floored to 2027-02-01 if earlier (QC13-14 from 2019-02-01). Remark/Changes "Due floor (user 3 Dec 2026)".
2. Brand inference (D-489 as amended): the 145 QC and 251 RTG past replacements without a brand take the original maker of the same component on other cranes of the same type; History remark "Brand inferred from original maker on other cranes (<n> of <m>)"; confidence high (single brand) / medium (majority) in Changes; RTG Radiator and Starter Motor take their own crane's engine maker (from that crane's engine row). The 3 unbranded QC wheel brakes take GANGAN. Never overwrite a recorded brand.
3. F2: keep the 02_12 remark text for TODAY()-dependent History remark values (e.g. "Life (months): 8 => 9", "Source service months") so a rebuild is date-independent, or list them in Changes; prefer keeping 02_12 text.
4. F3: write the 1c check output to tmp/u2y/check_03c.txt; keep copies of the step 1b files' SHA-256 in STEP1c.md.
Checks: all earlier checks (old sources reproduce 02_12; shapes/paths/headers; importer rules; one Original; no Replacement on commissioning dates; no commissioning-derived due before the floor incl. the 296); counts: floored (by group), brands inferred (QC/RTG, high/medium, engine-maker cases); due impact at 2026-12-03 for 02_12, 1b and 1c.
Records: docs/evidence/Repair-U2y/STEP1c.md (counts, SHA-256). Do not touch the app (src/, tests/: Repair-U2z is editing them), assets/, documents/, the 02_12 outputs. Do not commit. Usage limit: tmp/repair-u2y1c-handover.md and stop.
Final message: counts and due-impact table.
