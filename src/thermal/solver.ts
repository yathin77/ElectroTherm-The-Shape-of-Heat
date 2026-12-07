export type MaterialKey = 'aluminium' | 'copper' | 'silicon' | 'fr4' | 'pcb';
export type DevicePresetKey =
  | 'phone'
  | 'laptop'
  | 'motherboard'
  | 'circuit'
  | 'gpu'
  | 'cpu'
  | 'power'
  | 'custom';
export type SourcePattern = 'hotspot' | 'uniform';
export type MapMode = 'temperature' | 'dx' | 'dy' | 'gradient' | 'source';

export interface MaterialSpec {
  k: number;
  rho: number;
  cp: number;
  label: string;
}

export interface DevicePreset {
  label: string;
  description: string;
  power: number;
  material: MaterialKey;
  width: number;
  height: number;
  thickness: number;
  source: SourcePattern;
  cooling: number;
  hotspots: [number, number, number][];
}

export interface SolverParams {
  n: number;
  width: number;
  height: number;
  thickness: number;
  power: number;
  heatFraction: number;
  ambient: number;
  k: number;
  h: number;
  source: SourcePattern;
  device: DevicePresetKey;
  hotspots: [number, number, number][];
}

export interface TraceEntry {
  iteration: number;
  delta: number;
}

export interface SolveResult {
  field: number[][];
  q: number[][];
  peak: number;
  min: number;
  average: number;
  peakI: number;
  peakJ: number;
  peakX: number;
  peakY: number;
  iterations: number;
  maxChange: number;
  residual: number;
  trace: TraceEntry[];
  dx: number;
  dy: number;
  heatPower: number;
  params: SolverParams;
  maxQ: number;
}

export interface DerivativesResult {
  gx: number[][];
  gy: number[][];
  gm: number[][];
  peak: number;
}

export const MATERIALS: Record<MaterialKey, MaterialSpec> = {
  aluminium: { k: 205, rho: 2700, cp: 900, label: 'Aluminium' },
  copper: { k: 385, rho: 8960, cp: 385, label: 'Copper' },
  silicon: { k: 130, rho: 2330, cp: 700, label: 'Silicon' },
  fr4: { k: 0.3, rho: 1850, cp: 1100, label: 'FR-4 laminate' },
  pcb: { k: 18, rho: 2200, cp: 850, label: 'PCB assembly (effective in-plane)' },
};

export const PRESETS: Record<DevicePresetKey, DevicePreset> = {
  phone: {
    label: 'SMARTPHONE',
    description:
      'Smartphone top view. The strongest source represents the application processor / power-management region; a smaller source approximates charging and battery electronics.',
    power: 8,
    material: 'pcb',
    width: 70,
    height: 145,
    thickness: 5.5,
    source: 'hotspot',
    cooling: 42,
    hotspots: [
      [0.52, 0.25, 1],
      [0.52, 0.73, 0.22],
    ],
  },
  laptop: {
    label: 'LAPTOP',
    description:
      'Laptop chassis top view. Weighted heat sources approximate the processor and graphics / power-delivery regions beneath the keyboard deck.',
    power: 85,
    material: 'pcb',
    width: 300,
    height: 205,
    thickness: 4.5,
    source: 'hotspot',
    cooling: 72,
    hotspots: [
      [0.32, 0.39, 0.85],
      [0.68, 0.39, 0.58],
    ],
  },
  motherboard: {
    label: 'DESKTOP MOTHERBOARD',
    description:
      'Motherboard top view with a CPU socket region, VRM area and secondary chipset source. The PCB value uses an approximate effective in-plane conductivity for a copper-layer assembly.',
    power: 120,
    material: 'pcb',
    width: 305,
    height: 244,
    thickness: 1.8,
    source: 'hotspot',
    cooling: 72,
    hotspots: [
      [0.66, 0.37, 1],
      [0.31, 0.34, 0.28],
      [0.54, 0.76, 0.2],
    ],
  },
  circuit: {
    label: 'CIRCUIT BOARD',
    description:
      'Compact circuit-board top view. A main power IC and secondary regulator are represented by separate heat-source zones.',
    power: 25,
    material: 'pcb',
    width: 100,
    height: 70,
    thickness: 1.6,
    source: 'hotspot',
    cooling: 52,
    hotspots: [
      [0.54, 0.48, 1],
      [0.25, 0.27, 0.25],
    ],
  },
  gpu: {
    label: 'GRAPHICS CARD',
    description:
      'Graphics card top view with a high-power GPU package and smaller power-delivery sources near the board edge. The PCB assembly preset uses an estimated effective in-plane conductivity.',
    power: 180,
    material: 'pcb',
    width: 270,
    height: 115,
    thickness: 8,
    source: 'hotspot',
    cooling: 82,
    hotspots: [
      [0.5, 0.51, 1],
      [0.18, 0.51, 0.18],
      [0.82, 0.51, 0.18],
    ],
  },
  cpu: {
    label: 'CPU MODULE',
    description:
      'Processor package with a concentrated central die hotspot. Silicon is used as the simplified die material in this equivalent-plate example.',
    power: 95,
    material: 'silicon',
    width: 80,
    height: 80,
    thickness: 3,
    source: 'hotspot',
    cooling: 78,
    hotspots: [[0.5, 0.5, 1]],
  },
  power: {
    label: 'POWER ELECTRONICS BOARD',
    description:
      'Power-conversion board with a switching-device hotspot and a secondary inductor / regulator source.',
    power: 45,
    material: 'pcb',
    width: 120,
    height: 80,
    thickness: 2,
    source: 'hotspot',
    cooling: 58,
    hotspots: [
      [0.68, 0.35, 1],
      [0.32, 0.66, 0.42],
    ],
  },
  custom: {
    label: 'CUSTOM DEVICE',
    description:
      'Custom rectangular equivalent plate. Adjust dimensions, material, power and cooling to describe your own component.',
    power: 40,
    material: 'aluminium',
    width: 100,
    height: 80,
    thickness: 3,
    source: 'hotspot',
    cooling: 60,
    hotspots: [[0.5, 0.5, 1]],
  },
};

export const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));

export const fmt = (v: number, d = 1): string => (Number.isFinite(v) ? v.toFixed(d) : '—');

export const coolingToH = (coolingPct: number): number => 10 + 1.7 * coolingPct;

export function buildSource(p: SolverParams, dx: number, dy: number): { q: Float64Array; heatPower: number } {
  const n = p.n;
  const weights = new Float64Array(n * n);
  let sumArea = 0;
  const sigmaX = (n - 1) * 0.105;
  const sigmaY = (n - 1) * 0.105;

  for (let j = 1; j < n - 1; j++) {
    for (let i = 1; i < n - 1; i++) {
      let w = 1;
      if (p.source === 'hotspot') {
        w = 0;
        for (const h of p.hotspots) {
          const cx = clamp(h[0], 0.05, 0.95) * (n - 1);
          const cy = clamp(h[1], 0.05, 0.95) * (n - 1);
          const weight = h[2] || 1;
          const rx = (i - cx) / sigmaX;
          const ry = (j - cy) / sigmaY;
          w += weight * Math.exp(-0.5 * (rx * rx + ry * ry));
        }
      }
      weights[j * n + i] = w;
      sumArea += w * dx * dy;
    }
  }

  const heatPower = p.power * p.heatFraction;
  const q = new Float64Array(n * n);
  for (let z = 0; z < q.length; z++) {
    q[z] = (heatPower * weights[z]) / (sumArea * p.thickness);
  }
  return { q, heatPower };
}

export function solvePlate(p: SolverParams): SolveResult {
  const n = p.n;
  const dx = p.width / (n - 1);
  const dy = p.height / (n - 1);
  const t = p.thickness;
  const k = p.k;
  const sink = (2 * p.h) / (k * t);
  const invDx2 = 1 / (dx * dx);
  const invDy2 = 1 / (dy * dy);
  const { q, heatPower } = buildSource(p, dx, dy);

  const T = new Float64Array(n * n);
  T.fill(p.ambient);

  const maxIter = 12000;
  const tolerance = 0.0001;
  const omega = 1.55;
  const trace: TraceEntry[] = [];
  let maxChange = Infinity;
  let iterations = 0;

  for (let iter = 1; iter <= maxIter; iter++) {
    maxChange = 0;
    for (let j = 1; j < n - 1; j++) {
      for (let i = 1; i < n - 1; i++) {
        const z = j * n + i;
        const neighbours = (T[z - 1] + T[z + 1]) * invDx2 + (T[z - n] + T[z + n]) * invDy2;
        const candidate = (neighbours + q[z] / k + sink * p.ambient) / (2 * invDx2 + 2 * invDy2 + sink);
        const next = T[z] + omega * (candidate - T[z]);
        const delta = Math.abs(next - T[z]);
        if (delta > maxChange) maxChange = delta;
        T[z] = next;
      }
    }
    iterations = iter;
    if (iter === 1 || iter % 10 === 0) {
      trace.push({ iteration: iter, delta: maxChange });
    }
    if (maxChange < tolerance) break;
  }

  const field = Array.from({ length: n }, (_, j) => Array.from(T.slice(j * n, (j + 1) * n)));
  let peak = -Infinity;
  let peakI = 0;
  let peakJ = 0;
  let sum = 0;
  let min = Infinity;
  let maxQ = 0;

  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const v = field[j][i];
      sum += v;
      if (v > peak) {
        peak = v;
        peakI = i;
        peakJ = j;
      }
      if (v < min) min = v;
      if (q[j * n + i] > maxQ) maxQ = q[j * n + i];
    }
  }

  let residual = 0;
  for (let j = 1; j < n - 1; j++) {
    for (let i = 1; i < n - 1; i++) {
      const z = j * n + i;
      const lap = (T[z - 1] - 2 * T[z] + T[z + 1]) * invDx2 + (T[z - n] - 2 * T[z] + T[z + n]) * invDy2;
      const r = Math.abs(k * lap + q[z] - ((2 * p.h) / t) * (T[z] - p.ambient));
      if (r > residual) residual = r;
    }
  }

  return {
    field,
    q: Array.from({ length: n }, (_, j) => Array.from(q.slice(j * n, (j + 1) * n))),
    peak,
    min,
    average: sum / (n * n),
    peakI,
    peakJ,
    peakX: peakI * dx * 1000,
    peakY: peakJ * dy * 1000,
    iterations,
    maxChange,
    residual,
    trace,
    dx,
    dy,
    heatPower,
    params: p,
    maxQ,
  };
}

export function calcDerivatives(r: SolveResult): DerivativesResult {
  const f = r.field;
  const n = f.length;
  const dx = r.dx * 1000;
  const dy = r.dy * 1000;
  const gx = Array.from({ length: n }, () => Array<number>(n).fill(0));
  const gy = Array.from({ length: n }, () => Array<number>(n).fill(0));
  const gm = Array.from({ length: n }, () => Array<number>(n).fill(0));

  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x =
        i === 0
          ? (f[j][i + 1] - f[j][i]) / dx
          : i === n - 1
            ? (f[j][i] - f[j][i - 1]) / dx
            : (f[j][i + 1] - f[j][i - 1]) / (2 * dx);
      const y =
        j === 0
          ? (f[j + 1][i] - f[j][i]) / dy
          : j === n - 1
            ? (f[j][i] - f[j - 1][i]) / dy
            : (f[j + 1][i] - f[j - 1][i]) / (2 * dy);
      gx[j][i] = x;
      gy[j][i] = y;
      gm[j][i] = Math.hypot(x, y);
    }
  }

  let peak = 0;
  for (const row of gm) {
    for (const v of row) peak = Math.max(peak, v);
  }
  return { gx, gy, gm, peak };
}

const STOPS: [number, [number, number, number]][] = [
  [0, [40, 56, 180]],
  [0.22, [36, 174, 206]],
  [0.45, [106, 216, 168]],
  [0.63, [217, 234, 105]],
  [0.81, [255, 148, 58]],
  [1, [222, 48, 48]],
];

export function ramp(v: number): [number, number, number] {
  const clamped = clamp(v, 0, 1);
  let z = 0;
  while (z < STOPS.length - 2 && clamped > STOPS[z + 1][0]) z++;
  const [a, ca] = STOPS[z];
  const [b, cb] = STOPS[z + 1];
  const f = (clamped - a) / (b - a);
  return [
    Math.round(ca[0] + (cb[0] - ca[0]) * f),
    Math.round(ca[1] + (cb[1] - ca[1]) * f),
    Math.round(ca[2] + (cb[2] - ca[2]) * f),
  ];
}

export function diverge(v: number): [number, number, number] {
  const c1: [number, number, number] = [48, 89, 201];
  const c2: [number, number, number] = [242, 239, 225];
  const c3: [number, number, number] = [255, 103, 56];
  const clamped = clamp(v, -1, 1);
  const a = clamped < 0 ? c1 : c2;
  const b = clamped < 0 ? c2 : c3;
  const f = clamped < 0 ? clamped + 1 : clamped;
  return [
    Math.round(a[0] + (b[0] - a[0]) * f),
    Math.round(a[1] + (b[1] - a[1]) * f),
    Math.round(a[2] + (b[2] - a[2]) * f),
  ];
}

export interface Prediction {
  className: string;
  probability: number;
}

const SCANNER_MAP: [string, [DevicePresetKey, number][]][] = [
  ['cellular telephone', [['phone', 1]]],
  ['cellphone', [['phone', 1]]],
  ['mobile phone', [['phone', 1]]],
  ['smartphone', [['phone', 1]]],
  ['hand-held computer', [['phone', 0.9]]],
  ['ipod', [['phone', 0.6]]],
  ['laptop', [['laptop', 1]]],
  ['notebook', [['laptop', 1]]],
  [
    'computer keyboard',
    [
      ['laptop', 0.5],
      ['motherboard', 0.25],
    ],
  ],
  [
    'space bar',
    [
      ['laptop', 0.5],
      ['motherboard', 0.2],
    ],
  ],
  ['monitor', [['laptop', 0.35]]],
  ['screen', [['laptop', 0.3]]],
  ['television', [['laptop', 0.2]]],
  [
    'mouse',
    [
      ['laptop', 0.2],
      ['motherboard', 0.2],
    ],
  ],
  [
    'desktop computer',
    [
      ['motherboard', 0.7],
      ['cpu', 0.25],
      ['gpu', 0.2],
    ],
  ],
  [
    'modem',
    [
      ['circuit', 0.7],
      ['power', 0.2],
    ],
  ],
  ['oscilloscope', [['circuit', 0.8]]],
  ['radio', [['circuit', 0.5]]],
  ['hard disc', [['circuit', 0.6]]],
  ['calculator', [['circuit', 0.5]]],
  [
    'remote control',
    [
      ['circuit', 0.4],
      ['phone', 0.2],
    ],
  ],
  ['digital clock', [['circuit', 0.4]]],
  ['digital watch', [['circuit', 0.3]]],
  ['cassette player', [['circuit', 0.5]]],
  ['cd player', [['circuit', 0.4]]],
  ['joystick', [['circuit', 0.3]]],
  ['projector', [['circuit', 0.3]]],
  [
    'electric fan',
    [
      ['gpu', 0.4],
      ['cpu', 0.3],
    ],
  ],
  [
    'switch',
    [
      ['power', 0.4],
      ['circuit', 0.3],
    ],
  ],
  [
    'loudspeaker',
    [
      ['power', 0.3],
      ['circuit', 0.3],
    ],
  ],
  ['microwave', [['power', 0.3]]],
  ['radiator', [['power', 0.3]]],
  ['power drill', [['power', 0.2]]],
];

export function scoreFromPredictions(
  preds: Prediction[] | null | undefined,
  hint: number
): Record<DevicePresetKey, number> {
  const sc: Record<DevicePresetKey, number> = {
    phone: 0,
    laptop: 0,
    motherboard: 0,
    circuit: 0,
    gpu: 0,
    cpu: 0,
    power: 0,
    custom: 0,
  };
  (preds || []).forEach((p) => {
    const name = String(p.className).toLowerCase();
    SCANNER_MAP.forEach(([key, list]) => {
      if (name.indexOf(key) > -1) {
        list.forEach(([d, w]) => {
          sc[d] += p.probability * w;
        });
      }
    });
  });
  if (hint > 0.2) {
    sc.circuit += 0.45 * hint;
    sc.motherboard += 0.28 * hint;
    sc.gpu += 0.18 * hint;
    sc.power += 0.15 * hint;
  }
  return sc;
}

export function buildCsvRows(result: SolveResult, derivatives: DerivativesResult): string {
  const rows = [
    'x_mm,y_mm,temperature_C,dT_dx_C_per_mm,dT_dy_C_per_mm,gradient_C_per_mm,heat_generation_W_per_m3',
  ];
  for (let j = 0; j < result.field.length; j++) {
    for (let i = 0; i < result.field.length; i++) {
      rows.push(
        [
          fmt(i * result.dx * 1000, 4),
          fmt(j * result.dy * 1000, 4),
          fmt(result.field[j][i], 6),
          fmt(derivatives.gx[j][i], 6),
          fmt(derivatives.gy[j][i], 6),
          fmt(derivatives.gm[j][i], 6),
          result.q[j][i].toExponential(6),
        ].join(',')
      );
    }
  }
  return rows.join('\n');
}
