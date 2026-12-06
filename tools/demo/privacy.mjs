// Demo-U2 privacy rules (decision 4 of the run prompt, D-578): the public management demo carries no people's names, no photos and no
// protected drawing / manual content. Equipment and part data stay as they are.
//  - every person name met in a recorded response is replaced by a role name (exact value or inside a longer text);
//  - FAC photo / job picture / proof references are dropped (no URL, no id that leads to bytes); evidence and drawing files are never
//    read, and a drawing / manual list is reduced to one placeholder entry ("not part of the demo") when it had any;
//  - e-mail values are blanked.
// check() fails when a name of the source people list, a recorder account marker or a photo / file payload remains.
import fs from 'node:fs';
import path from 'node:path';

export const NOT_AVAILABLE = 'Not available in the demo.';
export const RECORDER_MARKER = 'Demo-Recorder-User';
/** Stands for a drawing / manual list in the demo (privacy rule: no protected document content or identity). */
export const DEMO_DOCUMENT = Object.freeze({ id: '00000000-0000-4000-8000-00000000d0c5', kind: 'sourceDrawing', drawingNumber: null, title: 'Drawings and manuals are not part of the demo', fileName: NOT_AVAILABLE, contentType: 'application/pdf', pageCount: null, referencedPages: [], pages: [], references: 0 });

/** Recorder accounts (tools/p11/harness.mjs users, display name "<user> Demo-Recorder-User") and their role names. */
const RECORDER_ROLES = { admin: 'Admin', mgmt: 'Management', eq: 'EQ team', fac: 'FAC team', eqfac: 'EQ and FAC team' };
/** The seeded demo people (DemoSeeder.Approvals.cs) and their role names. */
const SEEDED = {
  'Demo Engineering HOD': 'Engineering HOD',
  'Demo EQ Section Head': 'EQ Section Head',
  'Demo FAC Section Head': 'FAC Section Head',
  'Demo EQ User': 'EQ user',
  'Demo FAC User': 'FAC user',
  'Demo approvals Admin': 'Approvals Admin',
};

const slug = (name) => name.trim().toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '');

/**
 * The source people list: FAC "PIC" names of the bundled FAC job list, the EQ "responsible" values of the U1 records that name a person
 * (team names such as "fitter team" are role names already and only get a capital letter), the seeded demo people and the recorder
 * accounts. Returns { people: [{ name, role }], roleOnly: [{ name, role }] }.
 */
export function sourcePeople(root) {
  const fac = JSON.parse(fs.readFileSync(path.join(root, 'documents', 'prompt-pack', 'reference', 'fac-job-list.json'), 'utf8'));
  const u1 = JSON.parse(fs.readFileSync(path.join(root, 'assets', 'demo', 'u1-records.json'), 'utf8'));
  const people = [];
  const roleOnly = [];
  for (const pic of new Set(fac.jobs.map((j) => j.pic).filter(Boolean))) people.push({ name: pic, role: 'FAC team PIC' });
  for (const r of new Set(u1.jobs.map((j) => j.responsible).filter(Boolean))) {
    if (/\bteam$/i.test(r.trim())) roleOnly.push({ name: r, role: r.trim()[0].toUpperCase() + r.trim().slice(1) });
    else people.push({ name: r, role: 'EQ team' });
  }
  for (const [name, role] of Object.entries(SEEDED)) people.push({ name, role });
  for (const [user, role] of Object.entries(RECORDER_ROLES)) people.push({ name: `${user} ${RECORDER_MARKER}`, role });
  return { people, roleOnly };
}

export function createPrivacy(root) {
  const { people, roleOnly } = sourcePeople(root);
  const all = [...people, ...roleOnly].sort((a, b) => b.name.length - a.name.length);
  const exact = new Map(all.map((p) => [p.name.toLowerCase(), p.role]));
  const tokens = new Map(all.map((p) => [`name-${slug(p.name)}`, `name-${slug(p.role)}`]));
  const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const inside = all.length ? new RegExp(`(?<![A-Za-z])(${all.map((p) => escape(p.name)).join('|')})(?![A-Za-z])`, 'gi') : null;
  const stats = { namesReplaced: 0, tokensReplaced: 0, photosDropped: 0, pictureRefsDropped: 0, emailsBlanked: 0, drawingListsBlocked: 0 };

  function text(s) {
    const hit = exact.get(s.trim().toLowerCase());
    if (hit) { stats.namesReplaced++; return hit; }
    if (tokens.has(s)) { stats.tokensReplaced++; return tokens.get(s); }
    if (inside && inside.test(s)) { inside.lastIndex = 0; stats.namesReplaced++; return s.replace(inside, (m) => exact.get(m.toLowerCase()) ?? m); }
    if (inside) inside.lastIndex = 0;
    return s;
  }

  // Drawing / manual lists keep only whether the equipment has any: one neutral placeholder entry (no title, number, file name or id of
  // a real document) stands for them, so the right card says the documents exist but are not part of the demo; its View opens the
  // "Not available in the demo" page and Download is caught by the demo's link guard. An unverified family stays unverified.
  const placeholder = (list) => (Array.isArray(list) && list.length ? [{ ...DEMO_DOCUMENT }] : []);
  const blockedDocs = (v) => ({ ...v, reason: v.available ? null : v.reason ?? null, family: placeholder(v.family), position: placeholder(v.position) });

  /** A single query value (a PIC token or a name) mapped like a recorded value, so a request matches the cleaned snapshot. */
  function value(v) {
    if (typeof v !== 'string') return v;
    if (tokens.has(v)) return tokens.get(v);
    return exact.get(v.trim().toLowerCase()) ?? v;
  }

  /** Returns a cleaned deep copy of a recorded response. */
  function clean(value, key = '') {
    if (typeof value === 'string') return text(value);
    if (Array.isArray(value)) {
      if (key === 'photos' || key === 'jobPictures' || key === 'latestProof') { stats.photosDropped += value.length; return []; }
      return value.map((v) => clean(v));
    }
    if (value && typeof value === 'object') {
      if (key === 'jobPicture') { stats.pictureRefsDropped++; return null; }
      if (key === 'sourceReferences' || ('family' in value && 'position' in value && 'available' in value)) { stats.drawingListsBlocked++; return blockedDocs(value); }
      const out = {};
      for (const [k, v] of Object.entries(value)) {
        if ((k === 'thumbUrl' || k === 'fullUrl' || k === 'photoId') && v) { stats.pictureRefsDropped++; out[k] = null; continue; }
        if (k === 'email' && v) { stats.emailsBlanked++; out[k] = null; continue; }
        out[k] = clean(v, k);
      }
      return out;
    }
    return value;
  }

  /** Throws when a source name, the recorder marker or a photo / file payload is still present in the serialized snapshot text. */
  function check(serialized) {
    const problems = [];
    const lower = serialized.toLowerCase();
    for (const p of people) {
      const re = new RegExp(`(?<![A-Za-z])${escape(p.name.toLowerCase())}(?![A-Za-z])`);
      if (re.test(lower)) problems.push(`person name "${p.name}" remains`);
    }
    if (lower.includes(RECORDER_MARKER.toLowerCase())) problems.push('recorder account marker remains');
    if (/\/fac\/photos\//i.test(serialized)) problems.push('FAC photo URL remains');
    if (/\/documents\/[0-9a-f-]{36}\/content/i.test(serialized)) problems.push('document content URL remains');
    if (/data:image\//i.test(serialized)) problems.push('inline image data remains');
    if (/"(thumbUrl|fullUrl)":"[^"]/.test(serialized)) problems.push('photo URL field remains');
    if (/"email":"[^"]/.test(serialized)) problems.push('e-mail value remains');
    if (/"photoId":"/.test(serialized)) problems.push('photo id remains');
    if (/"fileName":"[^"]*\.pdf"/i.test(serialized)) problems.push('drawing / manual file name remains');
    return problems;
  }

  return { clean, value, check, stats, people, roleOnly };
}
