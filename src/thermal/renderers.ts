import {
  clamp,
  DerivativesResult,
  DevicePresetKey,
  diverge,
  fmt,
  MapMode,
  ramp,
  SolveResult,
} from './solver';

export interface HeatCanvasMeta {
  label: string;
  legend: string;
  scaleLow: string;
  scaleHigh: string;
  diverging: boolean;
}

export function drawHeatCanvas(
  canvas: HTMLCanvasElement,
  result: SolveResult,
  derivatives: DerivativesResult,
  mode: MapMode
): HeatCanvasMeta {
  const ctxHeat = canvas.getContext('2d');
  const n = result.field.length;
  let data: number[] = result.field.flat();
  let diverging = false;
  let label = 'X–Y SURFACE / TEMPERATURE DISTRIBUTION';

  if (mode === 'dx') {
    data = derivatives.gx.flat();
    diverging = true;
    label = 'HORIZONTAL TEMPERATURE SLOPE / ∂T/∂x';
  } else if (mode === 'dy') {
    data = derivatives.gy.flat();
    diverging = true;
    label = 'VERTICAL TEMPERATURE SLOPE / ∂T/∂y';
  } else if (mode === 'gradient') {
    data = derivatives.gm.flat();
    label = 'TEMPERATURE GRADIENT MAGNITUDE / |∇T|';
  } else if (mode === 'source') {
    data = result.q.flat();
    label = 'VOLUMETRIC HEAT GENERATION / Q(x,y)';
  }

  let low = Math.min(...data);
  let high = Math.max(...data);
  if (diverging) {
    const abs = Math.max(Math.abs(low), Math.abs(high), 1e-10);
    low = -abs;
    high = abs;
  }

  if (ctxHeat) {
    const w = canvas.width;
    const h = canvas.height;
    const off = document.createElement('canvas');
    off.width = n;
    off.height = n;
    const oc = off.getContext('2d');
    if (oc) {
      const img = oc.createImageData(n, n);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const v = data[j * n + i];
          const u = high === low ? 0.5 : (v - low) / (high - low);
          const c = diverging ? diverge(u * 2 - 1) : ramp(u);
          const z = (j * n + i) * 4;
          img.data[z] = c[0];
          img.data[z + 1] = c[1];
          img.data[z + 2] = c[2];
          img.data[z + 3] = 255;
        }
      }
      oc.putImageData(img, 0, 0);
      ctxHeat.clearRect(0, 0, w, h);
      ctxHeat.imageSmoothingEnabled = true;
      ctxHeat.drawImage(off, 0, 0, w, h);
    }

    ctxHeat.strokeStyle = 'rgba(255,255,255,.14)';
    ctxHeat.lineWidth = 1;
    const step = Math.max(1, Math.floor(n / 8));
    for (let i = 0; i <= n; i += step) {
      const x = (i / n) * w;
      const y = (i / n) * h;
      ctxHeat.beginPath();
      ctxHeat.moveTo(x, 0);
      ctxHeat.lineTo(x, h);
      ctxHeat.stroke();
      ctxHeat.beginPath();
      ctxHeat.moveTo(0, y);
      ctxHeat.lineTo(w, y);
      ctxHeat.stroke();
    }

    if (mode === 'temperature') {
      const hx = (result.peakI / n) * w;
      const hy = (result.peakJ / n) * h;
      ctxHeat.beginPath();
      ctxHeat.arc(hx, hy, 11, 0, Math.PI * 2);
      ctxHeat.strokeStyle = '#fff';
      ctxHeat.lineWidth = 2;
      ctxHeat.stroke();
      ctxHeat.beginPath();
      ctxHeat.moveTo(hx - 19, hy);
      ctxHeat.lineTo(hx + 19, hy);
      ctxHeat.moveTo(hx, hy - 19);
      ctxHeat.lineTo(hx, hy + 19);
      ctxHeat.stroke();
    }
  }

  return {
    label,
    legend: mode === 'temperature' ? '°C / AFTER' : mode === 'source' ? 'W/m³' : '°C/mm',
    scaleLow: fmt(low, mode === 'temperature' ? 1 : 2),
    scaleHigh: fmt(high, mode === 'temperature' ? 1 : 2),
    diverging,
  };
}

interface Bounds {
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
}

function roundedPath(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function deviceBounds(type: DevicePresetKey): Bounds {
  if (type === 'phone') return { x: 230, y: 10, w: 160, h: 340, r: 27 };
  if (type === 'laptop') return { x: 70, y: 49, w: 480, h: 260, r: 22 };
  if (type === 'motherboard') return { x: 68, y: 28, w: 484, h: 318, r: 12 };
  if (type === 'circuit') return { x: 95, y: 42, w: 430, h: 286, r: 13 };
  if (type === 'gpu') return { x: 55, y: 78, w: 510, h: 220, r: 20 };
  if (type === 'cpu') return { x: 175, y: 54, w: 270, h: 255, r: 18 };
  return { x: 85, y: 42, w: 450, h: 286, r: 14 };
}

function drawDeviceDetails(ctx: CanvasRenderingContext2D, type: DevicePresetKey, b: Bounds) {
  const { x, y, w, h } = b;
  ctx.save();
  ctx.lineWidth = 2;
  ctx.strokeStyle = 'rgba(245,245,240,.65)';
  ctx.fillStyle = 'rgba(12,13,17,.44)';

  if (type === 'phone') {
    roundedPath(ctx, x + 7, y + 8, w - 14, h - 16, 22);
    ctx.stroke();
    roundedPath(ctx, x + w * 0.39, y + 13, w * 0.22, 5, 3);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(x + w * 0.5, y + h - 15, 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.font = '10px monospace';
    ctx.fillText('SoC', x + w * 0.58, y + h * 0.26);
    ctx.fillText('PMIC', x + w * 0.57, y + h * 0.73);
  } else if (type === 'laptop') {
    ctx.strokeStyle = 'rgba(245,245,240,.58)';
    roundedPath(ctx, x + 7, y + 7, w - 14, h - 14, 17);
    ctx.stroke();
    for (let row = 0; row < 4; row++) {
      for (let col = 0; col < 13; col++) {
        const kx = x + 48 + col * 29;
        const ky = y + 88 + row * 23;
        roundedPath(ctx, kx, ky, 21, 14, 3);
        ctx.strokeStyle = 'rgba(245,245,240,.28)';
        ctx.stroke();
      }
    }
    roundedPath(ctx, x + w * 0.35, y + h * 0.73, w * 0.3, h * 0.18, 8);
    ctx.strokeStyle = 'rgba(245,245,240,.5)';
    ctx.stroke();
    [0.29, 0.71].forEach((cx) => {
      ctx.beginPath();
      ctx.arc(x + w * cx, y + h * 0.29, 27, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,.6)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + w * cx, y + h * 0.29, 8, 0, Math.PI * 2);
      ctx.stroke();
    });
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.font = '10px monospace';
    ctx.fillText('CPU', x + w * 0.31, y + h * 0.18);
    ctx.fillText('GPU', x + w * 0.68, y + h * 0.18);
  } else if (type === 'motherboard') {
    roundedPath(ctx, x + 6, y + 6, w - 12, h - 12, 7);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.85)';
    ctx.strokeRect(x + w * 0.55, y + h * 0.2, w * 0.22, h * 0.28);
    ctx.strokeStyle = 'rgba(255,255,255,.45)';
    ctx.strokeRect(x + w * 0.575, y + h * 0.225, w * 0.17, h * 0.23);
    for (let i = 0; i < 4; i++) {
      ctx.strokeRect(x + w * (0.82 + i * 0.025), y + h * 0.13, 9, h * 0.42);
    }
    for (let i = 0; i < 3; i++) {
      roundedPath(ctx, x + w * 0.16, y + h * (0.66 + i * 0.09), w * 0.6, 12, 3);
      ctx.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const cx = x + w * (0.12 + (i % 6) * 0.12);
      const cy = y + h * (0.16 + Math.floor(i / 6) * 0.22);
      ctx.beginPath();
      ctx.arc(cx, cy, 5, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,.88)';
    ctx.font = '10px monospace';
    ctx.fillText('CPU SOCKET', x + w * 0.54, y + h * 0.17);
    ctx.fillText('RAM', x + w * 0.83, y + h * 0.61);
    ctx.fillText('PCIe', x + w * 0.17, y + h * 0.94);
  } else if (type === 'circuit' || type === 'power' || type === 'custom') {
    roundedPath(ctx, x + 5, y + 5, w - 10, h - 10, 8);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(100,225,190,.55)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const tx = x + w * (0.12 + i * 0.11);
      ctx.beginPath();
      ctx.moveTo(tx, y + h * 0.15);
      ctx.lineTo(tx, y + h * (0.35 + (i % 3) * 0.12));
      ctx.lineTo(x + w * 0.5, y + h * 0.52);
      ctx.stroke();
    }
    for (let i = 0; i < 14; i++) {
      const cx = x + w * (0.1 + (i % 7) * 0.13);
      const cy = y + h * (0.72 + Math.floor(i / 7) * 0.1);
      ctx.strokeRect(cx, cy, 18, 10);
    }
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.font = '10px monospace';
    ctx.fillText('POWER IC', x + w * 0.55, y + h * 0.42);
    ctx.fillText('REGULATOR', x + w * 0.11, y + h * 0.23);
  } else if (type === 'gpu') {
    roundedPath(ctx, x + 6, y + 6, w - 12, h - 12, 14);
    ctx.stroke();
    [0.27, 0.5, 0.73].forEach((cx) => {
      ctx.beginPath();
      ctx.arc(x + w * cx, y + h * 0.5, 48, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,.65)';
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(x + w * cx, y + h * 0.5, 12, 0, Math.PI * 2);
      ctx.stroke();
      for (let a = 0; a < 8; a++) {
        const ang = (a * Math.PI) / 4;
        ctx.beginPath();
        ctx.moveTo(x + w * cx + 16 * Math.cos(ang), y + h * 0.5 + 16 * Math.sin(ang));
        ctx.lineTo(x + w * cx + 39 * Math.cos(ang + 0.25), y + h * 0.5 + 39 * Math.sin(ang + 0.25));
        ctx.stroke();
      }
    });
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.font = '10px monospace';
    ctx.fillText('GPU DIE', x + w * 0.44, y + h * 0.93);
  } else {
    roundedPath(ctx, x + 6, y + 6, w - 12, h - 12, 12);
    ctx.stroke();
    ctx.strokeRect(x + w * 0.26, y + h * 0.2, w * 0.48, h * 0.58);
    for (let i = 0; i < 8; i++) {
      ctx.strokeRect(x + w * 0.17 + i * w * 0.085, y + h * 0.12, 7, 10);
      ctx.strokeRect(x + w * 0.17 + i * w * 0.085, y + h * 0.81, 7, 10);
    }
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.font = '10px monospace';
    ctx.fillText('PROCESSOR DIE', x + w * 0.31, y + h * 0.5);
  }
  ctx.restore();
}

export function drawDeviceThermal(
  canvas: HTMLCanvasElement,
  solved: SolveResult,
  lo: number,
  hi: number,
  tag: string,
  type: DevicePresetKey
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const n = solved.field.length;
  const b = deviceBounds(type);

  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#101115';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = 'rgba(255,255,255,.055)';
  ctx.lineWidth = 1;
  for (let gx = 0; gx <= w; gx += 31) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, h);
    ctx.stroke();
  }
  for (let gy = 0; gy <= h; gy += 31) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(w, gy);
    ctx.stroke();
  }

  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,.55)';
  ctx.shadowBlur = 22;
  ctx.shadowOffsetY = 12;
  roundedPath(ctx, b.x, b.y, b.w, b.h, b.r);
  ctx.fillStyle = '#33343a';
  ctx.fill();
  ctx.restore();

  const heat = document.createElement('canvas');
  heat.width = n;
  heat.height = n;
  const hctx = heat.getContext('2d');
  if (hctx) {
    const im = hctx.createImageData(n, n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const v = solved.field[j][i];
        const u = clamp((v - lo) / (hi - lo || 1), 0, 1);
        const c = ramp(u);
        const z = (j * n + i) * 4;
        im.data[z] = c[0];
        im.data[z + 1] = c[1];
        im.data[z + 2] = c[2];
        im.data[z + 3] = 255;
      }
    }
    hctx.putImageData(im, 0, 0);
    ctx.save();
    roundedPath(ctx, b.x + 5, b.y + 5, b.w - 10, b.h - 10, Math.max(3, b.r - 5));
    ctx.clip();
    ctx.globalAlpha = 0.91;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(heat, b.x + 5, b.y + 5, b.w - 10, b.h - 10);
    ctx.restore();
  }

  drawDeviceDetails(ctx, type, b);

  const hx = b.x + 5 + (solved.peakI / (n - 1)) * (b.w - 10);
  const hy = b.y + 5 + (solved.peakJ / (n - 1)) * (b.h - 10);
  ctx.beginPath();
  ctx.arc(hx, hy, 12, 0, Math.PI * 2);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(hx, hy, 3, 0, Math.PI * 2);
  ctx.fillStyle = '#fff';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(hx - 19, hy);
  ctx.lineTo(hx + 19, hy);
  ctx.moveTo(hx, hy - 19);
  ctx.lineTo(hx, hy + 19);
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,.92)';
  ctx.font = '10px monospace';
  ctx.fillText(tag + ' / ' + fmt(solved.peak, 1) + '°C', 18, 22);
  ctx.fillStyle = 'rgba(255,255,255,.6)';
  ctx.font = '9px monospace';
  ctx.fillText('MODELLED THERMAL OVERLAY · NOT AN IR CAMERA CAPTURE', 18, h - 13);
}

export function drawProfileCanvas(canvas: HTMLCanvasElement, baseline: SolveResult, result: SolveResult) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const row = Math.floor(result.field.length / 2);
  const a = baseline.field[row];
  const b = result.field[row];
  const vals = [...a, ...b];
  const min = Math.floor(Math.min(...vals) - 2);
  const max = Math.ceil(Math.max(...vals) + 2);
  const pad = { l: 40, r: 12, t: 22, b: 31 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  ctx.font = '10px DM Mono';
  ctx.fillStyle = '#9d9da4';
  ctx.strokeStyle = 'rgba(255,255,255,.13)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    const y = pad.t + (ph * i) / 4;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(w - pad.r, y);
    ctx.stroke();
    ctx.fillText((max - ((max - min) * i) / 4).toFixed(0), 4, y + 3);
  }

  const drawPath = (arr: number[], color: string, width: number) => {
    ctx.beginPath();
    arr.forEach((v, i) => {
      const x = pad.l + (pw * i) / (arr.length - 1);
      const y = pad.t + (ph * (max - v)) / (max - min || 1);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    });
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  };

  drawPath(a, '#ff754b', 2);
  drawPath(b, '#d9ff43', 2.5);
  ctx.fillStyle = '#9d9da4';
  ctx.fillText('0 mm', pad.l, h - 8);
  ctx.fillText(Math.round(result.params.width * 1000) + ' mm', w - 75, h - 8);
}

export function drawVariationCanvas(canvas: HTMLCanvasElement, baseline: SolveResult, result: SolveResult) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const row = Math.floor(result.field.length / 2);
  const a = baseline.field[row];
  const b = result.field[row];
  const delta = a.map((v, i) => v - b[i]);
  const maxAbs = Math.max(1, ...delta.map((v) => Math.abs(v)));
  const lo = -maxAbs * 1.12;
  const hi = maxAbs * 1.12;
  const pad = { l: 42, r: 12, t: 12, b: 30 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;
  const yOf = (v: number) => pad.t + (ph * (hi - v)) / (hi - lo);
  const zeroY = yOf(0);

  ctx.font = '9px DM Mono';
  ctx.lineWidth = 1;
  for (let i = 0; i < 5; i++) {
    const value = hi - ((hi - lo) * i) / 4;
    const y = pad.t + (ph * i) / 4;
    ctx.strokeStyle = 'rgba(255,255,255,.13)';
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(w - pad.r, y);
    ctx.stroke();
    ctx.fillStyle = '#9d9da4';
    ctx.fillText(value.toFixed(1), 4, y + 3);
  }

  ctx.strokeStyle = 'rgba(255,255,255,.35)';
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(pad.l, zeroY);
  ctx.lineTo(w - pad.r, zeroY);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  delta.forEach((v, i) => {
    const x = pad.l + (pw * i) / Math.max(1, delta.length - 1);
    const y = yOf(v);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.lineTo(w - pad.r, zeroY);
  ctx.lineTo(pad.l, zeroY);
  ctx.closePath();
  ctx.fillStyle = 'rgba(217,255,67,.14)';
  ctx.fill();

  ctx.beginPath();
  delta.forEach((v, i) => {
    const x = pad.l + (pw * i) / Math.max(1, delta.length - 1);
    const y = yOf(v);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.strokeStyle = '#d9ff43';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.fillStyle = '#9d9da4';
  ctx.fillText('0 mm', pad.l, h - 8);
  ctx.fillText(fmt(result.params.width * 1000, 0) + ' mm', w - 67, h - 8);
}

export function drawResidualCanvas(canvas: HTMLCanvasElement, result: SolveResult) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  const vals = result.trace.map((v) => Math.max(v.delta, 1e-12));
  const logs = vals.map((v) => Math.log10(v));
  const min = Math.min(...logs);
  const max = Math.max(...logs);
  const pad = { l: 40, r: 10, t: 10, b: 24 };
  const pw = w - pad.l - pad.r;
  const ph = h - pad.t - pad.b;

  ctx.strokeStyle = 'rgba(255,255,255,.13)';
  ctx.fillStyle = '#9d9da4';
  ctx.font = '9px DM Mono';
  for (let i = 0; i < 3; i++) {
    const y = pad.t + (ph * i) / 2;
    ctx.beginPath();
    ctx.moveTo(pad.l, y);
    ctx.lineTo(w - pad.r, y);
    ctx.stroke();
    ctx.fillText((max - ((max - min) * i) / 2).toFixed(1), 3, y + 3);
  }

  ctx.beginPath();
  logs.forEach((v, i) => {
    const x = pad.l + (pw * i) / Math.max(1, logs.length - 1);
    const y = pad.t + (ph * (max - v)) / (max - min || 1);
    if (i) ctx.lineTo(x, y);
    else ctx.moveTo(x, y);
  });
  ctx.strokeStyle = '#60d8df';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = '#9d9da4';
  ctx.fillText('ITERATIONS →', w - 90, h - 6);
}

export function drawOctavePreviews(
  canvases: (HTMLCanvasElement | null)[],
  baseline: SolveResult,
  result: SolveResult,
  derivatives: DerivativesResult
) {
  const wrap = (c: HTMLCanvasElement | null) => {
    if (!c) return null;
    const x = c.getContext('2d');
    if (!x) return null;
    return { c, x, w: c.width, h: c.height };
  };
  const g = canvases.map(wrap);
  const [g1, g2, g3, g4, g5, g6, g7] = g;
  if (!g1 || !g2 || !g3 || !g4 || !g5 || !g6 || !g7) return;

  type CtxBox = NonNullable<ReturnType<typeof wrap>>;
  const clear = (o: CtxBox) => {
    o.x.fillStyle = '#0f1014';
    o.x.fillRect(0, 0, o.w, o.h);
  };

  const heat = (
    o: CtxBox,
    field: number[][],
    lo: number,
    hi: number,
    fn: (u: number) => [number, number, number],
    mark: [number, number] | null
  ) => {
    const n = field.length;
    const off = document.createElement('canvas');
    off.width = n;
    off.height = n;
    const oc = off.getContext('2d');
    if (!oc) return;
    const img = oc.createImageData(n, n);
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        const u = hi === lo ? 0.5 : (field[j][i] - lo) / (hi - lo);
        const c = fn(u);
        const z = (j * n + i) * 4;
        img.data[z] = c[0];
        img.data[z + 1] = c[1];
        img.data[z + 2] = c[2];
        img.data[z + 3] = 255;
      }
    }
    oc.putImageData(img, 0, 0);
    o.x.imageSmoothingEnabled = true;
    o.x.drawImage(off, 0, 0, o.w, o.h);
    if (mark) {
      const hx = ((mark[0] + 0.5) / n) * o.w;
      const hy = ((mark[1] + 0.5) / n) * o.h;
      const x = o.x;
      x.strokeStyle = '#fff';
      x.lineWidth = 1.6;
      x.beginPath();
      x.arc(hx, hy, 7, 0, 6.283);
      x.moveTo(hx - 12, hy);
      x.lineTo(hx + 12, hy);
      x.moveTo(hx, hy - 12);
      x.lineTo(hx, hy + 12);
      x.stroke();
    }
  };

  const lines = (
    o: CtxBox,
    series: { v: number[]; color: string; fill?: string }[],
    lo: number,
    hi: number,
    fillIdx: number
  ) => {
    clear(o);
    const x = o.x;
    const pl = 30;
    const pr = 8;
    const pt = 10;
    const pb = 18;
    const pw = o.w - pl - pr;
    const ph = o.h - pt - pb;
    x.strokeStyle = 'rgba(255,255,255,.12)';
    x.fillStyle = '#8d8c95';
    x.font = '9px monospace';
    for (let i = 0; i < 4; i++) {
      const y = pt + (ph * i) / 3;
      x.beginPath();
      x.moveTo(pl, y);
      x.lineTo(o.w - pr, y);
      x.stroke();
      x.fillText((hi - ((hi - lo) * i) / 3).toFixed(0), 2, y + 3);
    }
    series.forEach((s, k) => {
      const pts = s.v.map((v, i) => [pl + (pw * i) / (s.v.length - 1), pt + (ph * (hi - v)) / (hi - lo || 1)]);
      if (k === fillIdx && s.fill) {
        x.beginPath();
        x.moveTo(pts[0][0], pt + ph);
        pts.forEach((p) => x.lineTo(p[0], p[1]));
        x.lineTo(pts[pts.length - 1][0], pt + ph);
        x.closePath();
        x.fillStyle = s.fill;
        x.fill();
      }
      x.beginPath();
      pts.forEach((p, i) => {
        if (i) x.lineTo(p[0], p[1]);
        else x.moveTo(p[0], p[1]);
      });
      x.strokeStyle = s.color;
      x.lineWidth = 2.2;
      x.stroke();
    });
  };

  const surface = (o: CtxBox, field: number[][], lo: number, hi: number) => {
    clear(o);
    const n = field.length;
    const step = Math.max(1, Math.floor(n / 22));
    const x = o.x;
    const P = (i: number, j: number, v: number): [number, number] => {
      const u = i / (n - 1) - 0.5;
      const w = j / (n - 1) - 0.5;
      const z = (v - lo) / (hi - lo || 1);
      return [o.w * 0.5 + (u - w) * o.w * 0.36, o.h * 0.78 + (u + w) * o.h * 0.17 - z * o.h * 0.52];
    };
    for (let j = n - 1; j >= 0; j -= step) {
      for (let i = 0; i < n - step; i += step) {
        const a = P(i, j, field[j][i]);
        const b = P(Math.min(n - 1, i + step), j, field[j][Math.min(n - 1, i + step)]);
        const c = ramp((field[j][i] - lo) / (hi - lo || 1));
        x.strokeStyle = `rgb(${c[0]},${c[1]},${c[2]})`;
        x.lineWidth = 1.5;
        x.beginPath();
        x.moveTo(a[0], a[1]);
        x.lineTo(b[0], b[1]);
        x.stroke();
      }
    }
    for (let i = 0; i < n; i += step) {
      x.beginPath();
      for (let j = 0; j < n; j++) {
        const p = P(i, j, field[j][i]);
        if (j) x.lineTo(p[0], p[1]);
        else x.moveTo(p[0], p[1]);
      }
      x.strokeStyle = 'rgba(255,255,255,.16)';
      x.lineWidth = 1;
      x.stroke();
    }
  };

  const bars = (o: CtxBox, vals: number[][], lo: number, hi: number, labels: string[]) => {
    clear(o);
    const x = o.x;
    const pl = 30;
    const pb = 26;
    const pt = 12;
    const ph = o.h - pt - pb;
    const groups = vals.length;
    const gw = (o.w - pl - 10) / groups;
    x.font = '9px monospace';
    vals.forEach((g2Vals, gi) => {
      g2Vals.forEach((v, bi) => {
        const bw = gw * 0.3;
        const bx = pl + gi * gw + gw * 0.18 + bi * (bw + 6);
        const bh = (ph * (v - lo)) / (hi - lo || 1);
        const by = pt + ph - bh;
        x.fillStyle = bi ? '#d9ff43' : '#ff7a4d';
        x.fillRect(bx, by, bw, bh);
        x.fillStyle = '#e8e7e0';
        x.fillText(v.toFixed(0), bx + 2, by - 3);
      });
      x.fillStyle = '#8d8c95';
      x.fillText(labels[gi], pl + gi * gw + gw * 0.3, o.h - 8);
    });
    x.strokeStyle = 'rgba(255,255,255,.18)';
    x.beginPath();
    x.moveTo(pl, pt + ph);
    x.lineTo(o.w - 6, pt + ph);
    x.stroke();
  };

  const n = result.field.length;
  const mid = Math.floor(n / 2);
  let lo = Infinity;
  let hi = -Infinity;
  for (const row of baseline.field) {
    for (const v of row) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }
  for (const row of result.field) {
    for (const v of row) {
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
  }

  heat(g1, baseline.field, lo, hi, ramp, [baseline.peakI, baseline.peakJ]);
  heat(g2, result.field, lo, hi, ramp, [result.peakI, result.peakJ]);
  const bl = baseline.field[mid];
  const al = result.field[mid];
  const dl = bl.map((v, i) => v - al[i]);
  lines(
    g3,
    [
      { v: bl, color: '#ff7a4d' },
      { v: al, color: '#d9ff43' },
    ],
    Math.min(...al, ...bl) - 2,
    Math.max(...bl, ...al) + 2,
    -1
  );
  const dmin = Math.min(0, ...dl);
  const dmax = Math.max(...dl) + 2;
  lines(g4, [{ v: dl, color: '#8ff0b0', fill: 'rgba(143,240,176,.2)' }], dmin, dmax, 0);

  let m = 1e-9;
  for (const r of derivatives.gx) {
    for (const v of r) m = Math.max(m, Math.abs(v));
  }
  heat(g5, derivatives.gx, -m, m, (u) => diverge(u * 2 - 1), null);
  surface(g6, result.field, lo, hi);
  bars(
    g7,
    [
      [baseline.peak, result.peak],
      [baseline.average, result.average],
    ],
    0,
    Math.max(baseline.peak, result.peak) * 1.12,
    ['PEAK T', 'MEAN T']
  );
}

export function pcbHint(cv: HTMLCanvasElement): { score: number; green: number; texture: number } {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d', { willReadFrequently: true });
  if (!x) return { score: 0, green: 0, texture: 0 };
  x.drawImage(cv, 0, 0, S, S);
  const d = x.getImageData(0, 0, S, S).data;
  const n = S * S;
  let green = 0;
  let edge = 0;
  const lum = (i: number) => 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];

  for (let i = 0; i < n; i++) {
    const r = d[i * 4] / 255;
    const g = d[i * 4 + 1] / 255;
    const b = d[i * 4 + 2] / 255;
    const mx = Math.max(r, g, b);
    const mn = Math.min(r, g, b);
    const df = mx - mn;
    const sat = mx ? df / mx : 0;
    let h = 0;
    if (df) {
      if (mx === r) h = 60 * (((g - b) / df) % 6);
      else if (mx === g) h = 60 * ((b - r) / df + 2);
      else h = 60 * ((r - g) / df + 4);
      if (h < 0) h += 360;
    }
    if (h >= 75 && h <= 175 && sat > 0.28 && mx > 0.15 && mx < 0.85) green++;
  }
  for (let yy = 0; yy < S - 1; yy++) {
    for (let xx = 0; xx < S - 1; xx++) {
      const i = (yy * S + xx) * 4;
      edge += Math.abs(lum(i) - lum(i + 4)) + Math.abs(lum(i) - lum(i + S * 4));
    }
  }
  edge /= S * S * 2 * 255;
  const gf = green / n;
  return {
    score: clamp((gf - 0.1) / 0.3, 0, 1) * clamp(edge / 0.045, 0, 1),
    green: gf,
    texture: edge,
  };
}
