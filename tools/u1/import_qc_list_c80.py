"""U1-C80: the QC tree follows the user's updated component list (20 Nov 2026): Mechanism > Major Assembly > Sub Assembly > Major
Component. Supersedes the C70 workbook tree (D-220) for the hierarchy only; the C70 model parts and their keys are kept.

Reads:
  outputs/QC Major Components Update 20_11_2026 - corrected.xlsx  (made by tools/u1/correct_qc_list_c80.py from the user's file)
  assets/reference/qc-component-hierarchy-c70.json                (frozen C70 hierarchy: existing items, keys, codes, sources)
  artifacts/models/cict-j526a-sts-scene/1/manifest.json           (model nodes: labels, codes, which keys can be drawn)
Writes (generated, do not edit by hand):
  assets/reference/qc-component-hierarchy.json
  artifacts/prototypes/p02-ui/js/qc-hierarchy.js

User answers (20 Nov 2026): every row of the new list is an "Excel item" (the tick shows only them); yellow rows are the major
tracked components ("Major" badge); oil-change rows sit at their unit with an "Oil change" tag; nothing is added beyond the list;
No. 1 / 01 is at the gate house end (-Z); catenary wheels follow the trolley pattern. U1-C81: the user's adjusted tabs number
trolley wheels, bearings, trolley sheaves, hoist sheave pairs and catenary wheels 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT. Parts that are not in the list stay in the
tree (shown when the tick is off). A list row that has no own model part is a list item shown at its unit in 3D (anchorKey).

Run: python -I tools/u1/import_qc_list_c80.py
"""
import hashlib
import json
import pathlib
import re

import openpyxl

ROOT = pathlib.Path(__file__).resolve().parents[2]
LIST = ROOT / 'outputs' / 'QC Major Components Update 20_11_2026 - corrected.xlsx'
C70 = ROOT / 'assets' / 'reference' / 'qc-component-hierarchy-c70.json'
MANIFEST = ROOT / 'artifacts' / 'models' / 'cict-j526a-sts-scene' / '1' / 'manifest.json'
OUT_JSON = ROOT / 'assets' / 'reference' / 'qc-component-hierarchy.json'
OUT_JS = ROOT / 'artifacts' / 'prototypes' / 'p02-ui' / 'js' / 'qc-hierarchy.js'

c70 = json.loads(C70.read_text(encoding='utf-8'))
manifest = json.loads(MANIFEST.read_text(encoding='utf-8'))
NODES = {n['key']: n for n in manifest['nodes']}
OLD = {i['key']: i for i in c70['items']}
OLD_SUB = {s['id']: s for s in c70['subgroups']}

# ------------------------------------------------------------------------------------------------ the list
ws = openpyxl.load_workbook(LIST)['QC']
assert ws.cell(4, 21).value == 'Original row'
rows = []
for r in range(5, ws.max_row + 1):
    v = [ws.cell(r, c).value for c in range(2, 6)]
    if not any(v): continue
    f = ws.cell(r, 5).fill
    rows.append({'row': r, 'orig': int(ws.cell(r, 21).value), 'mech': v[0].strip(), 'major': v[1].strip(), 'sub': v[2].strip(), 'name': str(v[3]).strip(),
                 'yellow': bool(f.fill_type and f.fgColor.rgb == 'FFFFFF00'), 'tag': ws.cell(r, 20).value})
assert len(rows) == 400, len(rows)
BY_ORIG = {x['orig']: x for x in rows}
# The C83 corrected copy has complete corner suffixes. Older corrected copies retain their prior location text.
has_catenary_locations = all(re.search(r'\([^)]*\)$', BY_ORIG[r]['name']) for r in range(360, 384))

def slug(s):
    return re.sub(r'-+', '-', re.sub(r'[^a-z0-9]+', '-', s.lower().replace('&', 'and'))).strip('-')

# ------------------------------------------------------------------------------------------------ structure
MECH_SHORT = {'Trolley': 'trolley', 'M House (Machinery House)': 'mhouse', 'Gantry': 'gantry', 'Boom & Apex': 'boom-apex'}
mechs, groups, subgroups = [], [], []
gid_of, sid_of = {}, {}
for x in rows:
    m = 'm-' + MECH_SHORT[x['mech']]
    if not any(mm['id'] == m for mm in mechs):
        mechs.append({'id': m, 'name': x['mech'], 'excel': True, 'order': len(mechs)})
    gk = (x['mech'], x['major'])
    if gk not in gid_of:
        gid_of[gk] = 'g-%s-%s' % (MECH_SHORT[x['mech']], slug(x['major'].split(' (')[0] if x['major'] != x['mech'] else x['major']))
        if gid_of[gk] in [g['id'] for g in groups]: gid_of[gk] += '-2'
        groups.append({'id': gid_of[gk], 'mechanismId': m, 'name': x['major'], 'excel': True, 'order': len(groups), 'mainCode': None})
    sk = gk + (x['sub'],)
    if sk not in sid_of:
        sid_of[sk] = 's-%s-%s' % (gid_of[gk][2:], slug(x['sub']))
        subgroups.append({'id': sid_of[sk], 'groupId': gid_of[gk], 'name': x['sub'], 'excel': True, 'origin': 'list', 'code': None})
    x['sid'] = sid_of[sk]
assert len({s['id'] for s in subgroups}) == len(subgroups)

# ------------------------------------------------------------------------------------------------ list row -> existing part
# Keys by ORIGINAL row of the user's file (column U of the corrected copy). None = list item without its own model part; it is
# shown at ANCHOR[row] (or the anchor of its sub assembly) in 3D.
MAP = {}
for i in range(4):
    MAP[5 + i] = 'reeving.trolley-sheave.%d' % (i + 1)                       # moved onto the trolley corners in the model (C80)
    MAP[9 + i] = ['trolley.wheel.ls-b.1', 'trolley.wheel.ws-b.1', 'trolley.wheel.ws-a.1', 'trolley.wheel.ls-a.1'][i]  # C81: 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT
    MAP[13 + i] = 'trolley.wheel-bearing.%d' % (i + 1)
    MAP[93 + i] = 'trolley.buffers.%d' % (i + 1)                              # 1 land GH, 2 land SAGT, 3 sea GH, 4 sea SAGT
    MAP[102 + i] = 'headblock.hoist-sheave.%d' % (i + 1)
    MAP[319 + i] = 'reeving.tls-cylinder.%d' % (i + 1)
    MAP[323 + i] = 'reeving.hoist-sheave.back-reach.%d' % (i + 1)
    MAP[368 + i] = 'trolley.catenary-front.wheel.%d' % (i + 1)
    MAP[372 + i] = 'trolley.catenary-front.bearing.%d' % (i + 1)
    MAP[376 + i] = 'trolley.catenary-rear.wheel.%d' % (i + 1)
    MAP[380 + i] = 'trolley.catenary-rear.bearing.%d' % (i + 1)
for i, n in enumerate(['1-i', '1-ii', '2-i', '2-ii', '3-i', '3-ii', '4-i', '4-ii']):
    MAP[17 + i] = 'trolley.hoist-sheave.' + n
for i in range(7):
    MAP[79 + i] = 'trolley.rail.carpet.left.%d' % (i + 1)
    MAP[86 + i] = 'trolley.rail.carpet.right.%d' % (i + 1)
GANTRY_SS = ['gantry.drive.ws-b.%d' % i for i in (1, 2, 3, 4)] + ['gantry.drive.ws-a.%d' % i for i in (1, 2, 3, 4)]  # from the gate house end (-Z)
GANTRY_LS = ['gantry.drive.ls-b.%d' % i for i in (1, 2, 3, 4)] + ['gantry.drive.ls-a.%d' % i for i in (1, 2, 3, 4)]
for i in range(8):
    MAP[208 + i] = 'gantry.wheel-brake.ls.%d' % (i + 1)
    MAP[223 + i] = 'gantry.wheel-brake.ws.%d' % (i + 1)
    MAP[252 + i] = GANTRY_SS[i]            # SS Motor 1-8
    MAP[264 + i] = GANTRY_LS[i]            # LS Motor 9-16
    MAP[360 + i] = 'reeving.catenary-sheave.%d' % (i + 1)
MAP.update({
    31: 'trolley.sheave.equalizer', 32: 'trolley.rope-clamp.1',
    38: 'trolley.spreader-cable-reel', 39: 'trolley.spreader-cable', 40: 'trolley.spreader-cable-reel.bollard-damper',
    41: 'trolley.spreader-cable-reel.main-reducer-bearing', 42: 'trolley.spreader-cable-reel.pre-reducer-bearing', 402: 'trolley.oil-point.spreader-cable-reel',
    55: 'cabin.operator.seat', 61: 'cabin.twistlock-panel',
    67: 'trolley.rail.long-rail', 70: 'trolley.rail.hinge-joint', 74: 'trolley.rail.rest-plate.left', 75: 'trolley.rail.rest-plate.right',
    76: 'trolley.rail.base-plate.left', 77: 'trolley.rail.base-plate.right', 98: 'headblock.twistlocks',
    # M House > Hoist Drive (1 = gate house side = 'b')
    106: 'hoist.drive.reducer-bearing', 394: 'hoist.oil-point.reducer', 107: 'hoist.drive.motor-coupling.1', 108: 'hoist.drive.motor-coupling.2',
    109: 'hoist.drive.motor.b', 110: 'hoist.drive.motor.a', 111: 'hoist.drive.motor-bearing.1', 112: 'hoist.drive.motor-bearing.2',
    113: 'hoist.drive.motor-absolute-encoder', 114: 'hoist.drive.motor-incremental-encoder', 115: 'hoist.drive.motor-thermal-switches.1',
    122: 'hoist.emergency.brake.b', 123: 'hoist.emergency.brake.a', 126: 'hoist.limit.drum-brake-switches.1', 127: 'machinery-house.disc-brake-hpu',
    399: 'machinery-house.oil-point.disc-brake-hpu', 128: 'hoist.drive.brake.hs.b', 129: 'hoist.drive.brake.hs.a', 138: 'hoist.limit.motor-brake-switches.1',
    139: 'hoist.drive.drum.b', 140: 'hoist.drive.drum.a', 141: 'hoist.drive.drum-bearing-seat.1', 142: 'hoist.drive.drum-coupling.1',
    145: 'hoist.limit.cam-switch', 146: 'hoist.limit.drum-encoder', 147: 'hoist.limit.over-speed-switch', 148: 'hoist.rope.set.main',
    # Trolley Drive
    149: 'trolley-drive.motor.bearing', 151: 'trolley-drive.limit.incremental-encoder', 153: 'trolley-drive.motor-coupling',
    150: 'trolley-drive.reducer.main', 395: 'trolley-drive.oil-point.reducer', 159: 'trolley-drive.brake.main', 169: 'trolley-drive.drum.main',
    171: 'trolley-drive.drum-coupling', 172: 'trolley-drive.limit.absolute-encoder', 174: 'trolley.rope.set.main',
    # Boom Drive
    175: 'boom-hoist.motor.bearing', 177: 'boom-hoist.motor.coupling', 178: 'boom-hoist.motor.main', 179: 'boom-hoist.emergency-drive',
    182: 'boom-hoist.drum.main', 183: 'boom-hoist.drum-bearing-seat', 184: 'boom-hoist.drum-coupling', 185: 'boom-hoist.limit.cam-switch',
    188: 'boom-hoist.emergency.brake.main', 176: 'boom-hoist.reducer.bearing', 194: 'boom-hoist.reducer.main', 396: 'boom-hoist.oil-point.reducer',
    197: 'boom.rope.set.main', 400: 'machinery-house.oil-point.service-crane',
    # Gantry (buffers numbered from the gate house end: LS 1 = LS-B, SS 1 = WS-B)
    288: 'gantry.buffers.4', 289: 'gantry.buffers.3', 292: 'gantry.buffers.2', 293: 'gantry.buffers.1', 295: 'gantry.buffer.limit-switches.2',
    287: 'gantry.rail-brake-hpu', 404: 'gantry.oil-point.anti-creeper', 397: 'gantry.oil-point.reducers',
    297: 'access.elevator.car', 398: 'access.elevator.oil-point',
    299: 'gantry.cable-reel.main', 301: 'gantry.cable-reel.cable', 302: 'gantry.cable-reel.guide-roller', 312: 'gantry.cable-reel.slip-rings',
    401: 'gantry.oil-point.cable-reel',
    # Boom & Apex
    327: 'reeving.tls-cylinder.transducers.1', 330: 'reeving.tls-cylinder.pressure-switches.1', 332: 'reeving.tls-pump.motor',
    334: 'reeving.tls-pump.coupling-insert', 403: 'reeving.oil-point.tls-power-unit',
    337: 'reeving.trolley-tension.cylinder.1', 338: 'reeving.trolley-tension.cylinder.2', 339: 'reeving.trolley-tension.proximity-switches.1',
    340: 'reeving.trolley-tension.proximity-switches.3', 384: 'trolley.catenary-rope.set.main', 385: 'reeving.catenary-tension.cylinder.1',
    386: 'reeving.catenary-tension.cylinder.2', 389: 'trolley.catenary.waterside', 390: 'trolley.catenary.landside',
    391: 'boom.sheave.apex', 392: 'boom.sheave.apex-equalizer',
})
# Where a list item without its own model part is shown (its unit). Sub-assembly default first, then row overrides.
SUB_ANCHOR = {
    ('Trolley', 'Hoist sheave'): 'trolley.sheave.set.b', ('Trolley', 'Trolley sheave'): 'trolley.sheave.equalizer', ('Trolley', 'Trolley wheel'): 'trolley.wheel.ls-b.1',
    ('SCR (Spreader Cable Reel)', '*'): 'trolley.spreader-cable-reel', ('Operator Cabin', 'Seat'): 'cabin.operator.seat',
    ('Operator Cabin', 'Joystick'): 'cabin.operator.consoles', ('Operator Cabin', 'SCR inverter'): 'cabin.operator.main',
    ('Trolley Rail System', 'Long rail'): 'trolley.rail.long-rail', ('Trolley Rail System', 'Short rail'): 'trolley.rail.hinge-joint',
    ('Trolley Rail System', 'Trolley buffer'): 'trolley.rail.boom', ('Load Handling', 'Headblock'): 'headblock.frame',
    ('Hoist Drive', 'Gearbox'): 'hoist.drive.reducer.main', ('Hoist Drive', 'Motor'): 'hoist.drive.motor.b', ('Hoist Drive', 'E-brake'): 'hoist.emergency.brake.b',
    ('Hoist Drive', 'Thruster brake'): 'hoist.drive.brake.hs.b', ('Hoist Drive', 'Drum'): 'hoist.drive.drum.b',
    ('Trolley Drive', 'Motor'): 'trolley-drive.motor.main', ('Trolley Drive', 'Gearbox'): 'trolley-drive.reducer.main',
    ('Trolley Drive', 'Thruster brake'): 'trolley-drive.brake.main', ('Trolley Drive', 'Drum'): 'trolley-drive.drum.main',
    ('Boom Drive', 'Motor'): 'boom-hoist.motor.main', ('Boom Drive', 'Drum'): 'boom-hoist.drum.main', ('Boom Drive', 'E-brake'): 'boom-hoist.emergency.brake.main',
    ('Boom Drive', 'Gearbox'): 'boom-hoist.reducer.main',
    ('Transformers', 'HV transformer'): 'electrical.hv.main-transformer', ('Transformers', 'LV transformer'): 'electrical.hv.aux-transformer',
    ('Gantry Bogies LS (Landside)', 'Wheel brake'): 'gantry.wheel-brake.ls.1', ('Gantry Bogies SS (Seaside)', 'Wheel brake'): 'gantry.wheel-brake.ws.1',
    ('Gantry Bogies LS (Landside)', 'Motor'): GANTRY_LS[0], ('Gantry Bogies SS (Seaside)', 'Motor'): GANTRY_SS[0],
    ('Gantry Bogies LS (Landside)', 'Motor brake'): GANTRY_LS[0], ('Gantry Bogies SS (Seaside)', 'Motor brake'): GANTRY_SS[0],
    ('Gantry Bogies LS (Landside)', 'Anti-wind rail grabber'): 'structure.portal.landside.sill-beam',
    ('Gantry Bogies SS (Seaside)', 'Anti-wind rail grabber'): 'structure.portal.waterside.sill-beam',
    ('Gantry Bogies LS (Landside)', 'Gantry buffer'): 'gantry.buffers.4', ('Gantry Bogies SS (Seaside)', 'Gantry buffer'): 'gantry.buffers.2',
    ('Elevator', '*'): 'access.elevator.car', ('HV Cable Reel', '*'): 'gantry.cable-reel.main', ('HV Cable Reel', 'Slip ring box'): 'gantry.cable-reel.slip-rings',
    ('TLS System (Trim/List/Skew)', 'TLS cylinder'): 'reeving.anti-snag-tls.device', ('TLS System (Trim/List/Skew)', 'Hydraulic station'): 'reeving.tls-pump.motor',
    ('Boom', 'Tension cylinder (trolley)'): 'reeving.trolley-tension.cylinder.1', ('Boom', 'Load cell'): 'reeving.sheave.boom-tip',
    ('Boom', 'Hoist sheave'): 'reeving.sheave.boom-tip', ('Boom', 'Boom sheave'): 'boom.sheave.boom-block',
    ('Catenary System', 'Catenary sheave'): 'reeving.sheave.catenary-boom-tip', ('Catenary System', 'Catenary trolley'): 'trolley.catenary.waterside',
    ('Apex', 'Sheaves'): 'boom.sheave.apex',
}
ROW_ANCHOR = {33: 'trolley.frame', 37: 'trolley.frame', 68: 'trolley.rail.long-rail', 69: 'trolley.rail.boom', 97: 'trolley.rail.boom',
              99: 'headblock.sheave-box.b', 100: 'headblock.sheave-box.a', 101: 'headblock.sheave-box.a',
              116: 'hoist.drive.motor.a', 189: 'boom-hoist.emergency.brake.main', 193: 'machinery-house.disc-brake-hpu',
              291: 'gantry.buffers.4', 388: 'boom.main.girder'}
for i in range(8):
    ROW_ANCHOR[242 + i] = GANTRY_LS[i]   # LS motor brake 9-16 on its drive unit
    ROW_ANCHOR[272 + i] = GANTRY_SS[i]   # SS motor brake 1-8
def anchor_for(x):
    a = ROW_ANCHOR.get(x['orig']) or SUB_ANCHOR.get((x['major'], x['sub'])) or SUB_ANCHOR.get((x['major'], '*'))
    assert a and a in NODES, (x['orig'], x['major'], x['sub'], a)
    return a

# The new meshes represent the original workbook positions. Keep their existing row keys and history.
MODEL_PARTS = {
    68: 'trolley.rail.long-rail.right',
    70: 'trolley.rail.short-rail.left', 71: 'trolley.rail.short-rail.right',
    99: 'headblock.twistlocks.2', 100: 'headblock.twistlocks.3', 101: 'headblock.twistlocks.4',
    328: 'reeving.tls-cylinder.snag-manifold', 329: 'reeving.tls-cylinder.check-valve-manifold',
    **{341 + i: 'hoist.loadcell.%d' % i for i in range(1, 5)},
}
assert all(NODES[key]['kind'] == 'position' for key in MODEL_PARTS.values())
assert len(MODEL_PARTS) == len(set(MODEL_PARTS.values()))

for k in MAP.values(): assert k in NODES or k in OLD, k
assert len(set(MAP.values())) == len(MAP), 'a part is mapped twice'

# ------------------------------------------------------------------------------------------------ items
names = {}
for x in rows: names.setdefault(x['name'].lower(), []).append(x)
items, seen = [], set()
def src_list(x): return 'User QC component list 20 Nov 2026 (corrected copy row %d, original row %d)' % (x['row'], x['orig'])
for x in rows:
    dup = len(names[x['name'].lower()]) > 1
    pos_name = x['name'] + (' (%s > %s)' % (x['major'], x['sub']) if dup else '')  # generic names (Motor heater, E-brake 2) carry their assembly
    base = {'name': x['name'], 'posName': pos_name if pos_name != x['name'] else None, 'excelName': x['name'], 'subgroupId': x['sid'], 'excel': True,
            'major': x['yellow'], 'tag': x['tag'], 'listRow': x['row'], 'origRow': x['orig'], 'path': [x['mech'], x['major'], x['sub']]}
    key = MAP.get(x['orig'])
    if key:
        old = OLD.get(key)
        if old:
            it = {**old, **base, 'origin': 'list', 'anchorKey': None}
        else:  # a model node that was a system part
            n = NODES[key]
            it = {'key': key, **base, 'origin': 'list', 'excelRow': None, 'manualRef': None, 'location': None, 'code': n['classification']['sub'], 'binding': 'existing',
                  'note': None, 'positionKind': n['positionKind'], 'uom': n['uom'], 'category': n['category'], 'modelOnly': True, 'anchorKey': None,
                  'source': '; '.join((s.get('drawing') or '') + (' p' + str(s['pdfPage']) if s.get('pdfPage') else '') for s in n['provenance']['sources'])}
        it['source'] = src_list(x) + ('; ' + it['source'] if it.get('source') else '')
    else:
        a = anchor_for(x)
        key = 'list.%s.%s.%s' % (gid_of[(x['mech'], x['major'])][2:], slug(x['sub']), slug(x['name']))
        if key in seen: key += '.' + str(x['orig'])
        an = NODES[a]
        it = {'key': key, **base, 'origin': 'list', 'excelRow': None, 'manualRef': None, 'location': 'shown at: ' + (OLD[a]['name'] if a in OLD else an['label']),
              'code': (OLD[a]['code'] if a in OLD and OLD[a].get('code') else an['classification']['sub']), 'binding': 'list', 'anchorKey': a,
              'note': 'List item without its own model part; the 3D view shows its unit.', 'positionKind': 'serialized', 'uom': 'ea', 'category': 'component',
              'source': src_list(x) + '; shown at ' + a}
    location_suffix = re.search(r'\(([^)]*)\)$', x['name']) if has_catenary_locations and 360 <= x['orig'] <= 383 else None
    if location_suffix:  # U1-C83: catenary sheaves / wheels / bearings: location from the Catenery tab (the name's parenthesis)
        unit = {360: 'back reach', 362: 'boom end', 364: 'front catenary trolley', 366: 'rear catenary trolley'}.get(x['orig'] - x['orig'] % 2) if x['orig'] < 368 else \
            ('front catenary trolley' if x['orig'] < 376 else 'rear catenary trolley')
        it['location'] = unit + ', ' + location_suffix.group(1)
    model_part = MODEL_PARTS.get(x['orig'])
    if model_part:
        n = NODES[model_part]
        sources = '; '.join(f"{ref['drawing']} p{ref['pdfPage']}" for ref in n['provenance']['sources'])
        it.update(modelPartKey=model_part, anchorKey=None, location=n['label'],
                  note=n['qualifier'], source=src_list(x) + '; ' + sources)
    elif x['orig'] in (67, 98):
        n = NODES[it['key']]
        ref = n['provenance']['sources'][0]
        it.update(location=n['label'], note=ref['note'],
                  source=src_list(x) + f"; {ref['drawing']} p{ref['pdfPage']}")
    assert key not in seen, key
    seen.add(key)
    items.append(it)

# ------------------------------------------------------------------------------------------------ parts that are not in the list
# Filed under the major assembly they belong to ("not in the list" sub assemblies, shown when the tick is off), else under the
# mechanism's "Other parts" group; the approved-mechanism system groups stay as their own groups.
G = lambda mech, major: gid_of[(mech, major)]
TR_, MH_, GT_, BA_ = 'Trolley', 'M House (Machinery House)', 'Gantry', 'Boom & Apex'
def extra_group(mech_id, name):
    gid = 'gx-' + mech_id[2:]
    if not any(g['id'] == gid for g in groups):
        groups.append({'id': gid, 'mechanismId': mech_id, 'name': name, 'excel': False, 'order': len(groups), 'mainCode': None})
    return gid
OLD_SUB_TO_GROUP = {
    'tr-sheaves': G(TR_, 'Trolley'), 'tr-wheels': G(TR_, 'Trolley'), 'tr-bearings': G(TR_, 'Trolley'), 'tr-frame': G(TR_, 'Trolley'),
    'tr-limits': G(TR_, 'Trolley'), 'sys-021': G(TR_, 'Trolley'), 'sys-023': G(TR_, 'Trolley'), 'tr-drive': G(MH_, 'Trolley Drive'),
    'tr-cabin': G(TR_, 'Operator Cabin'), 'mh-sheaves': G(TR_, 'Trolley'), 'mh-drive': G(MH_, 'Hoist Drive'), 'mh-limits': G(MH_, 'Hoist Drive'),
    'sys-012': G(MH_, 'Hoist Drive'), 'mh-scr': G(TR_, 'SCR (Spreader Cable Reel)'), 'mh-load': G(TR_, 'Load Handling'), 'sys-013': G(BA_, 'Boom'),
    'ca-sheaves': G(BA_, 'Catenary System'), 'ca-front': G(BA_, 'Catenary System'), 'ca-rear': G(BA_, 'Catenary System'), 'ca-rope': G(BA_, 'Catenary System'),
    'gt-ss-brake': G(GT_, 'Gantry Bogies SS (Seaside)'), 'gt-ls-brake': G(GT_, 'Gantry Bogies LS (Landside)'), 'gt-gcr': G(GT_, 'HV Cable Reel'),
    'bm-hoist': G(MH_, 'Boom Drive'), 'bm-limits': G(MH_, 'Boom Drive'), 'bm-girder': G(BA_, 'Boom'), 'bm-collision': G(BA_, 'Boom'),
    'br-skew': G(BA_, 'TLS System (Trim/List/Skew)'), 'br-antisnag': G(BA_, 'Boom'), 'ap-safety': G(BA_, 'Apex'), 'ap-other': G(BA_, 'Apex'),
    'ap-structure': G(BA_, 'Apex'), 'ap-stowage': G(BA_, 'Apex'),
    'gt-buffers': 'GANTRY_SIDE', 'sys-041': 'GANTRY_SIDE', 'gt-stowage': extra_group('m-gantry', 'Other gantry parts'),
    'gt-interlocks': 'gx-gantry', 'gt-mcab': 'gx-gantry', 'br-platforms': extra_group('m-boom-apex', 'Other boom & apex parts'),
    'ot-hydraulic': extra_group('m-mhouse', 'Other machinery-house parts'), 'ot-oil': 'gx-mhouse',
}
KEY_TO_GROUP = {'trolley.rail.girder': G(TR_, 'Trolley Rail System'), 'trolley.rail.boom': G(TR_, 'Trolley Rail System'),
                'reeving.sheave.boom-tip': G(BA_, 'Boom'), 'reeving.sheave.girder-tail': G(BA_, 'TLS System (Trim/List/Skew)'),
                'reeving.anti-snag-tls.device': G(BA_, 'TLS System (Trim/List/Skew)'), 'trolley.tension.main': G(BA_, 'Boom'),
                'auxiliary.apex.aircraft-light': G(BA_, 'Apex'), 'auxiliary.apex.anemometer': G(BA_, 'Apex'), 'boom.latch.hook-thruster': G(BA_, 'Apex'),
                'hoist.drive.reducer.main': G(MH_, 'Hoist Drive'), 'machinery-house.service-crane': G(MH_, 'Service Crane'),
                'access.elevator.mast': G(GT_, 'Elevator'), 'electrical.hv.main-transformer': G(MH_, 'Transformers'),
                'electrical.hv.aux-transformer': G(MH_, 'Transformers'), 'gantry.cable-reel.coupling': G(GT_, 'HV Cable Reel')}
# approved-mechanism system groups (not in the list): one mechanism of their own
sys_mech = {'id': 'm-systems', 'name': 'Electrical & auxiliary systems', 'excel': False, 'order': len(mechs)}
mechs.append(sys_mech)
for g in c70['groups']:
    if g['id'].startswith('sys-'):
        groups.append({'id': g['id'], 'mechanismId': 'm-systems', 'name': g['name'], 'excel': False, 'order': len(groups), 'mainCode': g.get('mainCode')})
extra_sub = {}
def extra_sub_for(old_sid, group_id):
    """List assemblies get one 'Other parts (not in the list)' sub assembly; extra groups keep the earlier sub-assembly names."""
    k = group_id if group_id.startswith('g-') else (old_sid, group_id)
    if k not in extra_sub:
        os_ = OLD_SUB[old_sid] if old_sid in OLD_SUB else {'name': None, 'origin': 'system', 'code': None}
        if group_id.startswith('g-'):
            sid, nm, code = 'x-' + group_id[2:], 'Other parts (not in the list)', None
        else:
            sid, nm, code = 'x-%s-%s' % (old_sid, group_id[3:]), os_['name'] or old_sid, os_.get('code')
        subgroups.append({'id': sid, 'groupId': group_id, 'name': nm, 'excel': False, 'origin': 'not-in-list', 'code': code})
        extra_sub[k] = sid
    return extra_sub[k]
def place(key, old_sid):
    """Sub group for a part that is not in the list."""
    if key in KEY_TO_GROUP: return extra_sub_for(old_sid, KEY_TO_GROUP[key])
    if old_sid in OLD_SUB and OLD_SUB[old_sid]['groupId'].startswith('sys-'):
        if not any(s['id'] == old_sid for s in subgroups):
            os_ = OLD_SUB[old_sid]; subgroups.append({**os_, 'excel': False})
        return old_sid
    gid = KEY_TO_GROUP.get(key) or OLD_SUB_TO_GROUP.get(old_sid) or 'gx-mhouse'
    if gid == 'GANTRY_SIDE':
        side = 'ws' if ('.ws-' in key or key.endswith(('.1', '.2')) and key.startswith('gantry.buffer')) else 'ls'
        if 'portal' in key or not re.search(r'\.(ws|ls)-', key) and not key.startswith('gantry.buffer'):
            gid = extra_group('m-gantry', 'Other gantry parts')
        else:
            gid = G(GT_, 'Gantry Bogies SS (Seaside)' if side == 'ws' else 'Gantry Bogies LS (Landside)')
    return extra_sub_for(old_sid, gid)

listed = {i['key'] for i in items}
for k, old in OLD.items():
    if k in listed: continue
    it = {**old, 'excel': False, 'major': False, 'tag': None, 'listRow': None, 'origRow': None, 'path': None, 'posName': None, 'anchorKey': None,
          'origin': old['origin'] if old['origin'] != 'excel' else 'workbook-c70'}
    it['subgroupId'] = place(k, old['subgroupId'])
    if old['origin'] == 'excel': it['note'] = ((old.get('note') or '') + ' Tracked in the C70 workbook; not in the 20 Nov 2026 list.').strip()
    items.append(it)
# system placement for model nodes without an item
by_key = {}
sp = c70['systemPlacement']
for n in manifest['nodes']:
    k = n['key']
    if n['kind'] != 'position' or k in listed or k in OLD or k in MODEL_PARTS.values(): continue
    old_sid = sp['byKey'].get(k) or sp['byCode'].get(n['classification'].get('sub')) or 'sys-171'
    by_key[k] = place(k, old_sid)
by_code = {c: place('', s) if not OLD_SUB[s]['groupId'].startswith('sys-') else place('', s) for c, s in sp['byCode'].items()}
if not any(s['id'] == 'sys-171' for s in subgroups): place('', 'sys-171')

# order: list items first in list order, then the rest
used_groups = {s['groupId'] for s in subgroups}
groups = [g for g in groups if g['id'] in used_groups]
for i, g in enumerate(sorted(groups, key=lambda g: ([m['id'] for m in mechs].index(g['mechanismId']), not g['excel'], g['order']))): g['order'] = i
groups.sort(key=lambda g: g['order'])
subgroups.sort(key=lambda s: ([g['id'] for g in groups].index(s['groupId']), not s['excel']))

counts = {'listRows': len(rows), 'listItems': sum(1 for i in items if i['excel']), 'major': sum(1 for i in items if i.get('major')),
          'oilChange': sum(1 for i in items if i.get('tag') == 'Oil change'), 'listOnExistingParts': sum(1 for i in items if i['excel'] and (i['binding'] != 'list' or i.get('modelPartKey'))),
          'listWithoutOwnModelPart': sum(1 for i in items if i['binding'] == 'list' and not i.get('modelPartKey')), 'notInList': sum(1 for i in items if not i['excel']),
          'systemNodesPlaced': len(by_key), 'mechanisms': len(mechs), 'groups': len(groups), 'subgroups': len(subgroups)}
assert counts['listItems'] == 400 and counts['major'] == 118 and counts['oilChange'] == 11, counts
doc = {'schemaVersion': 2, 'change': 'U1-C80', 'decision': 'D-230', 'generatedBy': 'tools/u1/import_qc_list_c80.py',
       'appliesTo': c70['appliesTo'],
       'source': {'file': LIST.relative_to(ROOT).as_posix(), 'sha256': hashlib.sha256(LIST.read_bytes()).hexdigest(),
                  'userFile': 'documents/QC Major Components Update 20_11_2026.xlsx', 'sheet': 'QC', 'rows': len(rows),
                  'basis': 'assets/reference/qc-component-hierarchy-c70.json', 'modelManifest': MANIFEST.relative_to(ROOT).as_posix()},
       'orientation': {**c70['orientation'], 'numbering': 'No. 1 / 01 at the gate house end (-Z); trolley wheels, bearings, trolley sheaves, hoist sheave pairs, headblock sheaves and catenary wheels 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT; hoist sheave (i) on the gate house side of its pair; catenary sheave 1 on the gate house side, 2 on the SAGT side of each catenary trolley, the back reach and the boom end'},
       'mechanisms': mechs, 'groups': groups, 'subgroups': subgroups, 'items': items,
       'systemPlacement': {'byCode': by_code, 'byKey': by_key}, 'counts': counts}
OUT_JSON.write_text(json.dumps(doc, indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
js = {k: doc[k] for k in ('change', 'appliesTo', 'source', 'orientation', 'mechanisms', 'groups', 'subgroups', 'items', 'systemPlacement', 'counts')}
OUT_JS.write_text('/* GENERATED by tools/u1/import_qc_list_c80.py from assets/reference/qc-component-hierarchy.json (U1-C80, D-230). Do not edit. */\n'
                  + 'window.EQ = window.EQ || {};\nEQ.qcHierarchy = ' + json.dumps(js, indent=1, ensure_ascii=False) + ';\n', encoding='utf-8')
print(json.dumps(counts))
