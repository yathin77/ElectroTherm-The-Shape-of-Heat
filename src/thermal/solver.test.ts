import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MATERIALS,
  PRESETS,
  calcDerivatives,
  coolingToH,
  diverge,
  ramp,
  scoreFromPredictions,
  solvePlate,
} from './solver';

test('laptop default solve matches reference before and after peak temperatures', () => {
  const p = PRESETS.laptop;
  const mat = MATERIALS[p.material];
  const baseParams = {
    n: 41,
    width: p.width / 1000,
    height: p.height / 1000,
    thickness: p.thickness / 1000,
    power: p.power,
    heatFraction: 0.9,
    ambient: 24,
    k: mat.k,
    h: 10,
    source: p.source,
    device: 'laptop' as const,
    hotspots: p.hotspots,
  };

  const before = solvePlate(baseParams);
  const after = solvePlate({ ...baseParams, h: coolingToH(p.cooling) });

  assert.ok(before.maxChange < 0.0001, 'before solve should converge');
  assert.ok(after.maxChange < 0.0001, 'after solve should converge');
  assert.ok(Math.abs(before.peak - 121.2) < 0.6, `expected ~121.2 C before, got ${before.peak}`);
  assert.ok(Math.abs(after.peak - 48.9) < 0.6, `expected ~48.9 C after, got ${after.peak}`);
  assert.ok(after.peak < before.peak, 'higher cooling must reduce peak temperature');
});

test('higher cooling monotonically reduces peak temperature', () => {
  const p = PRESETS.gpu;
  const mat = MATERIALS[p.material];
  const hs = [10, 40, 90, 160];
  const peaks = hs.map(
    (h) =>
      solvePlate({
        n: 25,
        width: p.width / 1000,
        height: p.height / 1000,
        thickness: p.thickness / 1000,
        power: p.power,
        heatFraction: 0.9,
        ambient: 24,
        k: mat.k,
        h,
        source: p.source,
        device: 'gpu',
        hotspots: p.hotspots,
      }).peak
  );

  for (let i = 1; i < peaks.length; i++) {
    assert.ok(peaks[i] < peaks[i - 1], `peak at h=${hs[i]} should be lower than at h=${hs[i - 1]}`);
  }
});

test('derivatives compute finite non-negative peak gradient', () => {
  const p = PRESETS.cpu;
  const res = solvePlate({
    n: 25,
    width: p.width / 1000,
    height: p.height / 1000,
    thickness: p.thickness / 1000,
    power: p.power,
    heatFraction: 0.9,
    ambient: 24,
    k: MATERIALS[p.material].k,
    h: coolingToH(p.cooling),
    source: p.source,
    device: 'cpu',
    hotspots: p.hotspots,
  });
  const d = calcDerivatives(res);
  assert.equal(d.gx.length, 25);
  assert.equal(d.gy.length, 25);
  assert.ok(d.peak > 0, 'gradient peak must be positive for heated plate');
});

test('color ramps clamp and interpolate valid RGB triplets', () => {
  const low = ramp(-1);
  const high = ramp(2);
  const zero = diverge(0);
  assert.deepEqual(low, [40, 56, 180]);
  assert.deepEqual(high, [222, 48, 48]);
  assert.deepEqual(zero, [242, 239, 225]);
});

test('scanner prediction scoring maps labels and PCB color hints accurately', () => {
  const phoneScore = scoreFromPredictions([{ className: 'cellular telephone', probability: 0.85 }], 0);
  assert.ok(phoneScore.phone > 0.8);
  const pcbScore = scoreFromPredictions([], 0.8);
  assert.ok(pcbScore.circuit > pcbScore.phone);
});
