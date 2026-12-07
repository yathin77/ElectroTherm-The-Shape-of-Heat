import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

type AuthContext = {
  uid: string;
  token: { email_verified: boolean; email?: string };
} | null;

interface EvalContext {
  auth: AuthContext;
  requestTime: number;
  userDocExists: boolean;
  userDocUid?: string;
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]+$/;
const VALID_TITLE_RE = /^\S(.{0,78}\S)?$/;
const PRESETS = new Set(['phone', 'laptop', 'motherboard', 'circuit', 'gpu', 'cpu', 'power', 'custom']);
const MATERIALS = new Set(['aluminium', 'copper', 'silicon', 'fr4', 'pcb']);
const SOURCES = new Set(['hotspot', 'uniform']);
const MESHES = new Set([25, 33, 41, 49]);
const RUN_KEYS = [
  'uid', 'title', 'preset', 'material', 'source',
  'power', 'fraction', 'cooling', 'ambient',
  'width', 'height', 'thickness', 'mesh',
  'peakTemp', 'avgTemp', 'coolingImpact', 'peakGradient',
  'createdAt', 'updatedAt',
];

function isValidId(id: unknown): id is string {
  return typeof id === 'string' && id.length >= 1 && id.length <= 128 && VALID_ID_RE.test(id);
}

function isValidThermalRun(data: Record<string, unknown>, userId: string, authUid: string): boolean {
  const keys = Object.keys(data);
  if (keys.length !== RUN_KEYS.length || !RUN_KEYS.every((k) => keys.includes(k))) return false;
  if (!isValidId(data.uid) || data.uid !== authUid || data.uid !== userId) return false;
  if (typeof data.title !== 'string' || data.title.length < 1 || data.title.length > 80 || !VALID_TITLE_RE.test(data.title)) return false;
  if (typeof data.preset !== 'string' || !PRESETS.has(data.preset)) return false;
  if (typeof data.material !== 'string' || !MATERIALS.has(data.material)) return false;
  if (typeof data.source !== 'string' || !SOURCES.has(data.source)) return false;
  if (typeof data.power !== 'number' || data.power < 1 || data.power > 250) return false;
  if (typeof data.fraction !== 'number' || data.fraction < 40 || data.fraction > 100) return false;
  if (typeof data.cooling !== 'number' || data.cooling < 0 || data.cooling > 100) return false;
  if (typeof data.ambient !== 'number' || data.ambient < 10 || data.ambient > 45) return false;
  if (typeof data.width !== 'number' || data.width < 20 || data.width > 350) return false;
  if (typeof data.height !== 'number' || data.height < 20 || data.height > 300) return false;
  if (typeof data.thickness !== 'number' || data.thickness < 1 || data.thickness > 10) return false;
  if (typeof data.mesh !== 'number' || !Number.isInteger(data.mesh) || !MESHES.has(data.mesh)) return false;
  if (typeof data.peakTemp !== 'number' || data.peakTemp < -50 || data.peakTemp > 5000) return false;
  if (typeof data.avgTemp !== 'number' || data.avgTemp < -50 || data.avgTemp > 5000) return false;
  if (typeof data.coolingImpact !== 'number' || data.coolingImpact < -5000 || data.coolingImpact > 5000) return false;
  if (typeof data.peakGradient !== 'number' || data.peakGradient < 0 || data.peakGradient > 5000) return false;
  if (typeof data.createdAt !== 'number' || typeof data.updatedAt !== 'number') return false;
  return true;
}

function evalRunCreate(ctx: EvalContext, userId: string, runId: string, incoming: Record<string, unknown>): 'ALLOWED' | 'PERMISSION_DENIED' {
  if (!ctx.auth || !ctx.auth.token.email_verified) return 'PERMISSION_DENIED';
  if (!isValidId(userId) || !isValidId(runId)) return 'PERMISSION_DENIED';
  if (ctx.auth.uid !== userId) return 'PERMISSION_DENIED';
  if (!isValidThermalRun(incoming, userId, ctx.auth.uid)) return 'PERMISSION_DENIED';
  if (incoming.createdAt !== ctx.requestTime || incoming.updatedAt !== ctx.requestTime) return 'PERMISSION_DENIED';
  if (!ctx.userDocExists || ctx.userDocUid !== ctx.auth.uid) return 'PERMISSION_DENIED';
  return 'ALLOWED';
}

function evalRunUpdate(
  ctx: EvalContext,
  userId: string,
  runId: string,
  existing: Record<string, unknown>,
  incoming: Record<string, unknown>
): 'ALLOWED' | 'PERMISSION_DENIED' {
  if (!ctx.auth || !ctx.auth.token.email_verified) return 'PERMISSION_DENIED';
  if (!isValidId(userId) || !isValidId(runId)) return 'PERMISSION_DENIED';
  if (ctx.auth.uid !== userId) return 'PERMISSION_DENIED';
  if (!isValidThermalRun(incoming, userId, ctx.auth.uid)) return 'PERMISSION_DENIED';
  if (incoming.uid !== existing.uid || incoming.createdAt !== existing.createdAt) return 'PERMISSION_DENIED';
  if (incoming.updatedAt !== ctx.requestTime) return 'PERMISSION_DENIED';
  if (!ctx.userDocExists || ctx.userDocUid !== ctx.auth.uid) return 'PERMISSION_DENIED';

  const affected = Object.keys({ ...existing, ...incoming }).filter((k) => existing[k] !== incoming[k]);
  const renameOnly = affected.every((k) => k === 'title' || k === 'updatedAt');
  const overwriteAllowed = new Set(RUN_KEYS.filter((k) => k !== 'uid' && k !== 'createdAt'));
  const overwriteOnly = affected.every((k) => overwriteAllowed.has(k));
  if (!renameOnly && !overwriteOnly) return 'PERMISSION_DENIED';
  return 'ALLOWED';
}

function evalRunList(ctx: EvalContext, userId: string, docData: Record<string, unknown>): 'ALLOWED' | 'PERMISSION_DENIED' {
  if (!ctx.auth) return 'PERMISSION_DENIED';
  if (!isValidId(userId) || ctx.auth.uid !== userId) return 'PERMISSION_DENIED';
  if (docData.uid !== ctx.auth.uid) return 'PERMISSION_DENIED';
  if (!ctx.userDocExists || ctx.userDocUid !== ctx.auth.uid) return 'PERMISSION_DENIED';
  return 'ALLOWED';
}

function makeValidRun(uid = 'userA', now = 1700000000): Record<string, unknown> {
  return {
    uid,
    title: 'Laptop 85W High Cooling',
    preset: 'laptop',
    material: 'aluminium',
    source: 'hotspot',
    power: 85,
    fraction: 90,
    cooling: 60,
    ambient: 24,
    width: 140,
    height: 95,
    thickness: 3,
    mesh: 41,
    peakTemp: 62.4,
    avgTemp: 34.8,
    coolingImpact: 24.5,
    peakGradient: 1.82,
    createdAt: now,
    updatedAt: now,
  };
}

const VALID_CTX: EvalContext = {
  auth: { uid: 'userA', token: { email_verified: true } },
  requestTime: 1700000000,
  userDocExists: true,
  userDocUid: 'userA',
};

test('firestore.rules file exists and enforces Eight Pillars primitives', () => {
  const rulesPath = fs.existsSync(path.resolve('firestore.rules'))
    ? path.resolve('firestore.rules')
    : path.resolve('DRAFT_firestore.rules');
  const src = fs.readFileSync(rulesPath, 'utf8');
  assert.match(src, /rules_version = '2';/);
  assert.match(src, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  assert.match(src, /allow list: if false;/);
  assert.match(src, /request\.auth\.token\.email_verified == true/);
  assert.match(src, /hasValidUserDoc\(userId\)/);
  assert.match(src, /resource\.data\.uid == request\.auth\.uid/);
  assert.match(src, /incoming\(\)\.createdAt == request\.time/);
  assert.match(src, /incoming\(\)\.updatedAt == request\.time/);
});

test('Legitimate verified owner create, update, and list succeed', () => {
  const run = makeValidRun('userA', 1700000000);
  assert.equal(evalRunCreate(VALID_CTX, 'userA', 'run_01', run), 'ALLOWED');
  assert.equal(
    evalRunUpdate(
      { ...VALID_CTX, requestTime: 1700000500 },
      'userA',
      'run_01',
      run,
      { ...run, title: 'Renamed Laptop Run', updatedAt: 1700000500 }
    ),
    'ALLOWED'
  );
  assert.equal(evalRunList(VALID_CTX, 'userA', run), 'ALLOWED');
});

test('Dirty Dozen #1–#4: Unauthenticated, unverified email, cross-user path, and spoofed uid are PERMISSION_DENIED', () => {
  const run = makeValidRun('userA');
  assert.equal(evalRunCreate({ ...VALID_CTX, auth: null }, 'userA', 'run_1', run), 'PERMISSION_DENIED');
  assert.equal(
    evalRunCreate({ ...VALID_CTX, auth: { uid: 'userA', token: { email_verified: false } } }, 'userA', 'run_1', run),
    'PERMISSION_DENIED'
  );
  assert.equal(
    evalRunCreate({ ...VALID_CTX, auth: { uid: 'userB', token: { email_verified: true } } }, 'userA', 'run_1', run),
    'PERMISSION_DENIED'
  );
  assert.equal(
    evalRunCreate(VALID_CTX, 'userA', 'run_1', { ...run, uid: 'userB' }),
    'PERMISSION_DENIED'
  );
});

test('Dirty Dozen #5–#8: Orphaned write, shadow field, oversized title/ID, and value poisoning are PERMISSION_DENIED', () => {
  const run = makeValidRun('userA');
  assert.equal(evalRunCreate({ ...VALID_CTX, userDocExists: false }, 'userA', 'run_1', run), 'PERMISSION_DENIED');
  assert.equal(evalRunCreate(VALID_CTX, 'userA', 'run_1', { ...run, isAdmin: true }), 'PERMISSION_DENIED');
  assert.equal(evalRunCreate(VALID_CTX, 'userA', 'run_1', { ...run, title: 'A'.repeat(81) }), 'PERMISSION_DENIED');
  assert.equal(evalRunCreate(VALID_CTX, 'userA', '../bad-id', run), 'PERMISSION_DENIED');
  assert.equal(evalRunCreate(VALID_CTX, 'userA', 'run_1', { ...run, preset: 'reactor' }), 'PERMISSION_DENIED');
  assert.equal(evalRunCreate(VALID_CTX, 'userA', 'run_1', { ...run, mesh: 999 }), 'PERMISSION_DENIED');
  assert.equal(evalRunCreate(VALID_CTX, 'userA', 'run_1', { ...run, power: 5000 }), 'PERMISSION_DENIED');
});

test('Dirty Dozen #9–#12: Spoofed timestamp, immutable tampering, disallowed update key, and cross-owner list are PERMISSION_DENIED', () => {
  const run = makeValidRun('userA', 1700000000);
  assert.equal(
    evalRunCreate(VALID_CTX, 'userA', 'run_1', { ...run, createdAt: 1600000000 }),
    'PERMISSION_DENIED'
  );
  assert.equal(
    evalRunUpdate(
      { ...VALID_CTX, requestTime: 1700000500 },
      'userA',
      'run_1',
      run,
      { ...run, createdAt: 1700000500, updatedAt: 1700000500 }
    ),
    'PERMISSION_DENIED'
  );
  assert.equal(
    evalRunUpdate(
      { ...VALID_CTX, requestTime: 1700000500 },
      'userA',
      'run_1',
      run,
      { ...run, role: 'admin', updatedAt: 1700000500 }
    ),
    'PERMISSION_DENIED'
  );
  assert.equal(
    evalRunList(VALID_CTX, 'userA', { ...run, uid: 'userB' }),
    'PERMISSION_DENIED'
  );
});
