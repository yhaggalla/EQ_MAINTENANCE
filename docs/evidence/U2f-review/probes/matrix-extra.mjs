// Review-only API approval matrix for Repair-U2f (U2-C06). Writes nothing in the repository except the evidence JSON path given.
import fs from 'node:fs';
import path from 'node:path';
import { startEnv, colomboToday, png } from './env.mjs';

const OUT = process.argv[2];
const R = { started: new Date().toISOString(), checks: [], matrix: [], notes: [], cleanup: null };
const check = (id, pass, details) => { R.checks.push({ id, pass: !!pass, details }); console.log((pass ? 'PASS ' : 'FAIL ') + id + (pass ? '' : ' ' + JSON.stringify(details).slice(0, 400))); return !!pass; };
const row = (action, cells) => { R.matrix.push({ action, ...cells }); };
const E = 'eq-maintenance:eq-team', F = 'eq-maintenance:fac-team', A = 'eq-maintenance:admin', M = 'eq-maintenance:management';
const people = [['admin', [A]], ['eqUser', [E]], ['eqHead', [E]], ['facUser', [F]], ['facHead', [E, F]], ['hod', [E]], ['mgmt', [M]], ['eqNone', [E]], ['eqUser2', [E]]];
const enc = (s) => encodeURIComponent(s);
const hdr = (reason) => ({ headers: { 'X-Eq-Approval-Reason': enc(reason) } });
const st = (r) => r.status;
const code = (r) => r.body?.code ?? null;
let env;
try {
  env = await startEnv({ tag: 'Matrix', portalPort: 5491, hostPort: 5492, people });
  const { api, need, sql } = env;
  env.cli('seed-fixtures');
  const preview = await need('admin', 'POST', '/admin/fac/import/preview', { source: 'bundled' });
  await need('admin', 'POST', '/admin/fac/import/confirm', { source: 'bundled', previewHash: preview.previewHash, resolutions: [] });
  const hier = await need('admin', 'GET', '/admin/access/hierarchy');
  const prof = Object.fromEntries(hier.items.map((i) => [i.userName, i]));
  const assign = async (name, section, level, actor = 'admin') => { const p = prof[name]; const r = await api(actor, 'PUT', `/admin/access/hierarchy/${p.profileId}`, { section, level, version: p.version, reason: 'Review assignment' }); if (r.status === 200) p.version = r.body.version; return r; };
  for (const [n, s, l] of [['eqUser', 'EQ', 'user'], ['eqUser2', 'EQ', 'user'], ['eqHead', 'EQ', 'sectionHead'], ['facUser', 'FAC', 'user'], ['facHead', 'FAC', 'sectionHead'], ['hod', 'EQ', 'hod']]) check(`assign ${n} ${s}/${l}`, st(await assign(n, s, l)) === 200);
  check('H1 second EQ Section Head refused (slot taken)', code(await assign('eqNone', 'EQ', 'sectionHead')) === 'hierarchy_slot_taken');
  check('H2 second HOD refused', code(await assign('eqNone', 'FAC', 'hod')) === 'hierarchy_slot_taken');
  check('H3 Management cannot hold HOD', st(await assign('mgmt', 'EQ', 'hod')) === 422);
  check('H4 non-Admin cannot assign', st(await assign('eqUser', 'EQ', 'user', 'eqHead')) === 403);
  const access = await need('admin', 'GET', '/admin/access');
  await need('admin', 'PUT', '/admin/access', { version: access.version, changes: [{ roleCode: F, featureKey: 'fac.masterList.manage', isOn: true }], reason: 'Review: FAC master list manage for FAC Team' });
  const sess = await need('eqHead', 'GET', '/session');
  check('S1 session exposes engineering section/level', sess.engineering?.section === 'EQ' && sess.engineering?.level === 'sectionHead', sess.engineering);
  check('S2 Management session has approvals=false', (await need('mgmt', 'GET', '/session')).engineering?.approvals === false);
  const fleet = await need('admin', 'GET', '/fleet');
  const byCode = Object.fromEntries(fleet.groups.flatMap((g) => g.items).map((i) => [i.code, i]));
  R.notes.push({ fleetCount: Object.keys(byCode).length });
  // ---------------- shared decision helpers
  const inboxHas = async (user, id) => { const r = await api(user, 'GET', '/approvals'); return r.status === 200 && (r.body.pending ?? []).some((p) => p.id === id); };
  const decide = (user, id, action, reason) => api(user, 'POST', `/approvals/${id}/${action}`, { reason: reason ?? null });
  const stateOf = (id) => sql(`SELECT State FROM eq.ApprovalRequest WHERE Id = '${id}'`);
  const selfRow = (op, who) => sql(`SELECT COUNT(*) FROM eq.ApprovalRequest WHERE Operation = '${op}' AND State = 'selfAuthorised' AND RequestedById = '${prof[who].profileId}' AND DecidedById = '${prof[who].profileId}'`);
  // ---------------- generic decision matrix for an action a non-Admin can raise
  async function matrixFor(spec) { if (process.env.SKIP_MATRIX) return {};
    const cells = { action: spec.name, op: spec.op };
    try {
      const ctx = await spec.fresh(spec.requester);
      const before = await spec.live(ctx);
      const raised = await spec.raise(spec.requester, ctx, 'Review raise ' + spec.name);
      const id = raised.body?.approvalId;
      const mid = await spec.live(ctx);
      cells.raise = raised.status === 202 && id && JSON.stringify(before) === JSON.stringify(mid) ? 'PASS 202 pending, live unchanged' : `FAIL ${raised.status} ${JSON.stringify(raised.body).slice(0, 220)} before=${JSON.stringify(before)} mid=${JSON.stringify(mid)}`;
      if (!id) { row(spec.name, cells); return cells; }
      const headSees = await inboxHas(spec.head, id), wrongSees = await inboxHas(spec.wrongHead, id), hodSees = await inboxHas('hod', id), adminSees = await inboxHas('admin', id);
      const w = await decide(spec.wrongHead, id, 'approve');
      cells.wrongSection = w.status === 403 && !wrongSees ? 'PASS 403, not in inbox' : `FAIL ${w.status} ${code(w)} inbox=${wrongSees}`;
      const s = await decide(spec.requester, id, 'approve');
      cells.self = s.status === 403 && code(s) === 'approval_own_request' ? 'PASS 403 approval_own_request' : `FAIL ${s.status} ${code(s)}`;
      const m = await decide('mgmt', id, 'approve');
      let mr = { status: 'n/a' };
      try { const ctxM = await spec.fresh(spec.requester); mr = await spec.raise('mgmt', ctxM, 'Management attempt'); } catch (e) { mr = { status: 'setup-error ' + String(e.message).slice(0, 120) }; }
      cells.management = m.status === 403 && mr.status === 403 ? 'PASS 403 decide, 403 raise' : `FAIL decide ${m.status} raise ${mr.status}`;
      const still = stateOf(id); const midLive = await spec.live(ctx);
      const a = await decide(spec.head, id, 'approve');
      const after = await spec.live(ctx);
      cells.approveSectionHead = a.status === 200 && still === 'pending' && JSON.stringify(midLive) === JSON.stringify(before) && spec.applied(before, after) && headSees && hodSees && adminSees
        ? 'PASS 200 applied (head, HOD and Admin inboxes list it)' : `FAIL ${a.status} ${JSON.stringify(a.body).slice(0, 220)} still=${still} headSees=${headSees} hodSees=${hodSees} adminSees=${adminSees} after=${JSON.stringify(after)}`;
      cells.decidedBy = sql(`SELECT CASE WHEN DecidedById = '${prof[spec.head].profileId}' AND RequestedById = '${prof[spec.requester].profileId}' THEN 'ok' ELSE 'bad' END FROM eq.ApprovalRequest WHERE Id = '${id}'`);
      const ctxD = await spec.fresh(spec.head);
      const noReason = spec.raiseNoReason ? await spec.raiseNoReason(spec.head, ctxD) : null;
      const beforeD = await spec.live(ctxD);
      const selfBefore = Number(selfRow(spec.op, spec.head));
      const d = await spec.raise(spec.head, ctxD, 'Review direct ' + spec.name);
      const afterD = await spec.live(ctxD);
      const selfAfter = Number(selfRow(spec.op, spec.head));
      cells.atLevelDirect = [200, 201].includes(d.status) && spec.applied(beforeD, afterD) && selfAfter === selfBefore + 1 && (!noReason || [400, 422].includes(noReason.status))
        ? `PASS ${d.status} applied, selfAuthorised row${noReason ? ', no reason ' + noReason.status + ' ' + code(noReason) : ''}` : `FAIL ${d.status} ${JSON.stringify(d.body).slice(0, 220)} self ${selfBefore}->${selfAfter} noReason=${noReason?.status}/${code(noReason ?? {})}`;
    } catch (e) { cells.error = String(e.stack ?? e).slice(0, 500); }
    row(spec.name, cells); console.log(JSON.stringify(cells));
    return cells;
  }
  const today = colomboToday();
  const fleetIds = (prefix) => Object.values(byCode).filter((e) => e.code.startsWith(prefix)).map((e) => e.id);
  let eqCursor = 0; const eqPool = [...fleetIds('RTG'), ...fleetIds('ES')];
  const nextEq = () => eqPool[eqCursor++];
  const statusOf = async (eq) => (await need('admin', 'GET', `/equipment/${eq}/status-history`)).status;
  const setStatus = (user, eq, status, version, reason = 'Review status') => api(user, 'POST', `/equipment/${eq}/status`, { status, reason, expectedCurrentStatusChangeId: version });
  const QC01 = byCode.QC01.id;
  const job = async (id) => need('admin', 'GET', `/jobs/${id}`);
  let jobN = 0;
  const createJob = async (actor, plannedOn = colomboToday(5), eq = QC01, kind = 'repair') => need(actor, 'POST', '/jobs', { equipmentId: eq, target: { level: 'equipment' }, kind, title: `Review job ${++jobN}`, initialStatus: 'pending', plannedOn }, 201);
  const editBody = (j, plannedOn, title) => ({ version: j.version, target: { level: 'equipment' }, kind: j.kind, title: title ?? j.title, plannedOn });
  // ---------------- EQ specs (requester eqUser, head eqHead, wrong head facHead)
  const EQS = { requester: 'eqUser', head: 'eqHead', wrongHead: 'facHead' };
  await matrixFor({ ...EQS, name: 'Status Isolated -> Ready for OPS', op: 'status.change',
    fresh: async (actor) => { const eq = nextEq(); const s = await statusOf(eq); if (s.current !== 'isolated') await need(actor === 'mgmt' ? 'eqUser' : actor, 'POST', `/equipment/${eq}/status`, { status: 'isolated', reason: 'Review isolate', expectedCurrentStatusChangeId: s.currentChangeId }, 201); return { eq }; },
    live: async (c) => (await statusOf(c.eq)).current,
    raise: async (u, c, reason) => setStatus(u, c.eq, 'readyForOps', (await statusOf(c.eq)).currentChangeId, reason),
    raiseNoReason: async (u, c) => setStatus(u, c.eq, 'readyForOps', (await statusOf(c.eq)).currentChangeId, null),
    applied: (b, a) => b === 'isolated' && a === 'readyForOps' });
  await matrixFor({ ...EQS, name: 'EQ job due date moved later', op: 'job.edit',
    fresh: async (actor) => ({ id: (await createJob(actor === 'mgmt' ? 'eqUser' : actor, colomboToday(5))).id }),
    live: async (c) => (await job(c.id)).plannedOn,
    raise: async (u, c, reason) => api(u, 'PUT', `/jobs/${c.id}`, editBody(await job(c.id), colomboToday(25)), hdr(reason)),
    raiseNoReason: async (u, c) => api(u, 'PUT', `/jobs/${c.id}`, editBody(await job(c.id), colomboToday(25))),
    applied: (b, a) => b === colomboToday(5) && a === colomboToday(25) });
  await matrixFor({ ...EQS, name: 'Cancel EQ job', op: 'job.cancel',
    fresh: async (actor) => ({ id: (await createJob(actor === 'mgmt' ? 'eqUser' : actor)).id }),
    live: async (c) => { const j = await job(c.id); return { cancelled: j.isCancelled ?? j.cancelled ?? null, status: j.workStatus ?? j.status }; },
    raise: async (u, c, reason) => api(u, 'POST', `/jobs/${c.id}/cancel`, { version: (await job(c.id)).version, reason }),
    raiseNoReason: async (u, c) => api(u, 'POST', `/jobs/${c.id}/cancel`, { version: (await job(c.id)).version, reason: null }),
    applied: (b, a) => JSON.stringify(b) !== JSON.stringify(a) });
  let projN = 0;
  await matrixFor({ ...EQS, name: 'Type-wide (all-equipment) project', op: 'job.create',
    fresh: async () => ({ title: `Review type project ${++projN}` }),
    live: async (c) => Number(sql(`SELECT COUNT(*) FROM eq.Job WHERE Title = '${c.title}'`)),
    raise: async (u, c, reason) => api(u, 'POST', '/jobs', { equipmentTypeCode: 'ES', target: { level: 'equipment' }, kind: 'project', title: c.title, initialStatus: 'pending' }, hdr(reason)),
    raiseNoReason: async (u, c) => api(u, 'POST', '/jobs', { equipmentTypeCode: 'ES', target: { level: 'equipment' }, kind: 'project', title: c.title, initialStatus: 'pending' }),
    applied: (b, a) => a > b });
  // spare parts: free positions on QC01 and a spare type
  const structure = await need('admin', 'GET', `/admin/equipment/${QC01}/structure`);
  const freePositions = structure.mains.flatMap((m) => m.subs.flatMap((s) => s.positions)).filter((p) => p.kind === 'serialized' && p.state === 'active' && !p.isMajorSparePart);
  R.notes.push({ qc01FreeSerializedPositions: freePositions.length });
  let posCursor = 0; const nextPos = () => freePositions[posCursor++].id;
  const spareTypes = await need('admin', 'GET', '/admin/spare-part-types');
  let spareType = [].concat(spareTypes.items ?? spareTypes).find((t) => t && t.isActive !== false); if (!spareType) { const c = await api('admin', 'POST', '/admin/spare-part-types', { code: 'review-rope', name: 'Review rope', defaultExpectedLifeMonths: 24, sortOrder: 1 }); R.notes.push({ spareTypeCreate: c.status }); const l = await need('admin', 'GET', '/admin/spare-part-types'); spareType = [].concat(l.items ?? l)[0]; R.notes.push({ spareType }); }
  const addSpare = async (actor, pos = nextPos()) => { const r = await need(actor, 'POST', `/equipment/${QC01}/spare-parts`, { positionId: pos, sparePartTypeId: spareType.id, condition: 'replaced', replacedOn: colomboToday(-30), itemDescription: 'Review spare' }, 201); return { pos, version: r.version ?? r.condition?.version, body: r }; };
  const spareVersion = async (pos) => sql(`SELECT CONVERT(varchar(100), CAST(RowVersion AS varbinary(8)), 1) FROM eq.SparePartCondition WHERE PartPositionId = '${pos}'`);
  let serialN = 0;
  await matrixFor({ ...EQS, name: 'Spare-part record amend', op: 'sparepart.amend',
    fresh: async (actor) => addSpare(actor === 'mgmt' ? 'eqUser' : actor),
    live: async (c) => sql(`SELECT ISNULL(SerialNumber,'-') FROM eq.SparePartCondition WHERE PartPositionId = '${c.pos}'`),
    raise: async (u, c, reason) => api(u, 'POST', `/equipment/${QC01}/positions/${c.pos}/spare-part/amend`, { version: c.version, serialNumber: `REV-${++serialN}`, reason }),
    raiseNoReason: async (u, c) => api(u, 'POST', `/equipment/${QC01}/positions/${c.pos}/spare-part/amend`, { version: c.version, serialNumber: `REV-${++serialN}`, reason: null }),
    applied: (b, a) => a !== b && a.startsWith('REV-') });
  // technical data: parameter codes from the Technical tab groups; only codes without a source conflict can be recorded
  const tech = await need('eqUser', 'GET', '/eq/technical-data');
  const modelId = tech.model?.id;
  const codes = [...new Set((tech.groups ?? []).flatMap((g) => g.parameterCodes))];
  const usable = [];
  for (const c of codes) {
    const it = (tech.items ?? []).find((i) => i.parameterCode === c || i.code === c);
    if (it && JSON.stringify(it).includes('"conflict":true')) continue;
    usable.push(c);
  }
  R.notes.push({ technicalModel: tech.model?.code, technicalCodes: codes.length, usable: usable.length });
  let paramCursor = 0, valueN = 10;
  const recordable = async () => {
    while (paramCursor < usable.length) {
      const c = usable[paramCursor++];
      if (Number(sql(`SELECT COUNT(*) FROM eq.ParameterValue WHERE ParameterCode = '${c}'`)) > 0) continue;
      return c;
    }
    throw new Error('no recordable parameter left');
  };
  await matrixFor({ ...EQS, name: 'Technical data value change', op: 'parameter.record',
    fresh: async () => ({ code: await recordable() }),
    live: async (c) => sql(`SELECT COUNT(*) FROM eq.ParameterValue WHERE ParameterCode = '${c.code}' AND IsCurrent = 1`),
    raise: async (u, c, reason) => api(u, 'POST', '/eq/technical-data/values', { modelId, parameterCode: c.code, value: String(++valueN), reason }),
    raiseNoReason: async (u, c) => api(u, 'POST', '/eq/technical-data/values', { modelId, parameterCode: c.code, value: String(++valueN), reason: null }),
    applied: (b, a) => b === '0' && a === '1' });
  // ---------------- FAC specs (requester facUser, head facHead [EQ+FAC roles, FAC Section Head], wrong head eqHead)
  const FACS = { requester: 'facUser', head: 'facHead', wrongHead: 'eqHead' };
  const lists = await need('admin', 'GET', '/fac/lists');
  const freqCodes = lists.frequencies.map((f) => f.code);
  const monthly = lists.frequencies.find((f) => f.cycleBasis === 'rolling' && f.intervalMonths === 1)?.code ?? freqCodes[0];
  const quarterly = lists.frequencies.find((f) => f.cycleBasis === 'rolling' && f.intervalMonths === 3)?.code;
  const discipline = lists.disciplines[0].code, ftype = lists.types[0].code;
  R.notes.push({ facFrequencies: freqCodes, monthly, quarterly, discipline, ftype });
  let facN = 0;
  const createFac = async (lastDoneOn = colomboToday(-10), quantity = 3) => (await need('admin', 'POST', '/fac/jobs', { disciplineCode: discipline, typeCode: ftype, name: `Review FAC job ${++facN}`, frequencyCode: monthly, quantity, kind: 'recurring', picProfileId: null, picName: null, mode: null, lastDoneOn, remarks: null, jobPictureUploadId: null }, 201));
  const facJob = async (id) => (await need('admin', 'GET', `/fac/jobs/${id}`)).job;
  const facEdit = (j, over = {}) => ({ version: j.version, disciplineCode: j.discipline.code, typeCode: j.type.code, name: j.name, frequencyCode: j.frequency?.code ?? null, quantity: j.quantity, kind: j.kind, picProfileId: j.pic?.profileId ?? null, picName: j.pic?.profileId ? null : (j.pic?.name ?? null), mode: j.mode, lastDoneOn: j.openingLastDoneOn ?? j.lastDoneOn, remarks: j.remarks, ...over });
  const idOf = (r) => (r.job ?? r).id;
  await matrixFor({ ...FACS, name: 'FAC master job frequency change', op: 'fac.job.edit',
    fresh: async () => ({ id: idOf(await createFac()) }),
    live: async (c) => (await facJob(c.id)).frequency?.code,
    raise: async (u, c, reason) => api(u, 'PUT', `/fac/jobs/${c.id}`, facEdit(await facJob(c.id), { frequencyCode: quarterly }), hdr(reason)),
    raiseNoReason: async (u, c) => api(u, 'PUT', `/fac/jobs/${c.id}`, facEdit(await facJob(c.id), { frequencyCode: quarterly })),
    applied: (b, a) => b === monthly && a === quarterly });
  await matrixFor({ ...FACS, name: 'FAC master job deactivate', op: 'fac.job.deactivate',
    fresh: async () => ({ id: idOf(await createFac()) }),
    live: async (c) => (await facJob(c.id)).state,
    raise: async (u, c, reason) => api(u, 'POST', `/fac/jobs/${c.id}/deactivate`, { version: (await facJob(c.id)).version, reason }),
    raiseNoReason: async (u, c) => api(u, 'POST', `/fac/jobs/${c.id}/deactivate`, { version: (await facJob(c.id)).version, reason: null }),
    applied: (b, a) => b !== a });
  const progress = async (actor, id, qty = 1, photos = []) => { const c = (await facJob(id)).currentCycle; return need(actor, 'POST', `/fac/jobs/${id}/progress`, { cycleId: c.id, cycleVersion: c.version, periodStart: c.periodStart, quantity: qty, allDone: false, workDate: today, note: 'Review progress', photoUploadIds: photos, confirmCompletion: false, nextDueOn: null }, 201); };
  const upload = async (actor) => { const fd = new FormData(); fd.append('file', new Blob([png()], { type: 'image/png' }), 'review.png'); const r = await api(actor, 'POST', '/fac/photo-uploads', undefined, { form: fd }); if (r.status !== 201) throw new Error('upload ' + r.status + ' ' + JSON.stringify(r.body)); return r.body.uploadId; };
  const realActor = (a) => (a === 'mgmt' ? 'facUser' : a);
  await matrixFor({ ...FACS, name: 'FAC progress undo', op: 'fac.undo',
    fresh: async (actor) => { const id = idOf(await createFac()); const p = await progress(realActor(actor), id, 1); return { id, updateId: p.update.id }; },
    live: async (c) => (await facJob(c.id)).currentCycle.progressQuantity,
    raise: async (u, c, reason) => api(u, 'POST', `/fac/progress-updates/${c.updateId}/undo`, { reason }),
    raiseNoReason: async (u, c) => api(u, 'POST', `/fac/progress-updates/${c.updateId}/undo`, { reason: null }),
    applied: (b, a) => b === 1 && a === 0 });
  await matrixFor({ ...FACS, name: 'FAC photo removal', op: 'fac.photo.remove',
    fresh: async (actor) => { const id = idOf(await createFac()); const up = await upload(realActor(actor)); await progress(realActor(actor), id, 1, [up]); const d = await need('admin', 'GET', `/fac/jobs/${id}`); const ph = d.timeline.flatMap((t) => t.photos ?? [])[0]; return { id, photoId: ph.photoId ?? ph.id }; },
    live: async (c) => sql(`SELECT State FROM eq.FacPhoto WHERE Id = '${c.photoId}'`),
    raise: async (u, c, reason) => api(u, 'POST', `/fac/photos/${c.photoId}/remove`, { reason }),
    raiseNoReason: async (u, c) => api(u, 'POST', `/fac/photos/${c.photoId}/remove`, { reason: null }),
    applied: (b, a) => b !== 'removed' && a === 'removed' });
  // ---------------- Admin-only listed actions: rights unchanged (403 for others), Admin applies directly with a reason (selfAuthorised)
  async function adminOnly(name, op, setup, call, verify, others = ['eqUser', 'eqHead', 'facHead', 'hod']) { if (process.env.SKIP_MATRIX) return;
    const cells = { action: name, op };
    try {
      const ctx = await setup();
      const denied = [];
      for (const u of others) { const r = await call(u, ctx, 'Review attempt'); if (r.status !== 403) denied.push(`${u}:${r.status}`); }
      const m = await call('mgmt', ctx, 'Review attempt');
      cells.raise = denied.length === 0 ? `PASS non-Admin ${others.join('/')} 403 (rights unchanged; never pending)` : `FAIL ${denied.join(',')}`;
      cells.management = m.status === 403 ? 'PASS 403' : `FAIL ${m.status}`;
      cells.approveSectionHead = 'N/A (Admin-only; no request is queued)'; cells.wrongSection = 'N/A'; cells.self = 'N/A (selfAuthorised by design)';
      const noReason = await call('admin', ctx, null);
      const selfBefore = Number(selfRow(op, 'admin'));
      const d = await call('admin', ctx, 'Review Admin direct');
      const selfAfter = Number(selfRow(op, 'admin'));
      const ok = [200, 201].includes(d.status) && selfAfter === selfBefore + 1 && [400, 422].includes(noReason.status) && (!verify || await verify(ctx, d));
      cells.atLevelDirect = ok ? `PASS Admin ${d.status}, selfAuthorised row, no reason ${noReason.status} ${code(noReason)}` : `FAIL ${d.status} ${JSON.stringify(d.body).slice(0, 220)} self ${selfBefore}->${selfAfter} noReason ${noReason.status} ${code(noReason)}`;
    } catch (e) { cells.error = String(e.stack ?? e).slice(0, 500); }
    row(name, cells); console.log(JSON.stringify(cells));
  }
  const completedJob = async () => { const j = await createJob('admin', colomboToday(3)); const s = await need('admin', 'POST', `/jobs/${j.id}/start`, { version: j.version }); const v = (await job(j.id)).version; await need('admin', 'POST', `/jobs/${j.id}/complete`, { version: v, completedOn: today, completionNote: 'Review completion', lines: [] }); return { id: j.id }; };
  await adminOnly('Reopen completed EQ job', 'job.reopen', completedJob,
    async (u, c, reason) => api(u, 'POST', `/jobs/${c.id}/reopen`, { version: (await job(c.id)).version, reason }));
  await adminOnly('EQ job correction moving due date later', 'job.correct', completedJob,
    async (u, c, reason) => api(u, 'POST', `/jobs/${c.id}/corrections`, { version: (await job(c.id)).version, reason, job: { plannedOn: colomboToday(30) } }),
    async (c) => (await job(c.id)).plannedOn === colomboToday(30));
  await adminOnly('Spare-part void latest record', 'sparepart.voidLatest', async () => addSpare('eqUser'),
    async (u, c, reason) => api(u, 'POST', `/equipment/${QC01}/positions/${c.pos}/spare-part/void-latest`, { version: c.version, reason }));
  const posVersion = async (pos) => { const s = await need('admin', 'GET', `/admin/equipment/${QC01}/structure`); return s.mains.flatMap((m) => m.subs.flatMap((x) => x.positions)).find((p) => p.id === pos); };
  await adminOnly('Spare-part expected life extension (position designation)', 'sparepart.designation', async () => addSpare('eqUser'),
    async (u, c, reason) => { const p = await posVersion(c.pos); return api(u, 'PUT', `/admin/equipment/${QC01}/positions/${c.pos}/spare-part`, { version: p.version, isMajorSparePart: true, sparePartTypeId: p.sparePartTypeId, expectedLifeMonthsOverride: (p.expectedLifeMonthsOverride ?? 60) + 120 }, reason ? hdr(reason) : {}); });
  await adminOnly('Spare-part type default life extension', 'sparepart.type.edit', async () => ({ t: spareType.id }),
    async (u, c, reason) => { const t = [].concat(await (async () => { const x = await need('admin', 'GET', '/admin/spare-part-types'); return x.items ?? x; })()).find((x) => x.id === c.t); return api(u, 'PUT', `/admin/spare-part-types/${c.t}`, { version: t.version, name: t.name, defaultExpectedLifeMonths: (t.defaultExpectedLifeMonths ?? 12) + 12, sortOrder: t.sortOrder }, reason ? hdr(reason) : {}); });
  await adminOnly('Technical source conflict resolution', 'parameter.resolve', async () => ({ code: await recordable() }),
    async (u, c, reason) => api(u, 'POST', '/admin/parameters/values', { parameterCode: c.code, scopeType: 'equipmentModel', scopeId: modelId, numericValue: 42, textValue: null, unit: null, condition: null, selectedObservationId: null, reason, sourceNote: 'Review' }));
  const adminEq = async (id) => need('admin', 'GET', `/admin/equipment/${id}`);
  const retireTarget = nextEq();
  await adminOnly('Retire equipment', 'equipment.retire', async () => ({ id: retireTarget }),
    async (u, c, reason) => api(u, 'POST', `/admin/equipment/${c.id}/retire`, { version: (await adminEq(c.id)).version, reason }));
  await adminOnly('Reactivate equipment', 'equipment.reactivate', async () => ({ id: retireTarget }),
    async (u, c, reason) => api(u, 'POST', `/admin/equipment/${c.id}/reactivate`, { version: (await adminEq(c.id)).version, reason, status: 'isolated', statusReason: 'Review reactivation' }));
  await adminOnly('FAC correction moving due date later', 'fac.correction', async () => ({ id: idOf(await createFac()) }),
    async (u, c, reason) => { const cy = (await facJob(c.id)).currentCycle; return api(u, 'POST', `/admin/fac/cycles/${cy.id}/corrections`, { version: cy.version, reason, cycle: { dueOn: colomboToday(60) } }); }, null, ['eqUser', 'eqHead', 'facUser', 'facHead', 'hod']);
  await adminOnly('FAC job due date moved later', 'fac.job.dueDate', async () => ({ id: idOf(await createFac()) }),
    async (u, c, reason) => { const j = await facJob(c.id); const r = await api(u, 'POST', `/admin/fac/jobs/${c.id}/due-date`, { version: j.version, dueOn: colomboToday(70), reason }); return r.status === 409 && u === 'admin' ? api(u, 'POST', `/admin/fac/jobs/${c.id}/due-date`, { version: j.currentCycle.version, dueOn: colomboToday(70), reason }) : r; }, null, ['eqUser', 'eqHead', 'facUser', 'facHead', 'hod']);
  // ---------------- not listed: must stay immediate (no 202 / no queued request)
  const queuedBefore = Number(sql(`SELECT COUNT(*) FROM eq.ApprovalRequest WHERE State = 'pending'`));
  const imm = [];
  const immediate = (id, r, okStatuses) => { imm.push(id); return check(`N ${id} immediate (${r.status})`, okStatuses.includes(r.status), { status: r.status, body: JSON.stringify(r.body ?? null).slice(0, 200) }); };
  { const eq = nextEq(); const s = await statusOf(eq); if (s.current === 'isolated') { await need('admin', 'POST', `/equipment/${eq}/status`, { status: 'readyForOps', reason: 'Review prep', expectedCurrentStatusChangeId: s.currentChangeId }, 201); }
    immediate('Ready for OPS -> Isolated by EQ User', await setStatus('eqUser', eq, 'isolated', (await statusOf(eq)).currentChangeId), [201]);
    check('N isolated status applied', (await statusOf(eq)).current === 'isolated'); }
  const j1 = await createJob('eqUser', colomboToday(10)); imm.push('job.create single asset');
  immediate('EQ job due date earlier', await api('eqUser', 'PUT', `/jobs/${j1.id}`, editBody(await job(j1.id), colomboToday(4))), [200]);
  immediate('EQ job title edit, same date', await api('eqUser', 'PUT', `/jobs/${j1.id}`, editBody(await job(j1.id), colomboToday(4), 'Review renamed')), [200]);
  immediate('EQ job start', await api('eqUser', 'POST', `/jobs/${j1.id}/start`, { version: (await job(j1.id)).version }), [200]);
  immediate('EQ job progress', await api('eqUser', 'POST', `/jobs/${j1.id}/progress`, { version: (await job(j1.id)).version, percent: 40, workDate: today, note: 'Review progress', lines: [] }), [200, 201]);
  immediate('EQ job return to pending', await api('eqUser', 'POST', `/jobs/${j1.id}/return-to-pending`, { version: (await job(j1.id)).version }), [200]);
  await need('eqUser', 'POST', `/jobs/${j1.id}/start`, { version: (await job(j1.id)).version });
  immediate('EQ job completion', await api('eqUser', 'POST', `/jobs/${j1.id}/complete`, { version: (await job(j1.id)).version, completedOn: today, completionNote: 'Review done', lines: [] }), [200]);
  const sp = await addSpare('eqUser'); imm.push('spare add');
  const rem = await api('eqUser', 'POST', `/equipment/${QC01}/positions/${sp.pos}/spare-part/remarks`, { version: sp.version, remarks: 'Review remark' }); immediate('Spare-part remarks', rem, [200]); R.notes.push({ remarksBodyKeys: Object.keys(rem.body ?? {}) });
  const cur = await need('eqUser', 'GET', `/equipment/${QC01}/positions/${sp.pos}/installations`);
  immediate('Spare-part replacement recorded (normal replacement)', await api('eqUser', 'POST', `/equipment/${QC01}/positions/${sp.pos}/spare-part/record-replacement`, { version: rem.body?.version ?? rem.body?.condition?.version ?? rem.body?.row?.version ?? sp.version, expectedCurrentInstallationId: cur.newestOpenInstallationId ?? null, replacedOn: today, itemDescription: 'Review new item', removedItemKnown: false, quantity: 1, uom: 'ea' }), [200, 201]);
  const fj = idOf(await createFac(colomboToday(-5), 4));
  immediate('FAC progress', { status: (await api('facUser', 'POST', `/fac/jobs/${fj}/progress`, { cycleId: (await facJob(fj)).currentCycle.id, cycleVersion: (await facJob(fj)).currentCycle.version, periodStart: null, quantity: 1, allDone: false, workDate: today, note: 'Review', photoUploadIds: [], confirmCompletion: false, nextDueOn: null })).status }, [201]);
  const upId = await upload('facUser'); imm.push('FAC photo upload');
  immediate('FAC hold', await api('facUser', 'POST', `/fac/jobs/${fj}/hold`, { version: (await facJob(fj)).version, reason: 'Review hold' }), [200, 201]);
  immediate('FAC release', await api('facUser', 'POST', `/fac/jobs/${fj}/release`, { version: (await facJob(fj)).version }), [200, 201]);
  immediate('FAC quantity edit (no frequency change)', await api('facUser', 'PUT', `/fac/jobs/${fj}`, facEdit(await facJob(fj), { quantity: 5 })), [200]);
  const fd2 = idOf(await createFac());
  await need('admin', 'POST', `/fac/jobs/${fd2}/deactivate`, { version: (await facJob(fd2)).version, reason: 'Review prep' });
  immediate('FAC job reactivate (not listed)', await api('facUser', 'POST', `/fac/jobs/${fd2}/reactivate`, { version: (await facJob(fd2)).version, reason: 'Review reactivate' }), [200]);
  const queuedAfter = Number(sql(`SELECT COUNT(*) FROM eq.ApprovalRequest WHERE State = 'pending'`));
  check('N no request queued by the non-listed actions', queuedAfter === queuedBefore, { queuedBefore, queuedAfter });
  // ---------------- possible bypasses of listed actions
  { const b = await createJob('eqUser', colomboToday(5));
    const clear = await api('eqUser', 'PUT', `/jobs/${b.id}`, editBody(await job(b.id), null));
    const later = await api('eqUser', 'PUT', `/jobs/${b.id}`, editBody(await job(b.id), colomboToday(40)));
    const final = (await job(b.id)).plannedOn;
    const queued = Number(sql(`SELECT COUNT(*) FROM eq.ApprovalRequest WHERE TargetKey = 'job:${b.id}'`));
    R.bypassEqDueDate = { clear: clear.status, later: later.status, before: colomboToday(5), final, approvalRows: queued };
    check('B1 EQ due date cannot move later without approval via clear-then-set', !(final === colomboToday(40) && queued === 0), R.bypassEqDueDate); }
  { const f = idOf(await createFac(colomboToday(-20), 2));
    const before = (await facJob(f)).currentCycle.dueOn;
    const r = await api('facUser', 'PUT', `/fac/jobs/${f}`, facEdit(await facJob(f), { lastDoneOn: colomboToday(-1) }));
    const after = (await facJob(f)).currentCycle.dueOn;
    const queued = Number(sql(`SELECT COUNT(*) FROM eq.ApprovalRequest WHERE TargetKey = 'fac-job:${f}'`));
    R.bypassFacLastDone = { status: r.status, dueBefore: before, dueAfter: after, approvalRows: queued };
    check('B2 FAC due date cannot move later without approval via last-done edit', !(after > before && queued === 0), R.bypassFacLastDone); }
  // ---------------- section scoping of the direct path and unassigned users
  { const eq = nextEq(); const s = await statusOf(eq); if (s.current !== 'isolated') await need('eqUser', 'POST', `/equipment/${eq}/status`, { status: 'isolated', reason: 'Review', expectedCurrentStatusChangeId: s.currentChangeId }, 201);
    const r = await setStatus('facHead', eq, 'readyForOps', (await statusOf(eq)).currentChangeId, 'FAC head on EQ item');
    check('X1 FAC Section Head (with EQ Team role) raising an EQ item is queued, not applied', r.status === 202 && (await statusOf(eq)).current === 'isolated', { status: r.status });
    const hod = await decide('hod', r.body?.approvalId, 'approve');
    check('X2 HOD approves an EQ request', hod.status === 200 && (await statusOf(eq)).current === 'readyForOps', { status: hod.status }); }
  { const eq = nextEq(); const s = await statusOf(eq); if (s.current !== 'isolated') await need('eqNone', 'POST', `/equipment/${eq}/status`, { status: 'isolated', reason: 'Review', expectedCurrentStatusChangeId: s.currentChangeId }, 201);
    const r = await setStatus('eqNone', eq, 'readyForOps', (await statusOf(eq)).currentChangeId, 'Unassigned user');
    check('X3 unassigned EQ Team profile keeps its rights and is queued', r.status === 202, { status: r.status });
    const rej0 = await decide('eqHead', r.body?.approvalId, 'reject');
    const rej = await decide('eqHead', r.body?.approvalId, 'reject', 'Review rejection');
    check('X4 reject needs a reason; rejected request leaves the live value', [400, 422].includes(rej0.status) && rej.status === 200 && (await statusOf(eq)).current === 'isolated', { rej0: rej0.status, rej: rej.status });
    const again = await decide('eqHead', r.body?.approvalId, 'approve');
    check('X5 decided request cannot be decided again', again.status === 409, { status: again.status, code: code(again) });
    const w = await setStatus('eqNone', eq, 'readyForOps', (await statusOf(eq)).currentChangeId, 'Withdraw test');
    const wOther = await decide('eqUser', w.body?.approvalId, 'withdraw');
    const wOwn = await decide('eqNone', w.body?.approvalId, 'withdraw');
    check('X6 only the requester withdraws', wOther.status === 403 && wOwn.status === 200 && stateOf(w.body?.approvalId) === 'withdrawn', { other: wOther.status, own: wOwn.status }); }
  { const f = idOf(await createFac());
    const r = await api('facUser', 'POST', `/fac/jobs/${f}/deactivate`, { version: (await facJob(f)).version, reason: 'HOD FAC test' });
    const h = await decide('hod', r.body?.approvalId, 'approve');
    check('X7 HOD (EQ section, department-wide) approves a FAC request', r.status === 202 && h.status === 200 && (await facJob(f)).state !== 'active', { raise: r.status, approve: h.status }); }
  check('X8 Management cannot read the inbox', (await api('mgmt', 'GET', '/approvals')).status === 403);
  const markers = await need('mgmt', 'GET', '/approvals/pending-targets');
  check('X9 Management sees pending markers read-only', Array.isArray(markers.items));
  // ---------------- stale-version handling per gated domain
  const stale = async (id, raise, interfere, decider, liveFn) => {
    const r = await raise(); const aid = r.body?.approvalId; const before = await liveFn();
    await interfere(); const mid = await liveFn();
    const a = await decide(decider, aid, 'approve'); const after = await liveFn();
    const ok = r.status === 202 && a.status === 409 && code(a) === 'approval_stale' && stateOf(aid) === 'pending' && JSON.stringify(after) === JSON.stringify(mid);
    check(`T ${id} stale approval refused, request stays pending, live keeps the interfering change`, ok, { raise: r.status, approve: a.status, code: code(a), state: stateOf(aid), before, mid, after });
  };
  { const j = await createJob('eqUser', colomboToday(5));
    await stale('job.edit', () => api('eqUser', 'PUT', `/jobs/${j.id}`, editBody(j, colomboToday(15)), hdr('Stale test')), async () => need('eqUser', 'PUT', `/jobs/${j.id}`, editBody(await job(j.id), colomboToday(5), 'Interfering title')), 'eqHead', async () => { const x = await job(j.id); return [x.plannedOn, x.title]; }); }
  { const f = idOf(await createFac());
    await stale('fac.job.deactivate', async () => api('facUser', 'POST', `/fac/jobs/${f}/deactivate`, { version: (await facJob(f)).version, reason: 'Stale test' }), async () => need('admin', 'PUT', `/fac/jobs/${f}`, facEdit(await facJob(f), { quantity: 7 })), 'facHead', async () => { const x = await facJob(f); return [x.state, x.quantity]; }); }
  { const c = await addSpare('eqUser');
    await stale('sparepart.amend', () => api('eqUser', 'POST', `/equipment/${QC01}/positions/${c.pos}/spare-part/amend`, { version: c.version, serialNumber: 'STALE-1', reason: 'Stale test' }), async () => need('eqUser', 'POST', `/equipment/${QC01}/positions/${c.pos}/spare-part/remarks`, { version: c.version, remarks: 'Interfering remark' }), 'eqHead', async () => sql(`SELECT ISNULL(SerialNumber,'-') + '/' + ISNULL(Remarks,'-') FROM eq.SparePartCondition WHERE PartPositionId = '${c.pos}'`)); }
  { const code1 = await recordable();
    await stale('parameter.record', () => api('eqUser', 'POST', '/eq/technical-data/values', { modelId, parameterCode: code1, value: '77', reason: 'Stale test' }), async () => api('eqHead', 'POST', '/eq/technical-data/values', { modelId, parameterCode: code1, value: '78', reason: 'Head direct' }), 'eqHead', async () => sql(`SELECT ISNULL(TextValue, CONVERT(varchar(40), NumericValue)) FROM eq.ParameterValue WHERE ParameterCode = '${code1}' AND IsCurrent = 1`)); }
  // ---------------- audit trail
  const audit = sql(`SELECT Action + ':' + CONVERT(varchar(10), COUNT(*)) FROM eq.AuditEntry WHERE Action LIKE 'approval.%' OR Action = 'access.hierarchy.assign' GROUP BY Action ORDER BY Action`);
  R.audit = audit.split(/[ ]*[\r\n]+[ ]*/).filter(Boolean);
  const states = sql(`SELECT State + ':' + CONVERT(varchar(10), COUNT(*)) FROM eq.ApprovalRequest GROUP BY State ORDER BY State`);
  R.requestStates = states.split(/[ ]*[\r\n]+[ ]*/).filter(Boolean);
  const auditRequests = Number(sql(`SELECT COUNT(*) FROM eq.ApprovalRequest r WHERE NOT EXISTS (SELECT 1 FROM eq.AuditEntry a WHERE a.EntityId = CONVERT(varchar(64), r.Id))`));
  check('A1 every approval request has an audit entry', auditRequests === 0, { requestsWithoutAudit: auditRequests });
  const apiAudit = await api('admin', 'GET', '/admin/audit?entityType=ApprovalRequest&limit=5');
  check('A2 Admin audit API lists approval entries', apiAudit.status === 200, { status: apiAudit.status });
} catch (e) {
  R.failure = String(e.stack ?? e).slice(0, 2000); console.log('FATAL', R.failure);
  if (!env && e.env) env = e.env;
} finally {
  if (env) { try { R.cleanup = await env.stop(); } catch (e) { R.cleanup = { error: String(e) }; } }
  R.finished = new Date().toISOString();
  R.summary = { checks: R.checks.length, passed: R.checks.filter((c) => c.pass).length, failed: R.checks.filter((c) => !c.pass).map((c) => c.id) };
  fs.mkdirSync(path.dirname(OUT), { recursive: true }); fs.writeFileSync(OUT, JSON.stringify(R, null, 2));
  console.log('SUMMARY', JSON.stringify(R.summary));
}
