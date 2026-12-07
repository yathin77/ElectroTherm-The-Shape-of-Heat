import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildValidatedRunPayload,
  sanitizeDisplayName,
  SavedThermalRun,
  sortThermalRunsDesc,
  ThermalRunInput,
  validateRunTitle,
} from './cloudValidation';

function validInput(overrides: Partial<ThermalRunInput> = {}): ThermalRunInput {
  return {
    uid: 'user_abc-123',
    title: '  GPU 180W Copper Test  ',
    preset: 'gpu',
    material: 'copper',
    source: 'hotspot',
    power: 180,
    fraction: 90,
    cooling: 75,
    ambient: 24,
    width: 190,
    height: 110,
    thickness: 4,
    mesh: 41,
    peakTemp: 71.432,
    avgTemp: 39.218,
    coolingImpact: 32.119,
    peakGradient: 2.3456,
    ...overrides,
  };
}

test('validateRunTitle trims whitespace and rejects empty or oversized strings', () => {
  const ok = validateRunTitle('  Laptop\tBaseline\nRun  ');
  assert.equal(ok.ok, true);
  if (ok.ok) assert.equal(ok.value, 'Laptop Baseline Run');

  assert.equal(validateRunTitle('   ').ok, false);
  assert.equal(validateRunTitle('A'.repeat(81)).ok, false);
  assert.equal(validateRunTitle('A'.repeat(80)).ok, true);
});

test('sanitizeDisplayName falls back cleanly on blank names and truncates long strings', () => {
  assert.equal(sanitizeDisplayName(''), 'Thermal Engineer');
  assert.equal(sanitizeDisplayName(null), 'Thermal Engineer');
  assert.equal(sanitizeDisplayName('  Alex Chen  '), 'Alex Chen');
  assert.equal(sanitizeDisplayName('Z'.repeat(120)).length, 80);
});

test('buildValidatedRunPayload normalizes valid simulation runs and rounds metrics', () => {
  const res = buildValidatedRunPayload(validInput());
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.value.title, 'GPU 180W Copper Test');
    assert.equal(res.value.peakTemp, 71.43);
    assert.equal(res.value.peakGradient, 2.346);
  }
});

test('buildValidatedRunPayload rejects out-of-bounds values, bad enums, and invalid UIDs', () => {
  assert.equal(buildValidatedRunPayload(validInput({ uid: '../evil' })).ok, false);
  assert.equal(buildValidatedRunPayload(validInput({ power: 300 })).ok, false);
  assert.equal(buildValidatedRunPayload(validInput({ power: Number.NaN })).ok, false);
  assert.equal(buildValidatedRunPayload(validInput({ mesh: 50 })).ok, false);
  assert.equal(buildValidatedRunPayload(validInput({ ambient: 90 })).ok, false);
  assert.equal(buildValidatedRunPayload(validInput({ peakGradient: -1 })).ok, false);
  assert.equal(
    buildValidatedRunPayload(validInput({ preset: 'reactor' as ThermalRunInput['preset'] })).ok,
    false
  );
});

test('sortThermalRunsDesc orders newest updated runs first deterministically', () => {
  const base = validInput();
  const runs: SavedThermalRun[] = [
    { ...base, id: 'run_b', createdAtMs: 100, updatedAtMs: 200 },
    { ...base, id: 'run_a', createdAtMs: 100, updatedAtMs: 500 },
    { ...base, id: 'run_c', createdAtMs: 100, updatedAtMs: 200 },
  ];
  const sorted = sortThermalRunsDesc(runs);
  assert.deepEqual(
    sorted.map((r) => r.id),
    ['run_a', 'run_b', 'run_c']
  );
});
