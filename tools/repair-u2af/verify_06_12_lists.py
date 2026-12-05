"""Repair-U2af: independent check of the 06_12 lists against the 03_12 lists. Run: python -I tools/repair-u2af/verify_06_12_lists.py"""
import datetime as dt
import sys
from pathlib import Path
import openpyxl

ROOT = Path(__file__).resolve().parents[2]
REMARK = "Need to update previous records"
DERIVED = "Placeholder due date (random, Apr-Jun 2027)"
LO, HI = dt.datetime(2027, 4, 1), dt.datetime(2027, 6, 30)
CASES = [
    ("QC", "All QCs", 14, 341, "outputs/QC Selected Part List - All QCs 03_12_2026 - final with history.xlsx",
     "outputs/QC Selected Part List - All QCs 06_12_2026 - placeholder due dates.xlsx", 9, 10, 11, 14, "E"),
    ("RTG", "All RTGs", 46, 164, "outputs/RTG Selected Part List - All RTGs 03_12_2026 - final.xlsx",
     "outputs/RTG Selected Part List - All RTGs 06_12_2026 - placeholder due dates.xlsx", 10, 11, 12, None, "F"),
]
failures = []


def check(cond, msg):
    if not cond:
        failures.append(msg)


for kind, allname, n, parts, old, new, rc, dc, lc, derc, soon_col in CASES:
    a = openpyxl.load_workbook(ROOT / old)
    b = openpyxl.load_workbook(ROOT / new)
    check(b.sheetnames == [x for x in a.sheetnames[:a.sheetnames.index(f"Changes 03_12")]] + ["Changes 06_12"] + a.sheetnames[a.sheetnames.index("Changes 03_12"):], f"{kind}: sheet list")
    touched = untouched = 0
    for name in a.sheetnames:
        sa, sb = a[name], b[name]
        check(sa.max_row == sb.max_row or name == "Summary", f"{kind}/{name}: row count")
        check({k: v.width for k, v in sa.column_dimensions.items()} == {k: v.width for k, v in sb.column_dimensions.items()}, f"{kind}/{name}: widths")
        check(sa.freeze_panes == sb.freeze_panes and sa.auto_filter.ref == sb.auto_filter.ref, f"{kind}/{name}: freeze/filter")
        if name == "Summary":
            continue
        is_list = name == allname or (name.startswith(kind) and name[len(kind):].isdigit())
        for ra, rb in zip(sa.iter_rows(min_row=1), sb.iter_rows(min_row=1)):
            if not is_list or ra[0].row < 5:
                check([c.value for c in ra] == [c.value for c in rb], f"{kind}/{name}: row {ra[0].row} differs")
                continue
            va, vb = [c.value for c in ra], [c.value for c in rb]
            if va[dc] is not None:               # already had a due date: untouched in every column
                untouched += 1
                check(va == vb, f"{kind}/{name}: row {ra[0].row} had a due date but changed")
                check([c.number_format for c in ra] == [c.number_format for c in rb] and [c.fill.fgColor.rgb for c in ra] == [c.fill.fgColor.rgb for c in rb], f"{kind}/{name}: row {ra[0].row} format")
                continue
            touched += 1
            check(isinstance(vb[dc], dt.datetime) and LO <= vb[dc] <= HI, f"{kind}/{name}: row {ra[0].row} due date {vb[dc]}")
            check(rb[dc].number_format == "dd/mm/yyyy", f"{kind}/{name}: row {ra[0].row} date format")
            exp_rem = REMARK if va[rc] in (None, "") else f"{va[rc]}; {REMARK}"
            check(vb[rc] == exp_rem, f"{kind}/{name}: row {ra[0].row} remark")
            if derc is not None:
                exp_d = DERIVED if va[derc] in (None, "") else f"{va[derc]}; {DERIVED}"
                check(vb[derc] == exp_d, f"{kind}/{name}: row {ra[0].row} how derived")
            for i in range(len(va)):
                if i not in (dc, lc, rc, derc):
                    check(va[i] == vb[i], f"{kind}/{name}: row {ra[0].row} col {i} changed")
            if va[lc] is not None:
                check(vb[lc] == va[lc], f"{kind}/{name}: row {ra[0].row} kept lifetime")
    # every list row has a due date; per-crane sheets equal the All sheet
    rows = [[c.value for c in r] for r in b[allname].iter_rows(min_row=5) if r[0].value]
    check(len(rows) == n * parts, f"{kind}: row count {len(rows)}")
    check(all(isinstance(r[dc], dt.datetime) for r in rows), f"{kind}: a row without due date")
    by_crane = {}
    for r in rows:
        by_crane.setdefault(r[0], {})[tuple(r[:5])] = r
    for code, d in by_crane.items():
        sheet = {tuple(c.value for c in r[:5]): [x.value for x in r] for r in b[code].iter_rows(min_row=5) if r[0].value}
        check(sheet == d, f"{kind}: {code} sheet differs from All")
    # Summary: due in 6 months recomputed from the data
    ref_end = dt.datetime(2027, 6, 3)
    for r in range(5, 5 + n):
        code = b["Summary"][f"A{r}"].value
        soon = sum(1 for x in by_crane[code].values() if dt.datetime(2026, 12, 3) <= x[dc] <= ref_end)
        check(b["Summary"][f"{soon_col}{r}"].value == soon, f"{kind}: Summary {code} due in 6 months {b['Summary'][f'{soon_col}{r}'].value} != {soon}")
    print(f"{kind}: {touched} filled rows (All + per-crane sheets), {untouched} untouched rows, {len(rows)} list rows, all dated")
print("FAIL" if failures else "PASS", len(failures))
for f in failures[:30]:
    print(" ", f)
sys.exit(1 if failures else 0)
