// Repair-U2: adds a small synthetic showcase through the real API (as the synthetic EQ Team user) so screenshots of the working app
// show populated EQ Jobs and crane panels: registered spare parts, special jobs in every column and one type-wide Project.
// Every record is created by the normal authorized endpoints on a task-owned disposable database.
export async function seedShowcase(env, byCode) {
  const qc1 = byCode['SYN-QC01'], qc2 = byCode['SYN-QC02'];
  // Spare-part types are an Admin setting; a fresh disposable database has none.
  for (const [code, name, life] of [['gearbox', 'Gearbox', 180], ['motor', 'Motor', 120], ['brake', 'Brake', 96], ['wire-rope', 'Wire rope', 36]]) {
    await env.api('admin', 'POST', '/admin/spare-part-types', { code, name, defaultExpectedLifeMonths: life, sortOrder: null });
  }
  const types = await env.need('eq', 'GET', '/spare-part-types');
  const typeList = types.items ?? types;
  const out = { spareParts: 0, jobs: [] };
  for (const [eq, count] of [[qc1, 6], [qc2, 3]]) {
    const sel = await env.need('eq', 'GET', `/catalog/selectable?equipmentId=${eq.id}`);
    const positions = sel.mains.flatMap((m) => m.subs.flatMap((s) => s.positions.map((p) => ({ ...p, sub: s.code }))));
    let added = 0;
    for (const p of positions) {
      if (added >= count) break;
      const type = typeList.find((t) => (t.mechanismCodes ?? t.subCodes ?? []).includes?.(p.sub)) ?? typeList[added % typeList.length];
      const replaced = added % 2 === 1;
      const body = { positionId: p.id, sparePartTypeId: type?.id ?? null, expectedLifeMonthsOverride: added === 0 ? 12 : 60 + added * 12, condition: replaced ? 'replaced' : 'original',
        replacedOn: replaced ? (added === 1 ? '2021-03-15' : '2026-08-12') : null, itemDescription: `${p.displayName} (synthetic)`, brand: 'Synthetic Brand', modelOrPartNumber: `SYN-${100 + added}`, serialNumber: null, remarks: null };
      const r = await env.api('eq', 'POST', `/equipment/${eq.id}/spare-parts`, body);
      if (r.status === 201 || r.status === 200) { added++; out.spareParts++; } else if (!out.firstError) out.firstError = `${r.status} ${JSON.stringify(r.body).slice(0, 200)}`;
    }
  }
  const mk = async (body) => { const j = await env.need('eq', 'POST', '/jobs', body, 201); out.jobs.push(j); return j; };
  await mk({ equipmentId: qc1.id, target: { level: 'equipment' }, kind: 'repair', title: 'Inspect trolley wheel wear (synthetic)', initialStatus: 'pending', plannedOn: '2026-11-28', priority: 'normal' });
  await mk({ equipmentId: qc1.id, target: { level: 'equipment' }, kind: 'replacement', title: 'Replace main hoist motor B (synthetic)', initialStatus: 'current', plannedOn: '2026-11-20', priority: 'high' });
  await mk({ equipmentId: qc2.id, target: { level: 'equipment' }, kind: 'repair', title: 'Hoist brake adjustment (synthetic)', initialStatus: 'current', plannedOn: '2026-11-21' });
  await mk({ equipmentId: null, equipmentTypeCode: 'QC', target: { level: 'equipment' }, kind: 'project', title: 'Fleet-wide LED floodlight upgrade (synthetic project)', initialStatus: 'pending', plannedOn: '2026-12-15' });
  return out;
}
