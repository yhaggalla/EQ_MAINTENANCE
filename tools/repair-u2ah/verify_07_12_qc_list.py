"""Repair-U2ah: independent check of the 07_12 QC list against the 06_12 list. Run: python -I tools/repair-u2ah/verify_07_12_qc_list.py"""
import datetime as dt
import hashlib
import sys
from pathlib import Path
import openpyxl

ROOT = Path(__file__).resolve().parents[2]
OLD = "assets/reference/qc-selected-part-list-history-20261206.xlsx"
NEW = "outputs/QC Selected Part List - All QCs 07_12_2026 - long rail 180.xlsx"
REF = "assets/reference/qc-selected-part-list-history-20261207.xlsx"
REMARK_NEW = "Life 180 months (user 7 Dec 2026)"
FLOOR = "Due floor (user 3 Dec 2026)"
DERIVED_NEW = "Lifetime = user value 180 m (7 Dec 2026)"
RC, DC, LC, DERC = 9, 10, 11, 14
COMPONENTS = ("Long rail - left side", "Long rail - right side")
failures = []


def check(cond, msg):
    if not cond:
        failures.append(msg)


def months_after(d, m):
    y, mo = divmod(d.month - 1 + m, 12)
    return dt.datetime(d.year + y, mo + 1, d.day)


check((ROOT / NEW).read_bytes() == (ROOT / REF).read_bytes(), "output and embedded reference differ")
a = openpyxl.load_workbook(ROOT / OLD)
b = openpyxl.load_workbook(ROOT / NEW)
i = a.sheetnames.index("Changes 06_12")
check(b.sheetnames == a.sheetnames[:i] + ["Changes 07_12"] + a.sheetnames[i:], f"sheet list {b.sheetnames}")
history = {}
for r in a["History"].iter_rows(min_row=5, values_only=True):
    if r[0]:
        history.setdefault(tuple(r[:5]), []).append(r[6])
changed_rows = 0
for name in a.sheetnames:
    sa, sb = a[name], b[name]
    check({k: v.width for k, v in sa.column_dimensions.items()} == {k: v.width for k, v in sb.column_dimensions.items()}, f"{name}: widths")
    check(sa.freeze_panes == sb.freeze_panes and sa.auto_filter.ref == sb.auto_filter.ref, f"{name}: freeze/filter")
    check(sa.max_row == sb.max_row or name == "Summary", f"{name}: row count")
    is_list = name == "All QCs" or (name.startswith("QC") and name[2:].isdigit())
    for ra, rb in zip(sa.iter_rows(min_row=1), sb.iter_rows(min_row=1)):
        va, vb = [c.value for c in ra], [c.value for c in rb]
        fa = [(c.number_format, c.fill.fgColor.rgb, c.font.b, c.font.color.rgb if c.font.color else None) for c in ra]
        fb = [(c.number_format, c.fill.fgColor.rgb, c.font.b, c.font.color.rgb if c.font.color else None) for c in rb]
        row = ra[0].row
        target = is_list and row >= 5 and va[0] and va[3] == "Long rail" and va[4] in COMPONENTS
        if not target:
            if name == "Summary":
                continue                       # checked below
            check(va == vb, f"{name}: row {row} differs")
            check(fa == fb, f"{name}: row {row} format differs")
            continue
        changed_rows += 1
        for k in range(len(va)):
            if k not in (RC, DC, LC, DERC):
                check(va[k] == vb[k], f"{name}: row {row} col {k} changed")
        events = history[tuple(va[:5])]
        start = va[7] or max(events)
        check(vb[LC] == 180, f"{name}: row {row} life {vb[LC]}")
        check(vb[DC] == months_after(start, 180), f"{name}: row {row} due {vb[DC]} != {months_after(start, 180)}")
        check(vb[DC].date() > dt.date(2027, 2, 1), f"{name}: row {row} due not after the floor")
        exp_rem = "; ".join([p.strip() for p in (va[RC] or "").split(";") if p.strip() and p.strip() != FLOOR] + [REMARK_NEW])
        check(vb[RC] == exp_rem and FLOOR not in vb[RC], f"{name}: row {row} remark {vb[RC]!r}")
        check(vb[DERC] == (f"{va[DERC]}; {DERIVED_NEW}" if va[DERC] else DERIVED_NEW), f"{name}: row {row} how derived {vb[DERC]!r}")
        check(rb[DC].number_format == "dd/mm/yyyy", f"{name}: row {row} date format")
        check(fa[:DC] + fa[DC + 1:] == fb[:DC] + fb[DC + 1:], f"{name}: row {row} format differs")
check(changed_rows == 56, f"changed rows {changed_rows} (expect 28 on All QCs + 28 on per-QC sheets = 56)")
# All and per-crane sheets agree
rows = {tuple(c.value for c in r[:5]): [c.value for c in r] for r in b["All QCs"].iter_rows(min_row=5) if r[0].value}
check(len(rows) == 14 * 341, "row count")
for n in range(1, 15):
    code = f"QC{n:02d}"
    sheet = {tuple(c.value for c in r[:5]): [c.value for c in r] for r in b[code].iter_rows(min_row=5) if r[0].value}
    check(sheet == {k: v for k, v in rows.items() if k[0] == code}, f"{code} sheet differs from All QCs")
# Summary: only "Due in next 6 months" (col E) changed; recompute it from the data
sa, sb = a["Summary"], b["Summary"]
for r in range(1, 34):
    for c in range(1, 11):
        va, vb = sa.cell(r, c).value, sb.cell(r, c).value
        if c == 5 and 5 <= r <= 19:
            continue
        check(va == vb, f"Summary {sa.cell(r, c).coordinate} changed")
lo, hi = dt.datetime(2026, 12, 3), dt.datetime(2027, 6, 3)
tot = 0
for r in range(5, 19):
    code = sb[f"A{r}"].value
    soon = sum(1 for k, v in rows.items() if k[0] == code and v[DC] is not None and lo <= v[DC] <= hi)
    check(sb[f"E{r}"].value == soon, f"Summary {code} due in 6 months {sb[f'E{r}'].value} != {soon}")
    check(sb[f"E{r}"].value == sa[f"E{r}"].value - (2 if code <= "QC12" else 0), f"Summary {code} delta")
    tot += soon
check(sb["E19"].value == tot == sa["E19"].value - 24, f"Summary total {sb['E19'].value} / {tot}")
check(sb["A35"].value and "Long rail life" in sb["A35"].value, "summary note")
# Changes 07_12 names every changed cell
cw = b["Changes 07_12"]
log = [tuple(c.value for c in r) for r in cw.iter_rows(min_row=5) if r[0].value]
check(len(log) == 56 * 4 + 12 + 1 + 1, f"Changes 07_12 lines {len(log)}")
check(sum(1 for x in log if x[0] != "Summary") == 224 and all(x[8] != x[9] for x in log), "Changes 07_12 content")
print(f"{changed_rows} Long rail rows changed (All QCs + per-QC sheets), {len(log)} change lines, sha256 {hashlib.sha256((ROOT / NEW).read_bytes()).hexdigest()}")
print("FAIL" if failures else "PASS", len(failures))
for f in failures[:30]:
    print(" ", f)
sys.exit(1 if failures else 0)
