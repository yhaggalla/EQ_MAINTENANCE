"""Repair-U2af: build the 06_12 QC and RTG lists with placeholder due dates.

Run from anywhere:  python -I tools/repair-u2af/make_06_12_lists.py
Reads the 03_12 lists in outputs/ (never edited), writes the 06_12 lists to outputs/ and to assets/reference/.
Fixed random seed, fixed workbook timestamps and fixed zip timestamps: every run produces byte-identical files.

Rules (user decisions of 6 Dec 2026, D-566..D-568):
 1. every list row with an empty "Next Due Replacement" gets a random date from 2027-04-01 to 2027-06-30 inclusive
    (uniform, independent per row); rows that already have a due date are not touched in any column;
 2. "Average Lifetime (months)" of a filled row = whole calendar months from the row's start date to the random date
    (largest m with start + m months <= date, at least 1, at most 600). Start date = Last Replacement, else the
    fitted date the importer uses (RTG: "Fitted On" column; QC: latest History event of that part on that crane).
    A row with no start date keeps an empty lifetime; the one QC row that already has a lifetime keeps it;
 3. "Remark" gets "Need to update previous records" (appended with "; " to an existing remark); on QC the
    "How derived" column also gets "Placeholder due date (random, Apr-Jun 2027)" (appended with "; ").
The same values are written to the matching per-crane sheet, the Summary counts are adjusted and a "Changes 06_12"
sheet lists every changed cell.
"""
import calendar
import datetime as dt
import hashlib
import io
import random
import re
import shutil
import sys
import zipfile
from pathlib import Path

import openpyxl
from copy import copy

ROOT = Path(__file__).resolve().parents[2]
SEED = 20261206
RANGE_START = dt.date(2027, 4, 1)
RANGE_DAYS = (dt.date(2027, 6, 30) - RANGE_START).days  # 90, inclusive of both ends -> randint(0, 90)
REMARK = "Need to update previous records"
DERIVED = "Placeholder due date (random, Apr-Jun 2027)"
STATUS_DATE = dt.date(2026, 12, 3)        # the lists' status date (Overdue is before it)
SIX_MONTHS = dt.date(2027, 6, 3)          # the lists' "next 6 months" window ends here
ZIP_TIME = (2026, 12, 6, 12, 0, 0)
FIXED_STAMP = dt.datetime(2026, 12, 6, 12, 0, 0)

LISTS = [
    dict(kind="QC", all="All QCs", count=14, parts=341,
         src="outputs/QC Selected Part List - All QCs 03_12_2026 - final with history.xlsx",
         dst="outputs/QC Selected Part List - All QCs 06_12_2026 - placeholder due dates.xlsx",
         ref="assets/reference/qc-selected-part-list-history-20261206.xlsx",
         remark=9, due=10, life=11, derived=14, fitted=None,
         summary=dict(overdue="D", soon="E", total_row=19, first=5, note_row=34, key_col="A")),
    dict(kind="RTG", all="All RTGs", count=46, parts=164,
         src="outputs/RTG Selected Part List - All RTGs 03_12_2026 - final.xlsx",
         dst="outputs/RTG Selected Part List - All RTGs 06_12_2026 - placeholder due dates.xlsx",
         ref="assets/reference/rtg-selected-part-list-final-20261206.xlsx",
         remark=10, due=11, life=12, derived=None, fitted=15,
         summary=dict(overdue="E", soon="F", total_row=51, first=5, note_row=58, key_col="A")),
]
DATE_FMT = "dd/mm/yyyy"
COLS = "ABCDEFGHIJKLMNOPQ"


def to_date(v):
    return v.date() if isinstance(v, dt.datetime) else v


def add_months(d, m):
    y, mo = divmod(d.month - 1 + m, 12)
    y += d.year
    mo += 1
    return dt.date(y, mo, min(d.day, calendar.monthrange(y, mo)[1]))


def whole_months(start, end):
    m = (end.year - start.year) * 12 + end.month - start.month
    while m > 0 and add_months(start, m) > end:
        m -= 1
    while add_months(start, m + 1) <= end:
        m += 1
    return m


def append(existing, text):
    return text if existing in (None, "") else f"{existing}; {text}"


def process(spec):
    kind = spec["kind"]
    rng = random.Random(SEED + (0 if kind == "QC" else 1))
    wb = openpyxl.load_workbook(ROOT / spec["src"])
    ws = wb[spec["all"]]
    hdr = [c.value for c in ws[4]]
    pc, rc, dc, lc = spec["remark"], spec["remark"], spec["due"], spec["life"]
    assert hdr[dc] == "Next Due Replacement" and hdr[lc] == "Average Lifetime (months)" and hdr[rc] == "Remark", hdr
    if spec["derived"] is not None:
        assert hdr[spec["derived"]] == "How derived"
    if spec["fitted"] is not None:
        assert hdr[spec["fitted"]] == "Fitted On"

    # latest History event per (crane, path): the QC fitted date (D-505)
    latest = {}
    for row in wb["History"].iter_rows(min_row=5, values_only=True):
        if row[0]:
            key = (row[0],) + tuple(row[1:5])
            d = to_date(row[6])
            if key not in latest or d > latest[key]:
                latest[key] = d

    # per-crane sheets: path -> row number
    crane_rows = {}
    for n in range(1, spec["count"] + 1):
        code = f"{kind}{n:02d}"
        cs = wb[code]
        assert [c.value for c in cs[4]] == hdr
        idx = {}
        for r in range(5, cs.max_row + 1):
            key = tuple(cs.cell(r, c).value for c in range(1, 6))
            if key[0] is None:
                continue
            assert key[0] == code and key not in idx
            idx[key] = r
        assert len(idx) == spec["parts"], (code, len(idx))
        crane_rows[code] = idx

    changes = []          # (sheet, row, crane, mech, major, sub, component, column, old, new)
    filled = 0
    no_start = []
    kept_life = []
    start_source = {"Last Replacement": 0, "Fitted On": 0, "History": 0}
    filled_by_crane = {}
    soon_by_crane = {}
    lifetimes = []

    def put(sheet, row, cell, col, old, new, key):
        cell.value = new
        changes.append((sheet.title, row, key[0], key[1], key[2], key[3], key[4], hdr[col], old, new))

    for r in range(5, ws.max_row + 1):
        key = tuple(ws.cell(r, c).value for c in range(1, 6))
        if key[0] is None:
            continue
        if ws.cell(r, dc + 1).value is not None:
            continue                                 # already has a due date: not touched in any column
        date = RANGE_START + dt.timedelta(days=rng.randint(0, RANGE_DAYS))
        # start date
        last = to_date(ws.cell(r, 8).value)
        if last is not None:
            start, src = last, "Last Replacement"
        elif spec["fitted"] is not None and ws.cell(r, spec["fitted"] + 1).value is not None:
            start, src = to_date(ws.cell(r, spec["fitted"] + 1).value), "Fitted On"
        elif spec["fitted"] is None and key in latest:
            start, src = latest[key], "History"
        else:
            start, src = None, None
        old_life = ws.cell(r, lc + 1).value
        if old_life is not None:
            new_life = old_life                         # keep (the one QC row with a lifetime and no due date)
            kept_life.append((key, old_life, start, date))
        elif start is None:
            new_life = None
            no_start.append((key, date))
        else:
            new_life = min(600, max(1, whole_months(start, date)))
            lifetimes.append(new_life)
        if src:
            start_source[src] += 1
        new_remark = append(ws.cell(r, rc + 1).value, REMARK)
        new_derived = append(ws.cell(r, spec["derived"] + 1).value, DERIVED) if spec["derived"] is not None else None
        code = key[0]
        cr = crane_rows[code][key]
        cs = wb[code]
        old_vals = {c: ws.cell(r, c + 1).value for c in (dc, lc, rc)}
        if spec["derived"] is not None:
            old_vals[spec["derived"]] = ws.cell(r, spec["derived"] + 1).value
        # identical row on the per-crane sheet (a cheap consistency guard before writing)
        for c in (dc, lc, rc) + ((spec["derived"],) if spec["derived"] is not None else ()):
            assert cs.cell(cr, c + 1).value == old_vals[c], (code, key, hdr[c])
        for sheet, row in ((ws, r), (cs, cr)):
            dcell = sheet.cell(row, dc + 1)
            dcell.number_format = DATE_FMT
            put(sheet, row, dcell, dc, None, dt.datetime(date.year, date.month, date.day), key)
            if old_life is None and new_life is not None:
                put(sheet, row, sheet.cell(row, lc + 1), lc, None, new_life, key)
            put(sheet, row, sheet.cell(row, rc + 1), rc, old_vals[rc], new_remark, key)
            if spec["derived"] is not None:
                put(sheet, row, sheet.cell(row, spec["derived"] + 1), spec["derived"], old_vals[spec["derived"]], new_derived, key)
        filled += 1
        filled_by_crane[code] = filled_by_crane.get(code, 0) + 1
        if date <= SIX_MONTHS:
            soon_by_crane[code] = soon_by_crane.get(code, 0) + 1

    # ---- Summary: due-in-6-months counts of filled rows (all new dates are after the status date, so Overdue is unchanged)
    sm = wb["Summary"]
    s = spec["summary"]
    first, total_row = s["first"], s["total_row"]
    add_total = 0
    for r in range(first, total_row):
        code = sm[f"{s['key_col']}{r}"].value
        add = soon_by_crane.get(code, 0)
        cell = sm[f"{s['soon']}{r}"]
        new = cell.value + add
        changes.append(("Summary", r, code, None, None, None, None, sm[f"{s['soon']}4"].value, cell.value, new))
        cell.value = new
        add_total += add
    tcell = sm[f"{s['soon']}{total_row}"]
    changes.append(("Summary", total_row, "Total", None, None, None, None, sm[f"{s['soon']}4"].value, tcell.value, tcell.value + add_total))
    tcell.value += add_total
    note = sm.cell(s["note_row"], 1)
    like = sm.cell(s["note_row"] - 1, 1)
    note.value = (f"Placeholder due dates (6 Dec 2026, user decision): every row that had no Next Due Replacement now has a random "
                  f"date from 1 Apr 2027 to 30 Jun 2027 and the remark \"{REMARK}\"; its Average Lifetime is the months from "
                  f"its start date to that date. Due in next 6 months counts the placeholder dates up to 3 Jun 2027. See Changes 06_12.")
    note._style = copy(like._style)
    changes.append(("Summary", s["note_row"], None, None, None, None, None, "A", None, note.value))

    # ---- Changes 06_12 sheet, styled like Changes 03_12
    old_changes = wb[[n for n in wb.sheetnames if n.startswith("Changes 03_12")][0]]
    cw = wb.create_sheet("Changes 06_12", index=wb.sheetnames.index(old_changes.title))
    cw["A1"] = "Changes from the 03_12 list (placeholder due dates)"
    cw["A2"] = ("Source: " + Path(spec["src"]).name + ". Repair-U2af, user decision 6 Dec 2026: random placeholder due dates "
                "1 Apr 2027 - 30 Jun 2027, not engineering data. Script tools/repair-u2af/make_06_12_lists.py, seed " + str(SEED) + ".")
    heads = [kind if kind == "QC" else "RTG", "Mechanism", "Major Assembly", "Sub Assembly", "Major Component"]
    heads = ["Sheet", "Row", kind, "Mechanism", "Major Assembly", "Sub Assembly", "Major Component", "Column", "Old (03_12)", "New (06_12)"]
    for i, h in enumerate(heads, 1):
        c = cw.cell(4, i, h)
        c._style = copy(old_changes.cell(4, 1)._style)
    for n, ch in enumerate(changes, 5):
        for i, v in enumerate(ch, 1):
            c = cw.cell(n, i, v)
            if isinstance(v, dt.datetime):
                c.number_format = DATE_FMT
    cw["A1"]._style = copy(old_changes["A1"]._style)
    cw["A2"]._style = copy(old_changes["A2"]._style)
    for col, wdt in zip("ABCDEFGHIJ", (14, 7, 9, 18, 28, 21, 34, 26, 40, 60)):
        cw.column_dimensions[col].width = wdt
    cw.freeze_panes = "F5"
    cw.auto_filter.ref = f"A4:J{4 + len(changes)}"

    wb.properties.created = FIXED_STAMP
    wb.properties.modified = FIXED_STAMP
    buf = io.BytesIO()
    wb.save(buf)
    # rewrite the zip with fixed entry timestamps so the bytes are reproducible
    out = io.BytesIO()
    with zipfile.ZipFile(buf) as zin, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            zi = zipfile.ZipInfo(info.filename, ZIP_TIME)
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.external_attr = info.external_attr
            body = zin.read(info.filename)
            if info.filename == "docProps/core.xml":   # openpyxl stamps the save time into modified
                stamp = FIXED_STAMP.strftime("%Y-%m-%dT%H:%M:%SZ").encode()
                body = re.sub(rb"(<dcterms:(?:created|modified)[^>]*>)[^<]*", rb"\g<1>" + stamp, body)
            zout.writestr(zi, body)
    data = out.getvalue()
    (ROOT / spec["dst"]).write_bytes(data)
    (ROOT / spec["ref"]).write_bytes(data)
    return dict(kind=kind, filled=filled, changes=len(changes), no_start=no_start, kept_life=kept_life, start_source=start_source,
                lifetimes=lifetimes, filled_by_crane=filled_by_crane, sha=hashlib.sha256(data).hexdigest(), size=len(data),
                soon_added=add_total)


def main():
    for spec in LISTS:
        res = process(spec)
        lt = res["lifetimes"]
        print(f"{res['kind']}: filled {res['filled']} rows; changed cells {res['changes']}; start source {res['start_source']}; "
              f"lifetimes computed {len(lt)} (min {min(lt)}, max {max(lt)}, mean {sum(lt)/len(lt):.1f}); "
              f"kept lifetime {[(k[0], k[4], o, str(s), str(d)) for k, o, s, d in res['kept_life']]}; "
              f"no start date {[(k[0], k[1], k[2], k[3], k[4], str(d)) for k, d in res['no_start']]}; "
              f"added to due-in-6-months {res['soon_added']}; sha256 {res['sha']} ({res['size']} bytes)")


if __name__ == "__main__":
    sys.exit(main())
