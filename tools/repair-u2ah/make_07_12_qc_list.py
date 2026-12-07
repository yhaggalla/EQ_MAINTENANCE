"""Repair-U2ah: build the 07_12 QC list (Long rail life 180 months on every QC).

Run from anywhere:  python -I tools/repair-u2ah/make_07_12_qc_list.py
Reads the embedded 06_12 QC list (assets/reference/qc-selected-part-list-history-20261206.xlsx, never edited), writes the 07_12 list to
outputs/ and to assets/reference/. Fixed workbook timestamps and fixed zip timestamps: every run produces byte-identical files.

User instruction (7 Dec 2026): "can we add 180 months (life) for long rail - left and long rail right, for all QCs.. then adjust next
replacement accordingly.."

Rows changed: Sub Assembly "Long rail", Major Component "Long rail - left side" / "Long rail - right side" on QC01..QC14 (28 rows; not
"Rail clips & bolts", not the Short rails). Per row, on "All QCs" and on the per-QC sheet:
  - Average Lifetime (months) = 180;
  - Next Due Replacement = start date + 180 months. Start date = Last Replacement, else the latest History event of that part on that
    crane (the fitted date the importer uses, D-505), the way the 06_12 script does;
  - Remark: the "Due floor (user 3 Dec 2026)" text goes (the new date is after the floor) and "Life 180 months (user 7 Dec 2026)" is
    appended with "; " to any other remark text;
  - How derived: "Lifetime = user value 180 m (7 Dec 2026)" appended with "; " (the 06_12 list says "Lifetime = manual interval 12 m" the same way).
Summary "Due in next 6 months" is recomputed for the changed rows, a note is added, and a "Changes 07_12" sheet lists every changed cell.
Nothing else changes.
"""
import calendar
import datetime as dt
import hashlib
import io
import re
import sys
import zipfile
from copy import copy
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parents[2]
SRC = "assets/reference/qc-selected-part-list-history-20261206.xlsx"
DST = "outputs/QC Selected Part List - All QCs 07_12_2026 - long rail 180.xlsx"
REF = "assets/reference/qc-selected-part-list-history-20261207.xlsx"
LIFE = 180
SUB = "Long rail"
COMPONENTS = ("Long rail - left side", "Long rail - right side")
REMARK = "Life 180 months (user 7 Dec 2026)"
FLOOR = "Due floor (user 3 Dec 2026)"
DERIVED = "Lifetime = user value 180 m (7 Dec 2026)"
STATUS_DATE = dt.date(2026, 12, 3)        # the list's status date (Overdue is before it)
SIX_MONTHS = dt.date(2027, 6, 3)          # the list's "next 6 months" window ends here
ZIP_TIME = (2026, 12, 7, 12, 0, 0)
FIXED_STAMP = dt.datetime(2026, 12, 7, 12, 0, 0)
DATE_FMT = "dd/mm/yyyy"
COUNT, PARTS = 14, 341
REMARK_COL, DUE_COL, LIFE_COL, DERIVED_COL = 9, 10, 11, 14      # 0-based, header row 4


def to_date(v):
    return v.date() if isinstance(v, dt.datetime) else v


def add_months(d, m):
    y, mo = divmod(d.month - 1 + m, 12)
    y += d.year
    mo += 1
    return dt.date(y, mo, min(d.day, calendar.monthrange(y, mo)[1]))


def new_remark(old):
    parts = [p.strip() for p in (old or "").split(";") if p.strip() and p.strip() != FLOOR]
    return "; ".join(parts + [REMARK])


def append(existing, text):
    return text if existing in (None, "") else f"{existing}; {text}"


def in_window(d):
    return STATUS_DATE <= d <= SIX_MONTHS


def main():
    wb = openpyxl.load_workbook(ROOT / SRC)
    ws = wb["All QCs"]
    hdr = [c.value for c in ws[4]]
    assert hdr[REMARK_COL] == "Remark" and hdr[DUE_COL] == "Next Due Replacement" and hdr[LIFE_COL] == "Average Lifetime (months)" \
        and hdr[DERIVED_COL] == "How derived" and hdr[7] == "Last Replacement", hdr

    latest = {}
    for row in wb["History"].iter_rows(min_row=5, values_only=True):
        if row[0]:
            key = tuple(row[0:5])
            d = to_date(row[6])
            if key not in latest or d > latest[key]:
                latest[key] = d

    crane_rows = {}
    for n in range(1, COUNT + 1):
        code = f"QC{n:02d}"
        cs = wb[code]
        assert [c.value for c in cs[4]] == hdr
        idx = {}
        for r in range(5, cs.max_row + 1):
            key = tuple(cs.cell(r, c).value for c in range(1, 6))
            if key[0] is None:
                continue
            assert key[0] == code and key not in idx
            idx[key] = r
        assert len(idx) == PARTS, (code, len(idx))
        crane_rows[code] = idx

    changes = []          # (sheet, row, crane, mech, major, sub, component, column, old, new)
    rows_done = []        # (crane, component, start, source, old due, new due, old life)
    soon_delta = {}
    start_source = {"Last Replacement": 0, "History": 0}

    def put(sheet, row, col, new, key, number_format=None):
        cell = sheet.cell(row, col + 1)
        old = cell.value
        cell.value = new
        if number_format:
            cell.number_format = number_format
        changes.append((sheet.title, row, key[0], key[1], key[2], key[3], key[4], hdr[col], old, new))

    for r in range(5, ws.max_row + 1):
        key = tuple(ws.cell(r, c).value for c in range(1, 6))
        if key[0] is None or key[3] != SUB or key[4] not in COMPONENTS:
            continue
        code = key[0]
        last = to_date(ws.cell(r, 8).value)
        if last is not None:
            start, src = last, "Last Replacement"
        else:
            start, src = latest[key], "History"
        start_source[src] += 1
        old_due = to_date(ws.cell(r, DUE_COL + 1).value)
        old_life = ws.cell(r, LIFE_COL + 1).value
        due = add_months(start, LIFE)
        dt_due = dt.datetime(due.year, due.month, due.day)
        cs = wb[code]
        cr = crane_rows[code][key]
        for sheet, row in ((ws, r), (cs, cr)):
            assert sheet.cell(row, LIFE_COL + 1).value == old_life and to_date(sheet.cell(row, DUE_COL + 1).value) == old_due
            put(sheet, row, DUE_COL, dt_due, key, DATE_FMT)
            put(sheet, row, LIFE_COL, LIFE, key)
            put(sheet, row, REMARK_COL, new_remark(sheet.cell(row, REMARK_COL + 1).value), key)
            put(sheet, row, DERIVED_COL, append(sheet.cell(row, DERIVED_COL + 1).value, DERIVED), key)
        soon_delta[code] = soon_delta.get(code, 0) + (int(in_window(due)) - int(in_window(old_due)))
        rows_done.append((code, key[4], start, src, old_due, due, old_life))
    assert len(rows_done) == COUNT * len(COMPONENTS), len(rows_done)

    # ---- Summary: "Due in next 6 months" (column E) for the changed rows; Overdue (column D) cannot change (no date is before the status date)
    assert all(not (d < STATUS_DATE) for _, _, _, _, o, d, _ in rows_done) and all(not (o < STATUS_DATE) for _, _, _, _, o, d, _ in rows_done)
    sm = wb["Summary"]
    first, total_row = 5, 5 + COUNT
    assert sm[f"E4"].value == "Due in next 6 months" and sm[f"A{total_row}"].value == "Total"
    total_delta = 0
    for r in range(first, total_row):
        code = sm[f"A{r}"].value
        delta = soon_delta.get(code, 0)
        cell = sm[f"E{r}"]
        if delta:
            changes.append(("Summary", r, code, None, None, None, None, "Due in next 6 months", cell.value, cell.value + delta))
            cell.value += delta
            total_delta += delta
    tcell = sm[f"E{total_row}"]
    changes.append(("Summary", total_row, "Total", None, None, None, None, "Due in next 6 months", tcell.value, tcell.value + total_delta))
    tcell.value += total_delta
    note_row = 35
    assert sm.cell(note_row, 1).value is None and sm.cell(note_row - 1, 1).value.startswith("Placeholder due dates")
    note = sm.cell(note_row, 1)
    note.value = ("Long rail life (7 Dec 2026, user decision): \"Long rail - left side\" and \"Long rail - right side\" on QC01-QC14 have "
                  "Average Lifetime 180 months and Next Due Replacement = start date + 180 months (start date: Last Replacement, "
                  "else the commissioning date in History); this replaces the 1 Feb 2027 due floor for these 28 rows. "
                  "Due in next 6 months is adjusted. See Changes 07_12.")
    note._style = copy(sm.cell(note_row - 1, 1)._style)
    changes.append(("Summary", note_row, None, None, None, None, None, "A", None, note.value))

    # ---- Changes 07_12 sheet, styled like Changes 06_12
    old_changes = wb["Changes 06_12"]
    cw = wb.create_sheet("Changes 07_12", index=wb.sheetnames.index("Changes 06_12"))
    cw["A1"] = "Changes from the 06_12 list (Long rail life 180 months)"
    cw["A2"] = ("Source: QC Selected Part List - All QCs 06_12_2026 - placeholder due dates.xlsx. Repair-U2ah, user decision 7 Dec 2026: "
                "Long rail left / right life 180 months on QC01-QC14, next replacement = start date + 180 months. "
                "Script tools/repair-u2ah/make_07_12_qc_list.py.")
    heads = ["Sheet", "Row", "QC", "Mechanism", "Major Assembly", "Sub Assembly", "Major Component", "Column", "Old (06_12)", "New (07_12)"]
    for i, h in enumerate(heads, 1):
        cw.cell(4, i, h)._style = copy(old_changes.cell(4, 1)._style)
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
    out = io.BytesIO()
    with zipfile.ZipFile(buf) as zin, zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            zi = zipfile.ZipInfo(info.filename, ZIP_TIME)
            zi.compress_type = zipfile.ZIP_DEFLATED
            zi.external_attr = info.external_attr
            body = zin.read(info.filename)
            if info.filename == "docProps/core.xml":
                stamp = FIXED_STAMP.strftime("%Y-%m-%dT%H:%M:%SZ").encode()
                body = re.sub(rb"(<dcterms:(?:created|modified)[^>]*>)[^<]*", rb"\g<1>" + stamp, body)
            zout.writestr(zi, body)
    data = out.getvalue()
    (ROOT / DST).write_bytes(data)
    (ROOT / REF).write_bytes(data)

    print(f"QC: changed {len(rows_done)} rows on All QCs and the per-QC sheets; changed cells {len(changes)}; start source {start_source}; "
          f"summary due-in-6-months change per crane {soon_delta} (total {total_delta}); sha256 {hashlib.sha256(data).hexdigest()} ({len(data)} bytes)")
    for code, comp, start, src, od, nd, ol in rows_done:
        print(f"  {code} {comp}: start {start} ({src}); due {od} -> {nd}; life {ol} -> {LIFE}")


if __name__ == "__main__":
    sys.exit(main())
