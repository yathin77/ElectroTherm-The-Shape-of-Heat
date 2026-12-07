import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  buildCsvRows,
  calcDerivatives,
  clamp,
  coolingToH,
  DerivativesResult,
  DevicePresetKey,
  fmt,
  MapMode,
  MaterialKey,
  MATERIALS,
  PRESETS,
  solvePlate,
  SolveResult,
  SourcePattern,
} from './thermal/solver';
import {
  drawDeviceThermal,
  drawHeatCanvas,
  drawProfileCanvas,
  drawResidualCanvas,
  drawVariationCanvas,
  HeatCanvasMeta,
} from './thermal/renderers';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import { doc, getDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { sanitizeDisplayName, SavedThermalRun } from './thermal/cloudValidation';
import { initScrollAnimations } from './thermal/scrollAnimations';
import { CloudRunsPanel } from './components/CloudRunsPanel';
import { DEVICE_INFO, DeviceScannerModal } from './components/DeviceScannerModal';
import { OctaveSection } from './components/OctaveSection';

interface LabConfig {
  preset: DevicePresetKey;
  power: number;
  fraction: number;
  cooling: number;
  ambient: number;
  material: MaterialKey;
  source: SourcePattern;
  width: number;
  height: number;
  thickness: number;
  mesh: number;
}

const DEFAULT_PRESET = PRESETS.laptop;

const INITIAL_CONFIG: LabConfig = {
  preset: 'laptop',
  power: DEFAULT_PRESET.power,
  fraction: 90,
  cooling: DEFAULT_PRESET.cooling,
  ambient: 24,
  material: DEFAULT_PRESET.material,
  source: DEFAULT_PRESET.source,
  width: DEFAULT_PRESET.width,
  height: DEFAULT_PRESET.height,
  thickness: DEFAULT_PRESET.thickness,
  mesh: 41,
};

const TICKER_ITEMS = [
  '∂T/∂x',
  'FINITE DIFFERENCE',
  'HOTSPOT',
  'GNU OCTAVE',
  '∂T/∂y',
  'SOR SOLVER',
  'COOLING',
  'LAPTOP',
  'GPU',
  'SMARTPHONE',
  'MOTHERBOARD',
  'CIRCUIT BOARD',
  'CPU',
  'HEAT HAS A PATTERN',
  '∇²T',
];

export default function App() {
  const [config, setConfig] = useState<LabConfig>(INITIAL_CONFIG);
  const [mapMode, setMapMode] = useState<MapMode>('temperature');
  const [solved, setSolved] = useState<{
    baseline: SolveResult;
    result: SolveResult;
    derivatives: DerivativesResult;
  } | null>(null);
  const [heatMeta, setHeatMeta] = useState<HeatCanvasMeta>({
    label: 'X–Y SURFACE / TEMPERATURE DISTRIBUTION',
    legend: '°C / AFTER',
    scaleLow: 'COOL',
    scaleHigh: 'HOT',
    diverging: false,
  });
  const [scannerOpen, setScannerOpen] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [fatalError, setFatalError] = useState<Error | null>(null);
  const [toast, setToast] = useState<{ visible: boolean; text: string }>({
    visible: false,
    text: 'Analysis updated ✓',
  });

  const beforeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const afterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const heatmapCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const profileCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const variationCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const residualCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const debounceRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((text = 'Analysis updated ✓', duration = 1800) => {
    setToast({ visible: true, text });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => {
      setToast((prev) => ({ ...prev, visible: false }));
    }, duration);
  }, []);

  const runSimulation = useCallback(
    (cfg: LabConfig, announce = false) => {
      const mat = MATERIALS[cfg.material];
      const profile = PRESETS[cfg.preset] || PRESETS.custom;
      const params = {
        n: cfg.mesh,
        width: clamp(cfg.width || 100, 20, 350) / 1000,
        height: clamp(cfg.height || 80, 20, 300) / 1000,
        thickness: clamp(cfg.thickness || 3, 1, 10) / 1000,
        power: cfg.power,
        heatFraction: cfg.fraction / 100,
        ambient: cfg.ambient,
        k: mat.k,
        h: coolingToH(cfg.cooling),
        source: cfg.source,
        device: cfg.preset,
        hotspots: profile.hotspots || [[0.5, 0.5, 1]],
      };
      const baseline = solvePlate({ ...params, h: 10 });
      const result = solvePlate(params);
      const derivatives = calcDerivatives(result);
      setSolved({ baseline, result, derivatives });
      if (announce) showToast('Analysis updated ✓', 1800);
    },
    [showToast]
  );

  // Initial solve on mount + scroll animations
  useEffect(() => {
    runSimulation(INITIAL_CONFIG, false);
    const cleanup = initScrollAnimations();
    return () => {
      cleanup();
      if (debounceRef.current) window.clearTimeout(debounceRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, [runSimulation]);

  // Firebase Authentication & parent UserProfile synchronization
  useEffect(() => {
    let cancelled = false;
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      if (cancelled) return;
      setUser(nextUser);
      setAuthReady(true);
      setAuthError(null);
      if (!nextUser) {
        setProfileReady(false);
        return;
      }

      setProfileReady(false);
      const userPath = `users/${nextUser.uid}`;
      const userRef = doc(db, 'users', nextUser.uid);
      try {
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          await setDoc(userRef, {
            uid: nextUser.uid,
            displayName: sanitizeDisplayName(nextUser.displayName),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        if (!cancelled) {
          setProfileReady(true);
        }
      } catch (error) {
        if (!cancelled) {
          try {
            handleFirestoreError(error, OperationType.WRITE, userPath);
          } catch (wrapped) {
            setFatalError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
          }
        }
      }
    });

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, []);

  // Redraw canvases whenever solved state or mapMode changes
  useEffect(() => {
    if (!solved) return;
    const { baseline, result, derivatives } = solved;

    if (heatmapCanvasRef.current) {
      const meta = drawHeatCanvas(heatmapCanvasRef.current, result, derivatives, mapMode);
      setHeatMeta(meta);
    }

    const lo = Math.min(baseline.min, result.min);
    const hi = Math.max(baseline.peak, result.peak);
    if (beforeCanvasRef.current) {
      drawDeviceThermal(beforeCanvasRef.current, baseline, lo, hi, 'BEFORE', result.params.device);
    }
    if (afterCanvasRef.current) {
      drawDeviceThermal(afterCanvasRef.current, result, lo, hi, 'AFTER', result.params.device);
    }
    if (profileCanvasRef.current) {
      drawProfileCanvas(profileCanvasRef.current, baseline, result);
    }
    if (variationCanvasRef.current) {
      drawVariationCanvas(variationCanvasRef.current, baseline, result);
    }
    if (residualCanvasRef.current) {
      drawResidualCanvas(residualCanvasRef.current, result);
    }
  }, [solved, mapMode]);

  const scheduleSliderSolve = (nextCfg: LabConfig) => {
    setConfig(nextCfg);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => runSimulation(nextCfg, false), 200);
  };

  const applyImmediateChange = (nextCfg: LabConfig) => {
    setConfig(nextCfg);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    runSimulation(nextCfg, false);
  };

  const handlePresetChange = (key: DevicePresetKey) => {
    const p = PRESETS[key] || PRESETS.custom;
    const nextCfg: LabConfig = {
      ...config,
      preset: key,
      power: p.power,
      material: p.material,
      width: p.width,
      height: p.height,
      thickness: p.thickness,
      source: p.source,
      cooling: p.cooling,
    };
    applyImmediateChange(nextCfg);
  };

  const handleApplyScannedProfile = (key: DevicePresetKey) => {
    setScannerOpen(false);
    handlePresetChange(key);
    const lab = document.getElementById('lab');
    if (lab) {
      lab.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
        block: 'start',
      });
    }
    showToast(`Loaded: ${DEVICE_INFO[key].name} profile ✓`, 2600);
  };

  const handleReset = () => {
    setMapMode('temperature');
    applyImmediateChange(INITIAL_CONFIG);
  };

  const handleExportCsv = () => {
    if (!solved) return;
    const content = buildCsvRows(solved.result, solved.derivatives);
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'electrotherm_field.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleSavePng = () => {
    if (!heatmapCanvasRef.current) return;
    const a = document.createElement('a');
    a.download = 'electrotherm-thermal-map.png';
    a.href = heatmapCanvasRef.current.toDataURL('image/png');
    a.click();
  };

  const handleSignIn = async () => {
    setAuthBusy(true);
    setAuthError(null);
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('Signed in with Google ✓', 2200);
    } catch (error) {
      const code = (error as { code?: string })?.code ?? '';
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') {
        setAuthError('Google sign-in could not complete. Please allow popups and try again.');
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    setAuthBusy(true);
    try {
      await signOut(auth);
      showToast('Signed out', 1800);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleLoadCloudRun = (run: SavedThermalRun) => {
    const nextCfg: LabConfig = {
      preset: run.preset,
      power: run.power,
      fraction: run.fraction,
      cooling: run.cooling,
      ambient: run.ambient,
      material: run.material,
      source: run.source,
      width: run.width,
      height: run.height,
      thickness: run.thickness,
      mesh: run.mesh,
    };
    applyImmediateChange(nextCfg);
    showToast(`Loaded "${run.title}" ✓`, 2400);
  };

  if (fatalError) {
    throw fatalError;
  }

  const activeMaterial = MATERIALS[config.material];
  const activePreset = PRESETS[config.preset] || PRESETS.custom;
  const drop = solved ? solved.baseline.peak - solved.result.peak : null;
  const cloudSnapshot =
    solved && drop !== null
      ? {
          preset: config.preset,
          material: config.material,
          source: config.source,
          power: config.power,
          fraction: config.fraction,
          cooling: config.cooling,
          ambient: config.ambient,
          width: config.width,
          height: config.height,
          thickness: config.thickness,
          mesh: config.mesh,
          peakTemp: solved.result.peak,
          avgTemp: solved.result.average,
          coolingImpact: drop,
          peakGradient: solved.derivatives.peak,
        }
      : null;

  return (
    <>
      <div className="device">
        <header className="topbar">
          <a className="brand" href="#top">
            ELECTRO<span>THERM</span>
            <sup style={{ font: '8px var(--mono)', color: '#888' }}>®</sup>
          </a>
          <a className="navlink" href="#lab">
            Thermal lab <small>01</small>
          </a>
          <a className="navlink" href="#math">
            Math engine <small>02</small>
          </a>
          <a className="navlink" href="#materials">
            Materials <small>03</small>
          </a>
          <a className="navlink" href="#octave">
            Octave <small>04</small>
          </a>
          <div className="topbar-actions">
            {authReady && (
              user ? (
                <button
                  className="auth-pill"
                  type="button"
                  onClick={() => document.querySelector('#cloud-runs')?.scrollIntoView({ behavior: 'smooth' })}
                  title={`Signed in as ${user.displayName || 'Google user'}`}
                >
                  Cloud runs
                </button>
              ) : (
                <button
                  className="auth-pill"
                  type="button"
                  onClick={handleSignIn}
                  disabled={authBusy}
                >
                  {authBusy ? 'Signing in…' : 'Sign in'}
                </button>
              )
            )}
            <button
              className="pill"
              type="button"
              onClick={() => document.querySelector('#lab')?.scrollIntoView({ behavior: 'smooth' })}
            >
              Enter the lab ↗
            </button>
          </div>
        </header>

        <main id="top">
          <section className="hero">
            <aside className="rail">
              <div className="rail-block">
                <div className="eyebrow">
                  Not just hot.
                  <br />
                  Understand why.
                </div>
                <div className="chips" style={{ marginTop: 17 }}>
                  <span className="chip">Heat flow</span>
                  <span className="chip">FDM</span>
                  <span className="chip">Gradients</span>
                  <span className="chip hot">2D model</span>
                  <span className="chip hot">Live solve</span>
                </div>
              </div>
              <div className="rail-block">
                <div className="orbit">
                  <i />
                  <i />
                  <i />
                  <i />
                </div>
                <h3>Every hotspot has a story.</h3>
                <p className="rail-copy">
                  Follow the heat, inspect the temperature slope, and test how material and cooling change the result.
                </p>
              </div>
              <div className="rail-bottom">
                <div className="globe">◎</div>
                <h3 style={{ margin: '0 0 8px', fontSize: 16, letterSpacing: '-.05em' }}>Built on equations.</h3>
                <p className="rail-copy">
                  A mathematical playground for conduction, internal heat generation and thermal design.
                </p>
              </div>
            </aside>

            <div className="stage">
              <i className="blob b1" />
              <i className="blob b2" />
              <i className="blob b3" />
              <h1 className="hero-title">
                THE SHAPE
                <span className="line2">
                  OF <span className="outline">HEAT.</span>
                </span>
              </h1>
              <p className="hero-sub">
                A different way to see thermal behaviour. Find the hotspot, follow the gradient, change the outcome.
              </p>
              <div className="chip-art" aria-hidden="true">
                <div className="chip-pins" />
                <div className="chip-board" />
                <div className="chip-ring" />
                <i className="chip-screw s1" />
                <i className="chip-screw s2" />
                <i className="chip-screw s3" />
                <i className="chip-screw s4" />
                <div className="core-tag">
                  THERMAL
                  <br />
                  CORE / 02
                </div>
              </div>
              <div className="temp-sticker">
                MODEL PEAK
                <br />
                <b id="heroPeak" style={{ fontSize: 20 }}>
                  {solved ? `${fmt(solved.result.peak, 1)} °C` : '— °C'}
                </b>
              </div>
              <div className="lime-sticker">✳</div>
              <div className="stage-foot">
                <div className="barcode">
                  <span style={{ fontSize: 24 }}>◎</span>
                  <span className="barcode-lines" />
                  <span>ET—026 / FDM</span>
                </div>
                <strong>
                  <span className="lime-mark">✳</span>HEAT HAS
                  <br />A PATTERN.
                </strong>
              </div>
            </div>
          </section>

          <div className="ticker" aria-hidden="true">
            <div className="ticker-track">
              {[0, 1].map((dup) => (
                <React.Fragment key={dup}>
                  {TICKER_ITEMS.map((item, idx) => (
                    <React.Fragment key={`${dup}-${idx}`}>
                      <span>{item}</span>
                      <span>
                        <i>✳</i>
                      </span>
                    </React.Fragment>
                  ))}
                </React.Fragment>
              ))}
            </div>
          </div>

          <section className="manifesto">
            <h2>
              BUILT <span className="asterisk">✳</span> TO SEE
              <br />
              WHAT THE EYE <span style={{ color: 'var(--orange)' }}>CAN&apos;T.</span>
            </h2>
            <p>
              Temperature is more than one number. It is a field that changes with position, material, geometry and
              cooling.
            </p>
          </section>

          <section className="section" id="lab">
            <div className="section-head">
              <div>
                <div className="eyebrow">01 / Interactive workspace</div>
                <h2>
                  RUN THE
                  <br />
                  THERMAL LAB<span style={{ color: 'var(--lime)' }}>.</span>
                </h2>
              </div>
              <p>
                Set the operating conditions, solve the temperature field, then switch the map to inspect horizontal and
                vertical temperature gradients.
              </p>
            </div>

            <div className="lab">
              <section className="controls">
                <div className="card-kicker">Input deck / steady-state solver</div>
                <h3>Set the conditions.</h3>

                <div className="control">
                  <div className="control-head">
                    <label htmlFor="preset">Device profile</label>
                    <span className="device-mini-tag">DEVICE PRESET</span>
                  </div>
                  <select
                    id="preset"
                    className="select"
                    value={config.preset}
                    onChange={(e) => handlePresetChange(e.target.value as DevicePresetKey)}
                  >
                    <option value="phone">Smartphone · 8 W</option>
                    <option value="laptop">Laptop · 85 W</option>
                    <option value="motherboard">Desktop motherboard · 120 W</option>
                    <option value="circuit">Circuit board · 25 W</option>
                    <option value="gpu">Graphics card · 180 W</option>
                    <option value="cpu">CPU module · 95 W</option>
                    <option value="power">Power electronics board · 45 W</option>
                    <option value="custom">Custom setup</option>
                  </select>
                  <button
                    className="scan-btn"
                    id="scanOpen"
                    type="button"
                    onClick={() => setScannerOpen(true)}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M4 8a2 2 0 0 1 2-2h1.5l1.2-1.8A1 1 0 0 1 9.5 4h5a1 1 0 0 1 .8.2L16.5 6H18a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
                      <circle cx="12" cy="12.5" r="3.4" />
                    </svg>
                    Not sure what it is? Scan your device
                  </button>
                </div>

                <div className="control">
                  <div className="control-head">
                    <label htmlFor="power">Electrical power</label>
                    <output id="powerOut">{config.power} W</output>
                  </div>
                  <input
                    id="power"
                    type="range"
                    min={1}
                    max={250}
                    step={1}
                    value={config.power}
                    onChange={(e) => scheduleSliderSolve({ ...config, power: Number(e.target.value) })}
                  />
                </div>

                <div className="control">
                  <div className="control-head">
                    <label htmlFor="fraction">Power converted to heat</label>
                    <output id="fractionOut">{config.fraction}%</output>
                  </div>
                  <input
                    id="fraction"
                    type="range"
                    min={40}
                    max={100}
                    step={5}
                    value={config.fraction}
                    onChange={(e) => scheduleSliderSolve({ ...config, fraction: Number(e.target.value) })}
                  />
                </div>

                <div className="control">
                  <div className="control-head">
                    <label htmlFor="cooling">Cooling intensity</label>
                    <output id="coolingOut">
                      {config.cooling}% · h {fmt(coolingToH(config.cooling), 0)}
                    </output>
                  </div>
                  <input
                    id="cooling"
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={config.cooling}
                    onChange={(e) => scheduleSliderSolve({ ...config, cooling: Number(e.target.value) })}
                  />
                </div>

                <div className="control">
                  <div className="control-head">
                    <label htmlFor="ambient">Ambient temperature</label>
                    <output id="ambientOut">{config.ambient} °C</output>
                  </div>
                  <input
                    id="ambient"
                    type="range"
                    min={10}
                    max={45}
                    step={1}
                    value={config.ambient}
                    onChange={(e) => scheduleSliderSolve({ ...config, ambient: Number(e.target.value) })}
                  />
                </div>

                <div className="control">
                  <div className="control-head">
                    <label htmlFor="material">Component material</label>
                  </div>
                  <select
                    id="material"
                    className="select"
                    value={config.material}
                    onChange={(e) => applyImmediateChange({ ...config, material: e.target.value as MaterialKey })}
                  >
                    <option value="aluminium">Aluminium · k 205</option>
                    <option value="copper">Copper · k 385</option>
                    <option value="silicon">Silicon · k 130</option>
                    <option value="fr4">FR-4 laminate · k 0.3</option>
                    <option value="pcb">PCB assembly · effective k 18</option>
                  </select>
                </div>

                <div className="control">
                  <div className="control-head">
                    <label htmlFor="source">Heat-source pattern</label>
                  </div>
                  <select
                    id="source"
                    className="select"
                    value={config.source}
                    onChange={(e) => applyImmediateChange({ ...config, source: e.target.value as SourcePattern })}
                  >
                    <option value="hotspot">Device-specific component hotspots</option>
                    <option value="uniform">Uniform component heating</option>
                  </select>
                </div>

                <div className="control">
                  <div className="control-head">
                    <label>Component geometry / mm</label>
                  </div>
                  <div className="number-grid">
                    <div className="number-wrap">
                      <label htmlFor="width">Width</label>
                      <input
                        className="number"
                        id="width"
                        type="number"
                        min={20}
                        max={350}
                        step={5}
                        value={config.width}
                        onChange={(e) => applyImmediateChange({ ...config, width: Number(e.target.value) })}
                      />
                    </div>
                    <div className="number-wrap">
                      <label htmlFor="height">Height</label>
                      <input
                        className="number"
                        id="height"
                        type="number"
                        min={20}
                        max={300}
                        step={5}
                        value={config.height}
                        onChange={(e) => applyImmediateChange({ ...config, height: Number(e.target.value) })}
                      />
                    </div>
                    <div className="number-wrap">
                      <label htmlFor="thickness">Thickness</label>
                      <input
                        className="number"
                        id="thickness"
                        type="number"
                        min={1}
                        max={10}
                        step={0.5}
                        value={config.thickness}
                        onChange={(e) => applyImmediateChange({ ...config, thickness: Number(e.target.value) })}
                      />
                    </div>
                    <div className="number-wrap">
                      <label htmlFor="mesh">Grid points</label>
                      <select
                        className="select"
                        id="mesh"
                        value={config.mesh}
                        onChange={(e) => applyImmediateChange({ ...config, mesh: Number(e.target.value) })}
                      >
                        <option value={25}>25 × 25</option>
                        <option value={33}>33 × 33</option>
                        <option value={41}>41 × 41</option>
                        <option value={49}>49 × 49</option>
                      </select>
                    </div>
                  </div>
                </div>

                <button className="run" id="runBtn" type="button" onClick={() => runSimulation(config, true)}>
                  <span>Run heat analysis</span>
                  <span>↗</span>
                </button>
                <div className="button-row">
                  <button className="secondary-btn" id="resetBtn" type="button" onClick={handleReset}>
                    ↺ Reset
                  </button>
                  <button className="secondary-btn" id="csvBtn" type="button" onClick={handleExportCsv}>
                    ↓ Export CSV
                  </button>
                  <button className="secondary-btn" id="pngBtn" type="button" onClick={handleSavePng}>
                    ↓ Save map
                  </button>
                  <button className="secondary-btn" id="printBtn" type="button" onClick={() => window.print()}>
                    Print report
                  </button>
                </div>
                <p className="muted-small" style={{ lineHeight: 1.5, margin: '14px 0 0' }}>
                  Device profiles are simplified 2D equivalent plates. Component hotspots are approximated by weighted
                  Gaussian heat sources; broad-face cooling is represented by an effective convection sink.
                </p>
              </section>

              <div className="viz-stack">
                <div className="metrics">
                  <div className="metric">
                    <span>Peak temperature</span>
                    <strong id="peakMetric">{solved ? fmt(solved.result.peak, 1) : '—'}</strong>
                    <em>°C · selected cooling</em>
                  </div>
                  <div className="metric">
                    <span>Average temperature</span>
                    <strong id="averageMetric">{solved ? fmt(solved.result.average, 1) : '—'}</strong>
                    <em>°C · full grid</em>
                  </div>
                  <div className="metric">
                    <span>Cooling impact</span>
                    <strong id="dropMetric">
                      {drop !== null ? `${drop >= 0 ? '+' : ''}${fmt(drop, 1)}` : '—'}
                    </strong>
                    <em>°C vs low-cooling baseline</em>
                  </div>
                  <div className="metric">
                    <span>Peak gradient</span>
                    <strong id="gradientMetric">{solved ? fmt(solved.derivatives.peak, 2) : '—'}</strong>
                    <em>°C / mm</em>
                  </div>
                  <div className="metric">
                    <span>Solver sweeps</span>
                    <strong id="iterMetric">{solved ? solved.result.iterations.toLocaleString() : '—'}</strong>
                    <em>successive over-relaxation</em>
                  </div>
                  <div className="metric">
                    <span>PDE residual</span>
                    <strong id="residualMetric">{solved ? solved.result.residual.toExponential(1) : '—'}</strong>
                    <em>W / m³ · interior max</em>
                  </div>
                </div>

                <section className="viz-card" style={{ marginBottom: 13 }}>
                  <div className="viz-title">
                    <h4>Device thermal images / before → after</h4>
                    <span className="legend" id="deviceNameLabel">
                      {activePreset.label} / TOP VIEW
                    </span>
                  </div>
                  <p className="device-description" id="deviceDescription">
                    {activePreset.description}
                  </p>
                  <div className="device-comparison">
                    <article className="device-shot">
                      <div className="device-shot-head">
                        <strong>01 / BEFORE</strong>
                        <span>LOW COOLING · BASELINE</span>
                      </div>
                      <canvas
                        ref={beforeCanvasRef}
                        id="beforeDevice"
                        width={620}
                        height={360}
                        aria-label="Device thermal image before cooling improvement"
                      />
                      <div className="device-shot-foot">
                        <span>PEAK TEMPERATURE</span>
                        <b id="beforeDevicePeak">{solved ? `${fmt(solved.baseline.peak, 1)} °C` : '— °C'}</b>
                      </div>
                    </article>
                    <article className="device-shot after">
                      <div className="device-shot-head">
                        <strong>02 / AFTER</strong>
                        <span>SELECTED COOLING</span>
                      </div>
                      <canvas
                        ref={afterCanvasRef}
                        id="afterDevice"
                        width={620}
                        height={360}
                        aria-label="Device thermal image after cooling improvement"
                      />
                      <div className="device-shot-foot">
                        <span>PEAK TEMPERATURE</span>
                        <b id="afterDevicePeak">{solved ? `${fmt(solved.result.peak, 1)} °C` : '— °C'}</b>
                      </div>
                    </article>
                  </div>
                  <div className="device-insight">
                    <span>PEAK TEMPERATURE REDUCTION WITH SELECTED COOLING</span>
                    <strong id="deviceCoolingGain">
                      {drop !== null ? `${drop >= 0 ? '+' : ''}${fmt(drop, 1)} °C` : '— °C'}
                    </strong>
                  </div>
                </section>

                <div className="viz-grid">
                  <section className="viz-card">
                    <div className="viz-title">
                      <h4>Temperature field</h4>
                      <span className="legend" id="mapLegend">
                        {heatMeta.legend}
                      </span>
                    </div>
                    <div className="heat-wrap">
                      <canvas ref={heatmapCanvasRef} id="heatmap" width={680} height={430} aria-label="Thermal heatmap" />
                      <div className="heat-label" id="heatLabel">
                        {heatMeta.label}
                      </div>
                    </div>
                    <div className="scale">
                      <span id="scaleLow">{heatMeta.scaleLow}</span>
                      <div
                        className="scale-bar"
                        id="scaleBar"
                        style={{
                          background: heatMeta.diverging
                            ? 'linear-gradient(90deg,#3059c9,#f2efe1,#ff6738)'
                            : 'linear-gradient(90deg,#2838b4,#24aecf,#d9ea69,#ff943a,#de3030)',
                        }}
                      />
                      <span id="scaleHigh">{heatMeta.scaleHigh}</span>
                    </div>
                    <div className="control-head" style={{ marginTop: 14 }}>
                      <label htmlFor="mapMode">Visualise field</label>
                      <select
                        id="mapMode"
                        className="select"
                        style={{ width: 'auto', minWidth: 190 }}
                        value={mapMode}
                        onChange={(e) => setMapMode(e.target.value as MapMode)}
                      >
                        <option value="temperature">Temperature · T(x,y)</option>
                        <option value="dx">Horizontal slope · ∂T/∂x</option>
                        <option value="dy">Vertical slope · ∂T/∂y</option>
                        <option value="gradient">Gradient magnitude · |∇T|</option>
                        <option value="source">Heat generation · Q(x,y)</option>
                      </select>
                    </div>
                    <div className="status-row">
                      <span id="hotspotText">
                        {solved
                          ? `HOTSPOT: ${fmt(solved.result.peakX, 1)} × ${fmt(solved.result.peakY, 1)} mm`
                          : 'HOTSPOT: —'}
                      </span>
                      <span id="modelStatus">
                        {solved ? (solved.result.maxChange < 0.0001 ? 'CONVERGED' : 'ITERATION LIMIT') : 'SOLVER READY'}
                      </span>
                    </div>
                  </section>

                  <section className="viz-card">
                    <div className="viz-title">
                      <h4>Centerline profile</h4>
                      <span className="legend">°C</span>
                    </div>
                    <canvas
                      ref={profileCanvasRef}
                      id="profileChart"
                      width={440}
                      height={260}
                      aria-label="Centerline temperature comparison"
                    />
                    <div className="chart-legend">
                      <span>
                        <i className="dot" style={{ background: '#ff754b' }} />
                        LOW COOLING
                      </span>
                      <span>
                        <i className="dot" style={{ background: '#d9ff43' }} />
                        SELECTED
                      </span>
                    </div>
                    <div className="chart-note">Horizontal distance through the component centre →</div>
                    <div className="viz-title" style={{ margin: '20px 0 8px' }}>
                      <h4>Temperature variation</h4>
                      <span className="legend">ΔT = BEFORE − AFTER</span>
                    </div>
                    <canvas
                      ref={variationCanvasRef}
                      id="variationChart"
                      width={440}
                      height={190}
                      aria-label="Centerline temperature reduction compared with baseline"
                    />
                    <div className="chart-note">
                      Positive values show the temperature reduction achieved by selected cooling.
                    </div>
                    <div className="viz-title" style={{ margin: '22px 0 8px' }}>
                      <h4>Solver convergence</h4>
                      <span className="legend">MAX ΔT / ITERATION</span>
                    </div>
                    <canvas
                      ref={residualCanvasRef}
                      id="residualChart"
                      width={440}
                      height={140}
                      aria-label="Solver convergence chart"
                    />
                    <div className="chart-note" id="convergenceNote">
                      {solved
                        ? `Stopped at ${solved.result.iterations.toLocaleString()} sweeps · max update ${solved.result.maxChange.toExponential(2)} °C`
                        : 'Residual trace appears after solving.'}
                    </div>
                  </section>
                </div>

                <CloudRunsPanel
                  user={user}
                  authReady={authReady}
                  profileReady={profileReady}
                  authBusy={authBusy}
                  authError={authError}
                  currentSnapshot={cloudSnapshot}
                  onSignIn={handleSignIn}
                  onSignOut={handleSignOut}
                  onLoadRun={handleLoadCloudRun}
                  onNotify={(text) => showToast(text, 2400)}
                />
              </div>
            </div>

            <div className="strip-grid">
              <div className="strip-item">
                <b>01 / Find the hotspot</b>
                <span>Locate the peak temperature and its position on the component surface.</span>
              </div>
              <div className="strip-item">
                <b>02 / Read the gradients</b>
                <span>Switch to ∂T/∂x, ∂T/∂y or |∇T| to see how quickly temperature changes across space.</span>
              </div>
              <div className="strip-item">
                <b>03 / Test the design</b>
                <span>Change material, heat load, geometry or cooling and compare the new field with a baseline.</span>
              </div>
            </div>
          </section>

          <section className="section" id="math">
            <div className="section-head">
              <div>
                <div className="eyebrow">02 / The academic engine</div>
                <h2>
                  THE MATH
                  <br />
                  BEHIND THE MAP<span style={{ color: 'var(--orange)' }}>.</span>
                </h2>
              </div>
              <p>
                The model is built from the heat equation, partial derivatives and the finite difference method. Every
                result comes from a grid calculation.
              </p>
            </div>
            <div className="math-layout">
              <article className="math-card">
                <div className="card-kicker">A / Governing equation</div>
                <h3>Heat moves in two directions.</h3>
                <code className="equation">ρc · ∂T/∂t = k(∂²T/∂x² + ∂²T/∂y²) + Q</code>
                <p>
                  <strong>T</strong> is temperature, <strong>ρ</strong> density, <strong>c</strong> specific heat
                  capacity, <strong>k</strong> thermal conductivity and <strong>Q</strong> volumetric heat generation.
                </p>
                <p>
                  The first release solves the steady-state case, where ∂T/∂t = 0. Density and specific heat are
                  therefore not used in this steady-state solve; they are needed for a future transient solver.
                </p>
              </article>
              <article className="math-card">
                <div className="card-kicker">B / Partial differentiation</div>
                <h3>Measure the temperature slope.</h3>
                <code className="equation">
                  ∂T/∂x ≈ (Tᵢ₊₁,ⱼ − Tᵢ₋₁,ⱼ) / 2Δx
                  <br />
                  ∂T/∂y ≈ (Tᵢ,ⱼ₊₁ − Tᵢ,ⱼ₋₁) / 2Δy
                  <br />
                  |∇T| = √[(∂T/∂x)² + (∂T/∂y)²]
                </code>
                <p>
                  Central differences are used at interior grid points. One-sided differences are used along the outer
                  edge. The displayed gradient is converted to °C/mm.
                </p>
              </article>
              <article className="math-card">
                <div className="card-kicker">C / Finite difference method</div>
                <h3>Turn the plate into a grid.</h3>
                <code className="equation">Tᵢ,ⱼ = [Tᵢ₊₁,ⱼ + Tᵢ₋₁,ⱼ + Tᵢ,ⱼ₊₁ + Tᵢ,ⱼ₋₁ + Qᵢ,ⱼΔx²/k] / 4</code>
                <p>
                  This is the equal-spacing, no-surface-loss form of the steady-state Poisson stencil supplied for the
                  project. The solver repeats the update until the largest temperature change between sweeps is below
                  the tolerance.
                </p>
              </article>
              <article className="math-card">
                <div className="card-kicker">D / Cooling term in this prototype</div>
                <h3>Model heat leaving the two faces.</h3>
                <code className="equation">
                  k∇²T + Q − (2h/t)(T − T∞) = 0
                  <br />
                  β = 2hΔx²/(kt)
                  <br />
                  Tᵢ,ⱼ = [ΣTₙ + Qᵢ,ⱼΔx²/k + βT∞] / (4 + β)
                </code>
                <p>
                  <strong>h</strong> is the effective convection coefficient, <strong>t</strong> is component thickness
                  and <strong>T∞</strong> is ambient temperature. This thin-plate cooling term extends the supplied
                  Poisson stencil; when h = 0 and Δx = Δy, it reduces to the formula above.
                </p>
              </article>
            </div>
            <div className="math-note">
              <b>Boundary and numerical assumptions:</b> the component perimeter is fixed at ambient temperature; the
              top and bottom faces are represented by the effective convection sink shown above; material properties and
              heat generation are treated as uniform except for the selected heat-source pattern; the grid is uniform;
              the solver uses successive over-relaxation and stops when the maximum update is below 0.0001 °C or the
              iteration limit is reached. This is an educational 2D approximation, not a validated product thermal model.
            </div>
          </section>

          <section className="section" id="materials">
            <div className="section-head">
              <div>
                <div className="eyebrow">03 / Material intelligence</div>
                <h2>
                  WHAT IT&apos;S
                  <br />
                  MADE OF MATTERS<span style={{ color: 'var(--lime)' }}>.</span>
                </h2>
              </div>
              <p>
                Thermal conductivity affects how quickly heat spreads. Density and specific heat are shown for the
                transient model planned as a later extension.
              </p>
            </div>
            <div className="data-grid">
              <div className="data-card">
                <div className="card-kicker">Selected conductivity</div>
                <div className="big" id="materialK">
                  {activeMaterial.k} W/m·K
                </div>
                <p>Thermal conductivity k is used directly by the steady-state finite-difference engine.</p>
              </div>
              <div className="data-card">
                <div className="card-kicker">Density</div>
                <div className="big" id="materialRho">
                  {activeMaterial.rho.toLocaleString('en-US')} kg/m³
                </div>
                <p>
                  Density ρ is displayed as material data. It will be used with specific heat in the transient
                  time-stepping model.
                </p>
              </div>
              <div className="data-card">
                <div className="card-kicker">Specific heat</div>
                <div className="big" id="materialCp">
                  {activeMaterial.cp.toLocaleString('en-US')} J/kg·K
                </div>
                <p>Specific heat capacity c determines how much energy is needed to change temperature over time.</p>
              </div>
            </div>
            <p className="material-foot">
              Material values are representative approximate room-temperature values for an educational prototype. The
              PCB assembly value is an estimated effective in-plane conductivity for a copper-layer board, not the bulk
              FR-4 value. Device power and dimensions are sample presets, not manufacturer specifications. Verify exact
              properties against the relevant datasheet before using this model for engineering decisions.
            </p>
          </section>

          <OctaveSection
            baseline={solved?.baseline ?? null}
            result={solved?.result ?? null}
            derivatives={solved?.derivatives ?? null}
          />

          <footer className="footer">
            <strong>
              ELECTROTHERM<span style={{ color: 'var(--orange)' }}>.</span>
            </strong>
            <span>THERMAL INTELLIGENCE / MATHEMATICAL PROTOTYPE</span>
            <span>2D STEADY STATE · FINITE DIFFERENCE METHOD</span>
          </footer>
        </main>
      </div>

      <DeviceScannerModal
        open={scannerOpen}
        onClose={() => setScannerOpen(false)}
        onApplyProfile={handleApplyScannedProfile}
      />

      <div className={`toast${toast.visible ? ' show' : ''}`} id="toast">
        {toast.text}
      </div>
    </>
  );
}
