"""U1-C80: corrected copy of the user's updated QC component list (20 Nov 2026).

Reads (read only, documents/ is protected):
  documents/QC Major Components Update 20_11_2026.xlsx            the user's new 4-level list + 4 location tabs
  documents/QC_Component__Auto_Update_for_Dashboard_FIXED (1).xlsx the old dashboard workbook (its QC01 formulas hold the
                                                                    correct tracking-sheet rows for every tracked item)
Writes:
  outputs/QC Major Components Update 20_11_2026 - corrected.xlsx

The file is edited at XML level so the drawing tabs, styles, yellow fills and the external link survive (openpyxl would drop
the shapes). User answers, 20 Nov 2026: keep the list as given (no added items); oil-change rows move to their unit with an
"Oil change" tag; No. 1 / 01 is at the gate house end; catenary wheels use the trolley pattern (1-2 landside, 1/3 gate house
end); corrected copy in outputs/. U1-C81: the user then adjusted the tabs' numbering in their own file (1 land GH, 2 sea GH,
3 sea SAGT, 4 land SAGT; labelled hoist sheave screenshot); the labels are kept as drawn. U1-C83: catenary sheave and wheel names
follow the Catenery tab (per catenary trolley Wheel 1-4 with its corner, Sheave 1 gate house side / 2 SAGT side).

Run: python -I tools/u1/correct_qc_list_c80.py
"""
import pathlib
import re
import zipfile
from xml.sax.saxutils import escape

import openpyxl

ROOT = pathlib.Path(__file__).resolve().parents[2]
SRC = ROOT / 'documents' / 'QC Major Components Update 20_11_2026.xlsx'
OLD = ROOT / 'documents' / 'QC_Component__Auto_Update_for_Dashboard_FIXED (1).xlsx'
OUT = ROOT / 'outputs' / 'QC Major Components Update 20_11_2026 - corrected.xlsx'

# ------------------------------------------------------------------------------------------------ read the new list
wbv = openpyxl.load_workbook(SRC)
ws = wbv['QC']
rows = {}
for r in range(5, ws.max_row + 1):
    v = [ws.cell(r, c).value for c in range(1, 6)]
    if not any(x not in (None, '') for x in v[1:]): continue
    f = ws.cell(r, 5).fill
    rows[r] = {'mech': (v[1] or '').strip(), 'major': (v[2] or '').strip(), 'sub': (v[3] or '').strip(), 'comp': (v[4] or '').strip(),
               'yellow': bool(f.fill_type and f.fgColor.rgb == 'FFFFFF00'), 'tag': None}
orig = {r: dict(d) for r, d in rows.items()}
log = []  # (original row, item, change, reason)

def setf(r, field, value, reason):
    old = rows[r][field]
    if old == value: return
    rows[r][field] = value
    log.append((r, orig[r]['comp'] or '(blank)', '%s: "%s" -> "%s"' % ({'mech': 'Mechanism', 'major': 'Major Assembly', 'sub': 'Sub Assembly', 'comp': 'Major Component'}[field], old, value), reason))

# ------------------------------------------------------------------------------------------------ 1. structure corrections
for r in (41, 42):
    setf(r, 'mech', 'Trolley', 'Mechanism was blank; the SCR belongs to the Trolley')
for r, sub in [(106, 'Gearbox'), (150, 'Gearbox'), (176, 'Gearbox')]:
    setf(r, 'sub', sub, 'Reducer / reducer bearing belongs with the drive gearbox, not the motor')
assert rows[296]['comp'] == '' and rows[296]['sub'] == 'Drop-down safety system'
setf(296, 'comp', 'Drop-down safety system', 'Component name was blank; the sub-assembly name is used (no new item)')
for r in (385, 386):
    setf(r, 'sub', 'Tension cylinder (catenary)', 'Matches "Tension cylinder (trolley)"; the cylinders are not part of the catenary trolley')

# spelling / spacing only (the names stay the user's names)
SPELL = [(r'\bCaternery\b', 'Catenary'), (r'\bCatenery\b', 'Catenary'), (r'\bhydlc\b', 'hydraulic'), (r'\s{2,}', ' ')]
for r, d in rows.items():
    for field in ('mech', 'major', 'sub', 'comp'):
        t = d[field]
        for a, b in SPELL: t = re.sub(a, b, t)
        t = t.strip()
        if t and t[0].islower(): t = t[0].upper() + t[1:]
        if t != d[field]:
            # trailing-space-only fixes are not worth a log line each
            if t != d[field].strip(): setf(r, field, t, 'Spelling / capitalisation')
            else: d[field] = t

# U1-C83 (user, 20 Nov 2026: "adjust catenary sheave and wheel numbering and naming", reference: Catenery tab). On each catenary
# trolley the tab numbers Wheel 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT and Sheave 1 (gate house side), Sheave 2 (SAGT side).
# The list names take that numbering and location; the back-reach and boom-end sheaves follow it (LHS = gate house side).
CAT_WHERE = ['land side, gate house end', 'sea side, gate house end', 'sea side, SAGT end', 'land side, SAGT end']
CAT_NAMES = {360: 'Back reach catenary sheave 1 (gate house side)', 361: 'Back reach catenary sheave 2 (SAGT side)',
             362: 'Boom end catenary sheave 1 (gate house side)', 363: 'Boom end catenary sheave 2 (SAGT side)',
             364: 'Front catenary sheave 1 (gate house side)', 365: 'Front catenary sheave 2 (SAGT side)',
             366: 'Rear catenary sheave 1 (gate house side)', 367: 'Rear catenary sheave 2 (SAGT side)'}
for i in range(4):
    CAT_NAMES[368 + i] = 'Front catenary wheel %d (%s)' % (i + 1, CAT_WHERE[i])
    CAT_NAMES[372 + i] = 'Front catenary wheel bearing %d (%s)' % (i + 1, CAT_WHERE[i])
    CAT_NAMES[376 + i] = 'Rear catenary wheel %d (%s)' % (i + 1, CAT_WHERE[i])
    CAT_NAMES[380 + i] = 'Rear catenary wheel bearing %d (%s)' % (i + 1, CAT_WHERE[i])
for r, nm in CAT_NAMES.items():
    assert re.match(r'(Front|Rear) catenary wheel|Catenary sheave 0%d' % (r - 359), rows[r]['comp']), (r, rows[r]['comp'])
    setf(r, 'comp', nm, 'Catenary numbering and naming from the Catenery tab (user, 20 Nov 2026): per catenary trolley Wheel 1-4 and Sheave 1 / 2, 1 = gate house end')

# ------------------------------------------------------------------------------------------------ 2. oil-change rows to their unit
MH, GT, TR, BA = 'M House (Machinery House)', 'Gantry', 'Trolley', 'Boom & Apex'
OIL = {  # original row: (mechanism, major assembly, sub assembly, component name)
    394: (MH, 'Hoist Drive', 'Gearbox', 'Hoist reducer oil change'),
    395: (MH, 'Trolley Drive', 'Gearbox', 'Trolley reducer oil change'),
    396: (MH, 'Boom Drive', 'Gearbox', 'Boom reducer oil change'),
    397: (GT, 'Gantry Bogies SS (Seaside)', 'Gearbox', 'Gantry reducer oil change (all 16 reducers, LS and SS)'),
    398: (GT, 'Elevator', 'Cabin', 'Elevator reducer oil change'),
    399: (MH, 'Hoist Drive', 'E-brake', 'Emergency brake hydraulic system oil change'),
    400: (MH, 'Service Crane', 'Gearbox', 'Service crane reducer oil change'),
    401: (GT, 'HV Cable Reel', 'Gearbox', 'GCR oil replacement'),
    402: (TR, 'SCR (Spreader Cable Reel)', 'Gearbox', 'SCR oil replacement'),
    403: (BA, 'TLS System (Trim/List/Skew)', 'Hydraulic station', 'TLS oil change'),
    404: (GT, 'Gantry Bogies SS (Seaside)', 'Anti-wind rail grabber', 'Anti creeper oil change (LS and SS)'),
}
for r, (m, a, s, c) in OIL.items():
    assert rows[r]['major'] == 'Other' and rows[r]['sub'] == 'Oil Replacement', (r, rows[r])
    for field, val in zip(('mech', 'major', 'sub', 'comp'), (m, a, s, c)):
        setf(r, field, val, 'Oil Replacement moved to its unit (user answer 20 Nov 2026); tagged "Oil change"')
    rows[r]['tag'] = 'Oil change'

# ------------------------------------------------------------------------------------------------ 3. row order: group by mechanism > major > sub
MECH_ORDER = [TR, MH, GT, BA]
first_major, first_sub = {}, {}
for r in sorted(rows):
    d = rows[r]
    first_major.setdefault((d['mech'], d['major']), r)
    first_sub.setdefault((d['mech'], d['major'], d['sub']), r)
order = sorted(rows, key=lambda r: (MECH_ORDER.index(rows[r]['mech']), first_major[(rows[r]['mech'], rows[r]['major'])],
                                    first_sub[(rows[r]['mech'], rows[r]['major'], rows[r]['sub'])], r))
assert order[0] == 5  # $A$5 (the QC number) must stay on row 5
new_row = {r: i + 5 for i, r in enumerate(order)}
moved = sum(1 for r in order if new_row[r] != r)

# ------------------------------------------------------------------------------------------------ 4. tracking formulas from the old dashboard
wbo = openpyxl.load_workbook(OLD)
o = wbo['QC01']
old_by_name = {}
for r in range(5, 141):
    n = o.cell(r, 4).value
    if n:
        k = re.sub(r'\s+', ' ', str(n)).strip().lower()
        old_by_name.setdefault(k, []).append(r)

def old_row(name, occurrence=1):
    return old_by_name[re.sub(r'\s+', ' ', name).strip().lower()][occurrence - 1]

M = {}  # new-list original row -> old QC01 row (or ('twist', k))
for i in range(4):
    M[5 + i] = old_row('Trolley Sheave %d' % (i + 1))
    M[9 + i] = old_row('Trolley Wheel %d' % (i + 1))
    M[13 + i] = old_row('Trolley Wheel Bearing %d' % (i + 1))
    M[98 + i] = ('twist', i)
    M[102 + i] = old_row('Sheave %02d' % (i + 1), 2)  # second "Sheave 01..04" block of the old list = head block
    M[323 + i] = old_row('Sheave %02d' % (i + 1), 1)  # first block = back reach (TLS) sheaves
    M[319 + i] = old_row('TLS Hydraulic Cylinder %02d' % (i + 1))
    M[368 + i] = old_row('Front Caternery Wheel %d' % (i + 1))
    M[372 + i] = old_row('Front Caternery Wheel Bearing %d' % (i + 1))
    M[376 + i] = old_row('Rear Caternery Wheel %d' % (i + 1))
    M[380 + i] = old_row('Rear Caternery Wheel Bearing %d' % (i + 1))
for i, n in enumerate(['01(i)', '01(ii)', '02(i)', '02(ii)', '03(i)', '03(ii)', '04(i)', '04(ii)']):
    M[17 + i] = old_row('Sheave ' + n)
for i in range(7):
    M[79 + i] = old_row('Left Side Rail Carpet No %d' % (i + 1))
    M[86 + i] = old_row('Right Side Rail Carpet No %d' % (i + 1))
for i in range(8):
    M[208 + i] = old_row('Land Side Wheel Brake %d' % (i + 1))
    M[223 + i] = old_row('Sea Side Wheel Brake %d' % (i + 1))
    M[360 + i] = old_row('Catenary Sheave %02d' % (i + 1))
M.update({38: old_row('SCR Drum'), 39: old_row('SCR Cable'), 40: old_row('SCR Bollard Damper'), 41: old_row('SCR Main Reducer Bearing'),
          42: old_row('SCR Pre Reducer Bearing'), 55: old_row('Operator Seat'), 67: old_row('Long Rail'), 68: old_row('Long Rail'),
          70: old_row('Short Rail'), 71: old_row('Short Rail'), 74: old_row('Left Side Rest Plate'), 75: old_row('Right Side Rest Plate'),
          76: old_row('Left Side Base Plate'), 77: old_row('Right Side Base Plate'), 106: old_row('Hoist Reducer Bearing'),
          107: old_row('Hoist Motor Coupling 1'), 108: old_row('Hoist Motor Coupling 2'), 111: old_row('Hoist Motor 1 Bearing'),
          112: old_row('Hoist Motor 2 Bearing'), 148: old_row('Hoist Wire Rope'), 149: old_row('Trolley Motor Bearing'),
          150: old_row('Trolley Reducer'), 174: old_row('Trolley Wire Rope'), 175: old_row('Boom Motor 1 Bearing'),
          176: old_row('Boom Reducer Bearing'), 177: old_row('Boom Motor Coupling'), 197: old_row('Boom Wire Rope'),
          299: old_row('GCR Cable Reel'), 301: old_row('GCR Cable'), 332: old_row('TLS Hydraulic Pump Motor'),
          334: old_row('TLS Coupling Insert'), 337: old_row('Trolley Rope Tensioning hydraulic cylinder 1'),
          338: old_row('Trolley Rope Tensioning hydraulic cylinder 2'), 384: old_row('Caternery Rope'),
          385: old_row('Caternery Rope Tensioning hydraulic cylinder 1'), 386: old_row('Caternery Rope Tensioning hydraulic cylinder 2')})
for r, nm in zip(range(394, 405), ['Hoist reducer oil change', 'Trolley reducer oil change', 'Boom reducer oil change', 'Gantry reducer oil change',
                                   'Elevator reducer oil change', 'Emergency brake hydlc system', 'service crane reducer', 'GCR Oil replacement',
                                   'SCR oil replacement', 'TLS oil change', 'Anti creeper']):
    M[r] = old_row(nm)
for r in M: assert r in rows, r
old_used = {v for v in M.values() if isinstance(v, int)}
old_unmapped = [str(o.cell(r, 4).value).strip() for r in range(5, 141) if o.cell(r, 4).value and r not in old_used and not (
    str(o.cell(r, 4).value).strip() == 'Head Block Twist Lock')]

OLD_COL = {'G': 'H', 'H': 'I', 'I': 'J', 'J': 'K', 'K': 'L', 'M': 'N', 'N': 'O', 'O': 'P', 'P': 'Q', 'Q': 'R', 'R': 'S'}

# The linked (live) dashboard renamed the wheel-brake sheets; the documents/ copy still has the old names.
SHEET_RENAME = {'Gantry Seaside Wheel Brake': 'Gantry Bogies SS (Seaside)', 'Gantry Landside Wheel Brake ': 'Gantry Bogies LS (Landside)'}
_link = zipfile.ZipFile(SRC).read('xl/externalLinks/externalLink1.xml').decode('utf-8')
LINK_SHEETS = {n.replace('&amp;', '&') for n in re.findall(r'<sheetName val="([^"]+)"', _link)}

def external(f):
    f = re.sub(r"'([^'\[]+)'!", lambda m: "'[1]%s'!" % SHEET_RENAME.get(m.group(1), m.group(1)), f)
    return re.sub(r"(?<![\]'\w])([A-Za-z][A-Za-z0-9_]*)!", lambda m: '[1]%s!' % m.group(1), f)

def shift(f, r_old, r_new):
    return re.sub(r'\$([A-Z]{1,2})(\d+)\b(?!\$)', lambda m: ('$%s%d' % (OLD_COL.get(m.group(1), m.group(1)), r_new)) if int(m.group(2)) == r_old and m.group(1) != 'A' else m.group(0), f)

def formulas(src_row, n):
    """Formulas of the old QC01 row, re-pointed to the external dashboard workbook and to new row n."""
    out = {}
    for c_old, c_new in OLD_COL.items():
        v = o['%s%d' % (c_old, src_row)].value
        if isinstance(v, str) and v.startswith('='):
            out[c_new] = shift(external(v[1:]), src_row, n)
    return out

def twist(k, n):
    """Head Block Twist Lock 1-4: the old list had one row; the tracking sheet has one row per T/L (T/L 01-04 under each QC)."""
    tpl = old_row('Trolley Sheave %d' % (k + 1))
    out = formulas(tpl, n)
    for c in out:
        out[c] = (out[c].replace("'[1]Trolley Sheaves'!$A$6:$A$61", "'[1]Head Block Twist Lock'!$B$6:$B$61")
                  .replace("'[1]Trolley Sheaves'!$D$6:$U$61", "'[1]Head Block Twist Lock'!$D$6:$T$61")
                  .replace("'[1]Trolley Sheaves'!$D$6", "'[1]Head Block Twist Lock'!$D$6"))
        assert 'Trolley Sheaves' not in out[c], out[c]
    return out

FORM = {}
for r in rows:
    n = new_row[r]
    if r in M: FORM[r] = twist(M[r][1], n) if isinstance(M[r], tuple) else formulas(M[r], n)
    else: FORM[r] = {}
    for c, f in FORM[r].items():  # every referenced sheet must exist in the linked workbook
        for s in re.findall(r"\[1\]([^'!]+)", f): assert s in LINK_SHEETS, (r, c, s)

# what changed in the formulas, for the log
src_xml = zipfile.ZipFile(SRC).read('xl/worksheets/sheet1.xml').decode('utf-8')
had_formula = {int(m.group(1)) for m in re.finditer(r'<c r="N(\d+)"[^>]*><f>', src_xml)}
def src_sheet(fs):
    m = re.search(r"\[1\]([^'!]+)", fs.get('N', '')) if fs else None
    return m.group(1) if m else None
old_sheet = {}
for m in re.finditer(r'<c r="N(\d+)"[^>]*><f>([^<]*)</f>', src_xml):
    s = re.search(r"\[1\]([^'!]+)", m.group(2).replace('&amp;', '&'))
    old_sheet[int(m.group(1))] = s.group(1) if s else '?'
for r in sorted(rows):
    new_s = src_sheet(FORM[r])
    if r in had_formula and not FORM[r]:
        log.append((r, orig[r]['comp'], 'Tracking formulas removed (they pointed at "%s", which is not this item)' % old_sheet.get(r), 'Formula misaligned'))
    elif r in had_formula and new_s != old_sheet.get(r):
        log.append((r, orig[r]['comp'], 'Tracking formulas re-pointed: "%s" -> "%s"' % (old_sheet.get(r), new_s), 'Formula misaligned'))
    elif r in had_formula:
        log.append((r, orig[r]['comp'], 'Tracking formulas rebuilt from the dashboard (same sheet "%s", row offset and value columns checked)' % new_s, 'Formula check'))
    elif FORM[r]:
        log.append((r, orig[r]['comp'], 'Tracking formulas added (sheet "%s")' % new_s, 'Tracked item had no formula'))
log.append(('all', 'Tracked rows', 'Columns H-L (Last Replacement, Brand, Remark, Next Due, Average Lifetime) now have the dashboard formulas; they were empty in every row',
            'The list only had the helper columns N-O'))
for nm in ('Long rail - left side / right side', 'Short rail - left side / right side'):
    log.append((None, nm, 'Both sides read the same tracking row', 'The tracking sheet "Short & Long Rail" has one row per crane; add left/right rows there to separate them'))
log.append((None, 'Head Block Twist Lock 1-4', 'Each twist lock reads its own T/L 01-04 row of "Head Block Twist Lock"', 'The old list had one row for all four'))
for nm in old_unmapped:
    log.append((None, nm, 'Tracked in the old dashboard, not in the new list; not added (user answer 20 Nov 2026)', 'For information'))

# ------------------------------------------------------------------------------------------------ 5. write sheet1.xml
def cell_xml(ref, s, text=None, formula=None):
    sa = ' s="%s"' % s if s else ''
    if formula is not None: return '<c r="%s"%s><f>%s</f></c>' % (ref, sa, escape(formula))
    if text is not None: return '<c r="%s"%s t="inlineStr"><is><t>%s</t></is></c>' % (ref, sa, escape(text))
    return '<c r="%s"%s/>' % (ref, sa)

row_xml = {int(m.group(1)): m.group(0) for m in re.finditer(r'<row r="(\d+)"[^>]*[^/>]>.*?</row>|<row r="(\d+)"[^>]*/>', src_xml, re.S) if m.group(1)}
COLS = 'ABCDEFGHIJKLMNOPQRSTU'
DEFAULT_STYLE = {'H': '10', 'I': '11', 'J': '12', 'K': '10', 'L': '11', 'N': '7', 'O': '7', 'P': '7', 'Q': '7', 'R': '7', 'S': '7', 'T': '7'}
def rebuild(r):
    x = row_xml[r]; n = new_row[r]
    head = re.match(r'<row [^>]*>', x).group(0)
    head = re.sub(r' r="\d+"', ' r="%d"' % n, head, count=1)
    head = re.sub(r' spans="[^"]*"', ' spans="1:21"', head)
    cells = {m.group(1): m.group(0) for m in re.finditer(r'<c r="([A-Z]+)\d+"(?:[^>]*/>|[^>]*>.*?</c>)', x, re.S)}
    style = {c: (re.search(r' s="(\d+)"', v).group(1) if re.search(r' s="(\d+)"', v) else None) for c, v in cells.items()}
    d, od, fs = rows[r], orig[r], FORM[r]
    out = []
    for c in COLS:
        ref = '%s%d' % (c, n)
        if c in 'BCDE':
            field = {'B': 'mech', 'C': 'major', 'D': 'sub', 'E': 'comp'}[c]
            if d[field] != od[field] or (c == 'B' and r in (41, 42)):
                out.append(cell_xml(ref, style.get(c) or style.get('C'), text=d[field])); continue
        if c in fs:
            out.append(cell_xml(ref, style.get(c) or DEFAULT_STYLE[c], formula=fs[c])); continue
        if c in 'NOPQRS':
            if c in cells: out.append(cell_xml(ref, style.get(c)))
            continue
        if c == 'T':
            if d['tag']: out.append(cell_xml(ref, None, text=d['tag']))
            continue
        if c == 'U':  # traceability: row of this item in the user's file (the app import keys on it)
            out.append('<c r="%s"><v>%d</v></c>' % (ref, r)); continue
        if c in cells:
            v = cells[c]
            out.append(re.sub(r'<c r="[A-Z]+\d+"', '<c r="%s"' % ref, v, count=1))
    return head + ''.join(out) + '</row>'

body = ''.join(row_xml[r] for r in range(1, 5) if r in row_xml)
body = body.replace('<c r="S4"', '<c r="S4"', 1)
hdr4 = row_xml[4]
s4 = re.search(r'<c r="S4"[^>]*?(?:/>|>.*?</c>)', hdr4, re.S)
s4_style = re.search(r' s="(\d+)"', s4.group(0)).group(1) if s4 else None
new4 = re.sub(r' spans="[^"]*"', ' spans="1:21"', hdr4.replace('</row>', cell_xml('T4', s4_style, text='Tag') + cell_xml('U4', s4_style, text='Original row') + '</row>'))
body = body.replace(hdr4, new4)
body += ''.join(rebuild(r) for r in order)
new_xml = src_xml[:src_xml.index('<sheetData>') + len('<sheetData>')] + body + src_xml[src_xml.index('</sheetData>'):]
new_xml = re.sub(r'<dimension ref="[^"]*"/>', '<dimension ref="A1:U%d"/>' % (4 + len(order)), new_xml)
new_xml = new_xml.replace('<col min="14" max="19" width="9" customWidth="1"/>', '<col min="14" max="19" width="9" customWidth="1"/><col min="20" max="20" width="14" customWidth="1"/><col min="21" max="21" width="11" customWidth="1"/>')
# conditional formats on the wheel-brake rows follow their rows
def remap_sqref(m):
    a, b = int(m.group(1)), int(m.group(2))
    rs = sorted(new_row[r] for r in range(a, b + 1))
    assert rs == list(range(rs[0], rs[0] + len(rs))), rs
    return '<conditionalFormatting sqref="E%d:E%d">' % (rs[0], rs[-1]), (a, rs[0])
cf_shift = {}
def cf_sub(m):
    tag, (a, na) = remap_sqref(m); cf_shift[a] = na; return tag
new_xml = re.sub(r'<conditionalFormatting sqref="E(\d+):E(\d+)">', cf_sub, new_xml)
for a, na in cf_shift.items(): new_xml = new_xml.replace('E%d)))' % a, 'E%d)))' % na)

# ------------------------------------------------------------------------------------------------ 6. drawings (location tabs)
z = zipfile.ZipFile(SRC)
def set_text(xml, shape_name, text):
    pat = re.compile(r'(<xdr:cNvPr id="\d+" name="%s"(?:(?!</xdr:sp>).)*?<xdr:txBody>)(.*?)(</xdr:txBody>)' % re.escape(shape_name), re.S)
    m = pat.search(xml); assert m, shape_name
    runs = list(re.finditer(r'<a:t>[^<]*</a:t>', m.group(2)))
    tb = m.group(2)
    for i, rm in enumerate(reversed(runs)):
        tb = tb[:rm.start()] + ('<a:t>%s</a:t>' % escape(text) if i == len(runs) - 1 else '<a:t></a:t>') + tb[rm.end():]
    return xml[:m.start()] + m.group(1) + tb + m.group(3) + xml[m.end():]

def add_note(xml, ref_name, new_id, name, col0, row0, col1, row1, text, size=1000):
    """Copy a text box anchor, move it to the given cells and give it the note text."""
    m = re.search(r'<xdr:twoCellAnchor[^>]*>(?:(?!</xdr:twoCellAnchor>).)*?name="%s".*?</xdr:twoCellAnchor>' % re.escape(ref_name), xml, re.S)
    a = m.group(0)
    a = re.sub(r'<xdr:from><xdr:col>\d+</xdr:col><xdr:colOff>\d+</xdr:colOff><xdr:row>\d+</xdr:row><xdr:rowOff>\d+</xdr:rowOff></xdr:from>',
               '<xdr:from><xdr:col>%d</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>%d</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from>' % (col0, row0), a)
    a = re.sub(r'<xdr:to><xdr:col>\d+</xdr:col><xdr:colOff>\d+</xdr:colOff><xdr:row>\d+</xdr:row><xdr:rowOff>\d+</xdr:rowOff></xdr:to>',
               '<xdr:to><xdr:col>%d</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>%d</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:to>' % (col1, row1), a)
    a = re.sub(r'<xdr:cNvPr id="\d+" name="[^"]*"', '<xdr:cNvPr id="%d" name="%s"' % (new_id, name), a)
    a = re.sub(r'<a:extLst><a:ext uri="\{FF2B5EF4[^}]*\}">.*?</a:ext></a:extLst>', '', a, flags=re.S)
    paras = ''.join('<a:p><a:r><a:rPr lang="en-US" sz="%d"/><a:t>%s</a:t></a:r></a:p>' % (size, escape(t)) for t in text.split('\n'))
    a = re.sub(r'(<xdr:txBody>.*?<a:lstStyle/>).*?(</xdr:txBody>)', lambda mm: mm.group(1) + paras + mm.group(2), a, flags=re.S)
    return xml.replace('</xdr:wsDr>', a + '</xdr:wsDr>')

drw = {}
# U1-C81: the user adjusted the tabs themselves (20 Nov 2026): trolley wheels / bearings, trolley sheaves and catenary wheels run round
# the trolley (1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT), and the Hoist Sheaves tab has a labelled model screenshot. The labels are
# kept as the user drew them; only end labels and numbering notes are added.
d3 = z.read('xl/drawings/drawing3.xml').decode('utf-8')
for shape, txt in [('Oval 4', 'Wheel 1'), ('Oval 5', 'Wheel 2'), ('Oval 6', 'Wheel 3'), ('Oval 7', 'Wheel 4'),
                   ('Oval 11', 'Wheel1'), ('Oval 12', 'Wheel2'), ('Oval 13', 'Wheel 3'), ('Oval 14', 'Wheel 4'),
                   ('Oval 21', 'Sheave 1'), ('Oval 22', 'Sheave 2'), ('Oval 23', 'Sheave 1'), ('Oval 24', 'Sheave 2')]:
    assert re.search(r'name="%s"(?:(?!</xdr:sp>).)*?<a:t>%s</a:t>' % (shape, txt), d3, re.S), ('user label changed', shape, txt)
d3 = add_note(d3, 'TextBox 16', 900, 'C83 note', 6, 31, 25, 36,
              'Numbering (user tab, 20 Nov 2026): on each catenary trolley the wheels and wheel bearings run -\n'
              'Wheel 1 land side / gate house end, 2 sea side / gate house end, 3 sea side / SAGT end, 4 land side / SAGT end.\n'
              'Sheave 1 on the gate house side, Sheave 2 on the SAGT side (list: Front / Rear catenary sheave 1 / 2;\n'
              'formerly Catenary sheave 05 / 06 front, 07 / 08 rear). Back-reach and boom-end catenary sheaves: 1 gate house side, 2 SAGT side.')
drw['xl/drawings/drawing3.xml'] = d3
log.append(('tab', 'Catenery tab', 'Numbering note added (labels as drawn by the user: wheels 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT; sheave 1 gate house side, 2 SAGT side)', 'User tab'))
# Trolley tab: mark the ends
d2 = z.read('xl/drawings/drawing2.xml').decode('utf-8')
for shape, txt in [('Oval 7', 'Sheave 1'), ('Oval 4', 'Sheave 2'), ('Oval 5', 'Sheave 3'), ('Oval 6', 'Sheave 4'), ('TextBox 16', 'Trolley Wheel 1'), ('TextBox 13', 'Trolley Wheel 2')]:
    sp = re.search(r'name="%s".*?</xdr:sp>' % shape, d2, re.S).group(0)
    assert ''.join(re.findall(r'<a:t>([^<]*)</a:t>', sp)).startswith(txt), ('user label changed', shape, txt)
d2 = add_note(d2, 'TextBox 2', 900, 'C80 gate house end', 3, 16, 6, 19, 'Gate House End', 1100)
d2 = add_note(d2, 'TextBox 2', 901, 'C80 SAGT end', 13, 16, 16, 19, 'SAGT End', 1100)
d2 = add_note(d2, 'TextBox 2', 902, 'C81 note', 3, 33, 16, 36,
              'Numbering (user tab, 20 Nov 2026): No. 1 is at the gate house end (left).\n'
              'Wheels / bearings and trolley sheaves 1-4: 1 landside GH, 2 seaside GH, 3 seaside SAGT, 4 landside SAGT.')
drw['xl/drawings/drawing2.xml'] = d2
log.append(('tab', 'Trolley Wheel & Sheaves tab', 'Gate House End / SAGT End labels and a numbering note added (labels as adjusted by the user)', 'User answer: No. 1 at the gate house end'))
# Hoist sheaves tab: numbering note under the original picture (the user's labelled screenshot sits to its right)
d1 = z.read('xl/drawings/drawing1.xml').decode('utf-8')
assert 'name="Picture 23"' in d1 and '<a:t>04(ii)</a:t>' in d1, 'user screenshot missing'
# the hoist tab has no stand-alone text box; build the note anchor from the trolley tab's text box
tb_anchor = re.search(r'<xdr:twoCellAnchor[^>]*>(?:(?!</xdr:twoCellAnchor>).)*?name="TextBox 2".*?</xdr:twoCellAnchor>', z.read('xl/drawings/drawing2.xml').decode('utf-8'), re.S).group(0)
tmp = '<xdr:wsDr>' + tb_anchor + '</xdr:wsDr>'
tmp = add_note(tmp, 'TextBox 2', 900, 'C81 note', 1, 22, 10, 28,
               'Numbering (user screenshot, right; 20 Nov 2026): 01 is at the gate house end.\n'
               'Trolley hoist sheaves, one pair per corner: 01 landside GH, 02 seaside GH, 03 seaside SAGT, 04 landside SAGT;\n'
               '(i) is the sheave of the pair on the gate house side, (ii) the one on the SAGT side.\n'
               'Back-reach sheaves 01-04 (on the TLS cylinders) run from the gate house end.\n'
               'Headblock sheaves (user, swap 2 and 4): 01 landside GH, 02 seaside GH, 03 seaside SAGT, 04 landside SAGT. The four unlabelled sheaves are the boom-tip hoist sheaves.')
note = tmp[len('<xdr:wsDr>') + len(tb_anchor):-len('</xdr:wsDr>')]
drw['xl/drawings/drawing1.xml'] = d1.replace('</xdr:wsDr>', note + '</xdr:wsDr>')
log.append(('tab', 'Hoist Sheaves tab', 'Numbering note added under the original picture (the user\'s labelled screenshot defines the trolley hoist sheaves)', 'User tab'))

# ------------------------------------------------------------------------------------------------ 7. change log sheet
log_rows = [('#', 'List row (original)', 'Row in this copy', 'Item', 'Change', 'Reason')]
for i, (r, item, change, reason) in enumerate(log, start=1):
    log_rows.append((str(i), str(r) if r is not None else '', str(new_row[r]) if isinstance(r, int) else '', item, change, reason))
def sheet_xml(table, widths):
    cols = ''.join('<col min="%d" max="%d" width="%s" customWidth="1"/>' % (i + 1, i + 1, w) for i, w in enumerate(widths))
    data = ''
    for ri, row in enumerate(table, start=1):
        data += '<row r="%d">' % ri + ''.join('<c r="%s%d" t="inlineStr"%s><is><t xml:space="preserve">%s</t></is></c>' % (
            'ABCDEF'[ci], ri, ' s="1"' if ri == 1 else '', escape(v)) for ci, v in enumerate(row)) + '</row>'
    return ('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" '
            'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheetViews><sheetView workbookViewId="0">'
            '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>%s</cols><sheetData>%s</sheetData>'
            '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/></worksheet>' % (cols, data))
change_sheet = sheet_xml(log_rows, [5, 10, 10, 42, 90, 60])

# ------------------------------------------------------------------------------------------------ 8. package
OUT.parent.mkdir(parents=True, exist_ok=True)
with zipfile.ZipFile(OUT, 'w', zipfile.ZIP_DEFLATED) as zo:
    for it in z.infolist():
        name = it.filename
        if name == 'xl/calcChain.xml': continue
        data = z.read(name)
        if name == 'xl/worksheets/sheet1.xml': data = new_xml.encode('utf-8')
        elif name in drw: data = drw[name].encode('utf-8')
        elif name == '[Content_Types].xml':
            t = data.decode('utf-8').replace('<Override PartName="/xl/calcChain.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.calcChain+xml"/>', '')
            t = t.replace('</Types>', '<Override PartName="/xl/worksheets/sheet6.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>')
            data = t.encode('utf-8')
        elif name == 'xl/_rels/workbook.xml.rels':
            t = re.sub(r'<Relationship Id="rId10"[^>]*calcChain[^>]*/>', '', data.decode('utf-8'))
            t = t.replace('</Relationships>', '<Relationship Id="rId11" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet6.xml"/></Relationships>')
            data = t.encode('utf-8')
        elif name == 'xl/workbook.xml':
            t = data.decode('utf-8').replace('<sheet name="Gantry" sheetId="5" r:id="rId5"/>', '<sheet name="Gantry" sheetId="5" r:id="rId5"/><sheet name="Change Log" sheetId="6" r:id="rId11"/>')
            t = t.replace('<calcPr calcId="191029"/>', '<calcPr calcId="191029" fullCalcOnLoad="1"/>')
            assert 'Change Log' in t and 'fullCalcOnLoad' in t
            data = t.encode('utf-8')
        zo.writestr(it, data)
    zo.writestr('xl/worksheets/sheet6.xml', change_sheet.encode('utf-8'))

print('rows', len(rows), 'moved', moved, 'tracked rows with formulas', sum(1 for r in rows if FORM[r]), 'log lines', len(log))
print('old items not in the new list:', old_unmapped)
print('wrote', OUT.relative_to(ROOT))
