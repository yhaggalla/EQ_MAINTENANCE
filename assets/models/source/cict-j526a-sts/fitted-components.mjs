// U1-C72: workbook identities refer to fitted assemblies, not a second set of display proxies.
// Keep corrections separate from the read-only workbook import so an import cannot undo placement fixes.
export function fitComponents({ S, kit, THREE, P, components, context: C }) {
  const { cyl, sheave, box, tube } = kit;
  const byKey = new Map(components.map(c => [c.key, c])), special = new Set(), edits = new Map();
  const source = (drawing, note) => ({ drawing, pdfPage: 1, note: (/^U1-C\d+/.test(note) ? '' : 'U1-C72: ') + note }); // U1-C83: later notes carry their own change id
  const tr = p => new THREE.Matrix4().makeTranslation(...p);
  const metadata = (key, drawing, note, prov = 'approximate-location') => {
    const c = byKey.get(key); if (!c) throw Error('Missing component ' + key);
    return { ...c, prov, sources: [...c.sources, source(drawing, note)] };
  };
  const instances = (name, parentKey, list, draw) => {
    for (const c of list) special.add(c.key);
    S.instanced(name, { parentKey, modes: ['overall', 'technical'] }, draw, list);
  };
  const trolley = [];
  // U1-C81 (user's labelled model screenshot on the Hoist Sheaves tab, 20 Nov 2026): one sheave pair per corner, 01 landside gate house,
  // 02 seaside gate house, 03 seaside SAGT, 04 landside SAGT; (i) is the sheave of the pair nearer the gate house end (-Z), (ii) the one
  // nearer the SAGT end. The eight sheave positions are unchanged; only their numbering moves. (C80 had 01/04 GH, 02/03 SAGT, (i) landside.)
  for (let n = 1; n <= 4; n++) {
    const land = n === 1 || n === 4, s = n <= 2 ? -1 : 1, x = land ? C.XT - C.SO : C.XT + C.SO, lanes = land ? C.LANE_LS : C.LANE_WS;
    // lane 1 is the outer sheave of a pair (larger |z|): at the gate house end that is the gate-house-side one
    for (const [suffix, lane] of [['i', s < 0 ? 1 : 0], ['ii', s < 0 ? 0 : 1]])
      trolley.push({ ...metadata(`trolley.hoist-sheave.${n}-${suffix}`, 'J526A0200', 'Owns one of the eight existing dia 1000 sheaves on four shafts; no duplicate proxy. Shaft height scaled; workbook numbering retained.', 'drawing-derived'),
        matrix: tr([x, C.yTSh, s * (C.ZH + lanes[lane])]) });
  }
  instances('trolley.hoist-sheaves.instanced', 'container.trolley', trolley,
    g => g.add('steel', ...sheave([0, 0, 0], 'z', P('trolleyMainSheaveDia'), .07, 28)));
  // U1-C82 (user, 20 Nov 2026: swap 2 and 4): 01 landside gate house, 02 seaside gate house, 03 seaside SAGT, 04 landside SAGT, the same
  // corner order as the trolley (x -1 = landside, z -1 = gate house). C80 had 02 land SAGT and 04 sea GH.
  const headblock = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z], i) => ({
    ...metadata('headblock.hoist-sheave.' + (i + 1), 'J526A1200', 'Owns one existing dia 1000 sheave; 1010 pitch, 970 above base, two sheaves per box; no duplicate proxy.', 'drawing-derived'),
    matrix: tr([C.XT + x * C.HSP, C.yHS, z * C.span])
  }));
  instances('headblock.hoist-sheaves.instanced', 'container.headblock-spreader', headblock,
    g => g.add('steel', ...sheave([0, 0, 0], 'z', P('headblockSheaveDia'), .1, 28)));

  // U1-C83 (user's Catenery tab, 20 Nov 2026; top = gate house end, left = land side): each catenary trolley has Wheel 1 land GH,
  // 2 sea GH, 3 sea SAGT, 4 land SAGT and Sheave 1 (gate house side), Sheave 2 (SAGT side). The keyed wheels and sheaves now own the
  // wheels and rope sheaves of the drawn catenary trolleys (J526A220400 / 220500: wheel J526A220401 dia 320 at 1050 pitch on the
  // 6300 gauge rails; sheave J526A220403 dia 516 on the 1500 catenary rope lanes); they were technical-mode proxies beside them.
  // Wheel bearings sit on the outboard axle end of their wheel. Names follow the tab; keys are unchanged.
  const CAT_CORNER = [['land side, gate house end', -1, -1], ['sea side, gate house end', 1, -1], ['sea side, SAGT end', 1, 1], ['land side, SAGT end', -1, 1]];
  const rCW = P('catenaryWheelDia') / 2, pwC = P('catenaryWheelPitch') / 2, ZCAT = P('catenaryRopeLaneZ');
  const yCSC = C.RT + 0.3 + P('catenarySheaveDia') / 2; // catenary trolley sheave centre, as build.mjs
  const catWheels = [], catSheaves = [], catBearings = []; // bearings are moved once move() is defined below
  for (const [side, Side, xc, firstSheave] of [['front', 'Front', P('catenaryWatersideX'), 5], ['rear', 'Rear', P('catenaryLandsideX'), 7]]) {
    const dwg = side === 'front' ? 'J526A220500' : 'J526A220400';
    CAT_CORNER.forEach(([where, dx, dz], i) => {
      const n = i + 1, x = xc + dx * pwC, z = dz * C.ZG;
      catWheels.push({ ...metadata(`trolley.catenary-${side}.wheel.${n}`, dwg, 'U1-C83: owns one of the four drawn wheels (dia 320, 1050 pitch) on the trolley rail; no duplicate proxy. Numbering from the user\'s Catenery tab.', 'drawing-derived'),
        label: `${Side} Catenary Wheel ${n} (${where})`, matrix: tr([x, C.RT + rCW, z]) });
      catBearings.push([`trolley.catenary-${side}.bearing.${n}`, [x, C.RT + rCW, dz * (C.ZG + 0.12)], dwg, 'U1-C83: on the outboard axle end of its wheel (Catenery tab numbering); bearing envelope approximate.',
        { label: `${Side} Catenary Wheel Bearing ${n} (${where})` }]);
    });
    [['gate house side', -1], ['SAGT side', 1]].forEach(([where, dz], i) => catSheaves.push({
      ...metadata(`reeving.catenary-sheave.${firstSheave + i}`, dwg, 'U1-C83: owns one of the two drawn catenary rope sheaves (dia 516) on the 1500 rope lane; no duplicate proxy. Numbering from the user\'s Catenery tab.', 'drawing-derived'),
      label: `${Side} Catenary Sheave ${i + 1} (${where})`, matrix: tr([xc, yCSC, dz * ZCAT]) }));
  }
  instances('trolley.catenary-wheels.instanced', 'container.trolley-runway', catWheels,
    g => g.add('steel', cyl([0, 0, 0], 'z', rCW, .09, 18), cyl([0, 0, 0], 'z', .05, .3, 8)));
  instances('reeving.catenary-trolley-sheaves.instanced', 'container.trolley-runway', catSheaves,
    g => g.add('steel', ...sheave([0, 0, 0], 'z', P('catenarySheaveDia'), .08, 20)));
  const buffers = C.corners.map((c, i) => ({
    ...metadata('gantry.buffers.' + (i + 1), 'J526A0600', 'Buffer replaces the old bogie buffer solid; centre 1310 above rail, mounted to the outer equalizer. Envelope simplified.', 'drawing-derived'),
    matrix: tr([c.X0, 1.31, c.Zc + c.s * 5.275])
  }));
  instances('gantry.buffers.instanced', 'container.gantry', buffers,
    g => g.add('machinery', cyl([0, 0, 0], 'z', .14, .65, 16), cyl([0, 0, 0], 'z', .18, .06, 16)));

  // The workbook lists interchangeable attachments. It does not establish that they are fitted or stored here.
  const optional = ['spreader.over-height-adapter', 'spreader.hook-beam', 'spreader.hook-beam.hook'].map(key => {
    special.add(key); const c = byKey.get(key);
    return { ...c, modes: [], qualifier: 'Optional attachment; not fitted in this displayed spreader arrangement. Its records remain available.',
      matrix: new THREE.Matrix4().compose(new THREE.Vector3(...c.shape.c), new THREE.Quaternion(...c.shape.q).normalize(), new THREE.Vector3(...c.shape.s)) };
  });
  S.instanced('reference.unfitted-attachments.instanced', { parentKey: 'container.headblock-spreader', modes: [] },
    g => g.add('refPart', box([0, 0, 0], [1, 1, 1])), optional);

  // The assembly bounds include the hanging cable. Use the actual reel datum, not the bounds centre.
  const xR = C.XT + P('spreaderCableReelX'), yR = C.RT - P('spreaderCableReelCentreBelowRail');
  const key = 'trolley.spreader-cable'; special.add(key);
  S.position(key, { ...metadata(key, 'Cavotec SC-121216-ME2a', 'Wound cable and descending run share the existing reel datum; the floating duplicate disc is removed.'), modes: ['overall', 'technical'] },
    g => g.add('rope', cyl([xR, yR, 0], 'z', .62, .04, 24), tube([xR - .62, yR, 0], [C.XT, C.yHB0 + 1.05, 0], .035, 8)));
  const move = (key, c, drawing, note, extra = {}) => edits.set(key, { ...metadata(key, drawing, note), ...extra, shape: { ...byKey.get(key).shape, c, ...extra.shape } });
  catBearings.forEach(a => move(...a));
  // U1-C83: the other catenary sheaves take the same naming (1 = gate house side, LHS in the list; 2 = SAGT side, RHS); keys and places unchanged.
  for (const [n, name] of [[1, 'Back Reach Catenary Sheave 1 (gate house side)'], [2, 'Back Reach Catenary Sheave 2 (SAGT side)'], [3, 'Boom End Catenary Sheave 1 (gate house side)'], [4, 'Boom End Catenary Sheave 2 (SAGT side)']])
    edits.set('reeving.catenary-sheave.' + n, { ...metadata('reeving.catenary-sheave.' + n, 'QC component list 20 Nov 2026', 'U1-C83: named as the Catenery tab numbering (1 = gate house side).'), label: name });
  move('trolley.spreader-cable-reel.main-reducer-bearing', [xR, yR, -.58], 'J526A0200', 'Bearing on the reel drive, using its centre datum; detailed bearing envelope approximate.');
  move('trolley.spreader-cable-reel.pre-reducer-bearing', [xR, yR, -.86], 'J526A0200', 'Bearing on the reel drive, using its centre datum; detailed bearing envelope approximate.');
  move('trolley.spreader-cable-reel.bollard-damper', [xR - .57, yR - .72, 0], 'J526A0200', 'Damper on the descending cable below the reel; location/envelope approximate.');
  for (let i = 1; i <= 4; i++) move('trolley.rope-clamp.' + i,
    [C.XT + (i <= 2 ? -P('trolleyEqualizerSheaveXLandside') : P('trolleyEqualizerSheaveXWaterside')), C.RT + P('trolleyRopeAboveRail'), (i % 2 ? -1 : 1) * P('trolleyRopeLaneZ')],
    'J526A2100', 'Clamp aligned with the trolley rope at the equalizer, rather than hovering above it; envelope simplified.');
  for (let i = 1; i <= 2; i++) {
    // Repair-U2ae (D-538, Option A): the rails run on the inner bottom brackets, so the switch bases sit on the girder box tops beside the
    // open trolley passage (they stood on the v3 box over the rail).
    move('trolley.limit.boom-end-lever-switches.' + i, [74.3, C.G_TOP + .125, (i === 1 ? -1 : 1) * (C.ZBI + .13)], 'J526A0200', 'Switch base seated on the boom girder box top beside the trolley passage (Repair-U2ae, Option A); exact switch location approximate.');
    // Repair-U2ae2 (D-548): on the rail support beam beside the rail (between the rail clips and the inner web), facing the trolley
    // passage at the rail; it sat on the box top 1.25 m above the rail since Option A.
    move('trolley.limit.proximity-switches.' + i, [i === 1 ? 69.9 : 72.9, C.RT - P('trolleyRailHeight') - P('trolleyRailPadThickness') + .06, -3.40], 'J526A0200', 'Proximity sensor seated on the rail support beam beside the running rail, between the rail clips and the inner girder web (Repair-U2ae2); exact location approximate.');
    const s = i === 1 ? -1 : 1;
    move('boom.collision.trip-wires.' + i, [(C.tripX0 + C.tripX1) / 2, C.G_BOT - .4, s * C.tripZ], 'J526A6300', '69600 support spacing; 1800 outboard of the girder outer face, 400 below the girder underside. Longitudinal datum estimated; dia 5 wire exaggerated to dia 20 for visibility.',
      { shape: { s: [.02, P('collisionWireSpan'), .02] } });
    move('boom.collision.switches.' + i, [C.tripX0, C.G_TOP + .43, s * (C.ZBO + .05)], 'J526A6300', 'Switch on the rear support upright at the girder outer face (Repair-U2ae: box outer face moved with Option A); not at an unsupported cable end. Small envelope simplified.');
  }
  // Repair-U2ae (D-543, Q9 / Q11, user "Accept all"): one buffer limit switch per rail (ZPMC manual 1.3.4.2 Fig.1-36: two per crane). Switch 1
  // moves from the seaside B end to the landside B end (list row 249, Gantry Bogies LS) and switch 2 stays at the seaside A end (row 253);
  // the labels follow the positions (v3 labelled the B-end switch WS-A and the A-end switch WS-B). Keys unchanged.
  // Switch 1 also takes the 03_12 list's sub code of row 249 (041, Gantry Bogies LS > Gantry buffer); it was unbound in v3.
  for (const [i, x, s, label, extra] of [[1, C.corners[2].X0 - .30, -1, 'Buffer limit switch - LS-B', { sub: '041', classificationNote: 'Repair-U2ae (D-543): 041 as the 03_12 QC list row 249 (Gantry Bogies LS > Gantry buffer); was 051' }], [2, C.corners[0].X0 + .30, 1, 'Buffer limit switch - WS-A', {}]]) {
    move('gantry.buffer.limit-switches.' + i, [x, 1.75, s * (C.ZB + 4.65)], 'J526A0600', `Repair-U2ae: ${label.slice(-4)} end, on the outer face of the outer equalizer with its base on the frame; exact location approximate (ZPMC manual Fig.1-36).`, { label, ...extra });
  }
  // U1-C81: the user's location tabs (20 Nov 2026, adjusted) number trolley wheels, bearings, trolley sheaves and catenary wheels round the
  // trolley: 1 landside gate house, 2 seaside gate house, 3 seaside SAGT, 4 landside SAGT. That is the C70 order of the wheel bearings and
  // catenary wheels / bearings, so the C80 position swap is withdrawn and they keep their C70 positions.
  // Trolley sheaves 1-4 sit on the trolley corners (Trolley Wheel & Sheaves tab), at the trolley-rope lanes beside the rope clamps, in the
  // same order. C70 drew them at the girder tail / boom tip.
  for (let i = 1; i <= 4; i++) {
    const land = i === 1 || i === 4, x = C.XT + (land ? -P('trolleyEqualizerSheaveXLandside') + 0.45 : P('trolleyEqualizerSheaveXWaterside') - 0.45);
    move('reeving.trolley-sheave.' + i, [x, C.RT + P('trolleyRopeAboveRail'), (i <= 2 ? -1 : 1) * P('trolleyRopeLaneZ')], 'QC component list 20 Nov 2026',
      'U1-C81: on the trolley corner at the trolley-rope lane (user location tab: 1 land GH, 2 sea GH, 3 sea SAGT, 4 land SAGT); exact sheave seat and envelope approximate.', { parentKey: 'container.trolley' });
  }
  // The extended-end stroke switches rested on the C70 tail trolley sheaves moved above; seat them on top of their cylinder's extended end.
  for (const i of [3, 4]) { const k = 'reeving.trolley-tension.proximity-switches.' + i, c0 = byKey.get(k).shape.c, cy = byKey.get('reeving.trolley-tension.cylinder.' + (i - 2)).shape;
    move(k, [c0[0] - 0.1, cy.c[1] + cy.s[0] / 2 + 0.035, c0[2]], 'J526A2100', 'U1-C80: seated on its tension cylinder (it rested on a trolley sheave proxy that moved to the trolley); location approximate.'); }
  C.corners.forEach((c, i) => move('gantry.obstacle-sensors.' + (i + 1), [c.X0 + .36, .55, c.Zc + c.s * 4.55], 'J526A0600', 'Obstacle sensor fixed to the outer sub-bogie side plate; envelope and location approximate.'));
  move('auxiliary.jib-cranes.1', [73.9, C.G_TOP + .9, C.ZBX], 'J526A0100', 'Mast base seated on the boom girder box top (Repair-U2ae: box centre moved outboard with Option A); small jib envelope/location remain approximate.');
  move('auxiliary.jib-cranes.2', [C.XMAST + C.APW - .4, C.yAP + .8, C.APZ - .4], 'J526A5000', 'Mast base seated on the apex platform; parent corrected to A-frame; envelope/location approximate.', { parentKey: 'container.a-frame' });
  move('auxiliary.obstruction-lights.1', [C.XTIP - .85, C.G_TOP + .175, C.ZBX], 'J526A0100', 'Light base seated on the boom-end girder box top (Repair-U2ae: on the box, clear of the boom-tip sheaves); exact mounting detail approximate.');
  move('auxiliary.obstruction-lights.2', [C.XTAIL + .3, C.G_TOP + .175, 0], 'J526A0100', 'Light base seated on the rear end diaphragm; parent corrected to girder.', { parentKey: 'container.girder' });
  const zR = -(C.ZL + P('cableReelOffsetFromLeg')), gY = P('cableReelCentreHeight');
  const xReel = P('cableReelPlaneFromRail'); // U1-C76 (D4): accessories follow the reel plane (was X = 1.0)
  move('gantry.cable-reel.coupling', [xReel + .48, gY, zR], 'J526A00', 'Coupling meets the reel shaft at its centre; envelope approximate.');
  move('gantry.cable-reel.slip-rings', [xReel - .9, gY, zR], 'J526A00', 'Slip-ring assembly seated on the inboard shaft; envelope approximate.');
  // These are rectangular housings, not elliptical discs. Their back faces meet the sill/leg faces.
  const housings = [['gantry.rail-brake-hpu', [.955, 4.1, -6]], ['gantry.ground-control-station', [-28.89, 7.2, -10.85]]].map(([key, c]) => {
    special.add(key); const part = metadata(key, 'J526A0100', 'Housing attached to the adjacent sill/leg face; mounting position and envelope approximate.');
    return { ...part, matrix: new THREE.Matrix4().compose(new THREE.Vector3(...c), new THREE.Quaternion(), new THREE.Vector3(...part.shape.s)) };
  });
  S.instanced('gantry.mounted-housings.instanced', { parentKey: 'container.portal', modes: ['technical'] },
    g => g.add('refPart', box([0, 0, 0], [1, 1, 1])), housings);
  C.cabAccessSwitches.forEach((c,i)=>move('cabin.access-gate.switches.'+(i+1),c,'J526A3100','C74: mounted on the side-door jamb, replacing an unsupported proxy outside the cab; switch dimensions/location approximate.'));
  return { special, correct: c => edits.get(c.key) || c };
}
