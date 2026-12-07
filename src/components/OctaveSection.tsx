import React, { useEffect, useMemo, useRef, useState } from 'react';
import octaveSourcesData from '../thermal/octaveSources.json';
import { DerivativesResult, SolveResult } from '../thermal/solver';
import { drawOctavePreviews } from '../thermal/renderers';

interface OctaveFile {
  name: string;
  desc: string;
  code: string;
}

const OCTAVE_FILES = octaveSourcesData as OctaveFile[];

const TOKEN_RE =
  /(%.*$)|('[^'\n]*')|\b(function|endfunction|end|if|elseif|else|for|while|switch|case|otherwise|return|break|nargin|error)\b|(\b\d+\.?\d*(?:e[+-]?\d+)?\b)/g;

function renderHighlightedLine(line: string, lineIndex: number): React.ReactNode {
  const parts: React.ReactNode[] = [];
  let lastIndex = 0;
  TOKEN_RE.lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = TOKEN_RE.exec(line)) !== null) {
    if (match.index > lastIndex) {
      parts.push(line.slice(lastIndex, match.index));
    }
    const [full, c, s, k] = match;
    const cls = c ? 'c' : s ? 's' : k ? 'k' : 'n';
    parts.push(
      <span key={`${lineIndex}-${match.index}`} className={cls}>
        {full}
      </span>
    );
    lastIndex = match.index + full.length;
  }

  if (lastIndex < line.length) {
    parts.push(line.slice(lastIndex));
  }
  return parts.length ? parts : '';
}

interface OctaveSectionProps {
  baseline: SolveResult | null;
  result: SolveResult | null;
  derivatives: DerivativesResult | null;
}

export function OctaveSection({ baseline, result, derivatives }: OctaveSectionProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [copyLabel, setCopyLabel] = useState('⧉ Copy');
  const codeRef = useRef<HTMLPreElement | null>(null);
  const canvasRefs = useRef<(HTMLCanvasElement | null)[]>([]);

  const activeFile = OCTAVE_FILES[activeIdx] || OCTAVE_FILES[0];

  const highlightedLines = useMemo(() => {
    return activeFile.code.split('\n').map((line, idx) => (
      <React.Fragment key={idx}>
        {idx > 0 ? '\n' : null}
        {renderHighlightedLine(line, idx)}
      </React.Fragment>
    ));
  }, [activeFile]);

  const fileStats = useMemo(() => {
    const lines = activeFile.code.split('\n').length.toLocaleString() + ' lines';
    const size = (new Blob([activeFile.code]).size / 1024).toFixed(1) + ' KB';
    return { lines, size };
  }, [activeFile]);

  useEffect(() => {
    if (codeRef.current) codeRef.current.scrollTop = 0;
  }, [activeIdx]);

  useEffect(() => {
    if (!baseline || !result || !derivatives) return;
    drawOctavePreviews(canvasRefs.current, baseline, result, derivatives);
  }, [baseline, result, derivatives]);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.code);
      setCopyLabel('✓ Copied');
    } catch {
      if (codeRef.current) {
        const r = document.createRange();
        r.selectNodeContents(codeRef.current);
        const s = window.getSelection();
        s?.removeAllRanges();
        s?.addRange(r);
      }
      setCopyLabel('Selected — press Ctrl/⌘+C');
    }
    setTimeout(() => setCopyLabel('⧉ Copy'), 1800);
  };

  const handleDownload = () => {
    const url = URL.createObjectURL(new Blob([activeFile.code], { type: 'text/plain;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = activeFile.name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 500);
  };

  return (
    <section className="section" id="octave">
      <div className="section-head">
        <div>
          <div className="eyebrow">04 / Numerical computing companion</div>
          <h2>
            TAKE THE
            <br />
            MODEL TO OCTAVE<span style={{ color: 'var(--orange)' }}>.</span>
          </h2>
        </div>
        <p>
          GNU Octave is the reference implementation. The same finite-difference model that runs in this page is written
          as readable .m files that solve, differentiate, compare cooling methods, verify themselves and export graphs.
        </p>
      </div>

      <div className="oct-stats">
        <div className="oct-stat rv">
          <b data-count="8">8</b>
          <span>device profiles</span>
        </div>
        <div className="oct-stat rv">
          <b data-count="7">7</b>
          <span>graphs exported</span>
        </div>
        <div className="oct-stat rv">
          <b data-count="4">4</b>
          <span>cooling methods</span>
        </div>
        <div className="oct-stat rv">
          <b data-count="4">4</b>
          <span>self-checks passed</span>
        </div>
      </div>

      <div className="oct-block">
        <div className="oct-h">
          <div>
            <div className="eyebrow">A / Program flow</div>
            <h3>
              FIFTEEN STEPS,
              <br />
              ONE REPEATABLE RUN
            </h3>
          </div>
          <p>Each step lives in a named function, so the code can be explained one block at a time in a presentation.</p>
        </div>
        <div className="pipe">
          <div className="pipe-step rv p1">
            <b>Define the device</b>
            <span>Width, height, thickness and material for the plate.</span>
            <code>device_profiles</code>
          </div>
          <div className="pipe-step rv p1">
            <b>Build the grid</b>
            <span>N × N nodes, spacing Δx and Δy from plate size.</span>
            <code>solve_plate</code>
          </div>
          <div className="pipe-step rv p1">
            <b>Place heat sources</b>
            <span>Weighted Gaussian blobs at normalised x, y positions.</span>
            <code>device_profiles</code>
          </div>
          <div className="pipe-step rv p1">
            <b>Assign heat values</b>
            <span>Total heat spread into Q(x,y) in W/m³.</span>
            <code>solve_plate</code>
          </div>
          <div className="pipe-step rv p1">
            <b>Set ambient</b>
            <span>Ambient and fixed edge temperature, warning limit.</span>
            <code>device_profiles</code>
          </div>
          <div className="pipe-step rv p2">
            <b>Cooling + material</b>
            <span>k, ρ, c and effective convection h.</span>
            <code>device_profiles</code>
          </div>
          <div className="pipe-step rv p2">
            <b>Solve T(x,y)</b>
            <span>Red-black SOR sweeps until max change &lt; 1e-4 °C.</span>
            <code>solve_plate</code>
          </div>
          <div className="pipe-step rv p2">
            <b>Apply the FDM stencil</b>
            <span>Five-point stencil plus the 2h/(kt) cooling term.</span>
            <code>solve_plate</code>
          </div>
          <div className="pipe-step rv p3">
            <b>Partial derivatives</b>
            <span>∂T/∂x, ∂T/∂y and |∇T| by central differences.</span>
            <code>gradient</code>
          </div>
          <div className="pipe-step rv p3">
            <b>Max / min / mean</b>
            <span>Extreme temperatures and warning-area share.</span>
            <code>thermal_analysis</code>
          </div>
          <div className="pipe-step rv p4">
            <b>Find the hotspot</b>
            <span>Peak location in mm and its gradient.</span>
            <code>thermal_analysis</code>
          </div>
          <div className="pipe-step rv p4">
            <b>Improve the cooling</b>
            <span>Re-solve with higher h; same plate and load.</span>
            <code>cooling_analysis</code>
          </div>
          <div className="pipe-step rv p4">
            <b>Temperature difference</b>
            <span>ΔT = T_before − T_after at every node.</span>
            <code>thermal_analysis</code>
          </div>
          <div className="pipe-step rv p5">
            <b>Comparison graphs</b>
            <span>7 graphs on one shared colour scale.</span>
            <code>thermal_analysis</code>
          </div>
          <div className="pipe-step rv p5">
            <b>Export results</b>
            <span>CSV, PNG and summary.txt for the website and report.</span>
            <code>thermal_analysis</code>
          </div>
        </div>
      </div>

      <div className="oct-block">
        <div className="oct-h">
          <div>
            <div className="eyebrow">B / Source code</div>
            <h3>
              READ, COPY
              <br />
              AND DOWNLOAD THE .M FILES
            </h3>
          </div>
          <p>Pick a file. The standalone version contains everything and runs with one command.</p>
        </div>
        <div className="explorer rv">
          <div className="oct-tabs" id="octTabs" role="tablist">
            {OCTAVE_FILES.map((f, i) => (
              <button
                key={f.name}
                className={`oct-tab${i === activeIdx ? ' on' : ''}`}
                type="button"
                role="tab"
                aria-selected={i === activeIdx}
                onClick={() => setActiveIdx(i)}
              >
                {f.name}
              </button>
            ))}
          </div>
          <div className="oct-bar">
            <p id="octDesc">{activeFile.desc}</p>
            <div className="btns">
              <button className="secondary-btn" id="octCopy" type="button" onClick={handleCopy}>
                {copyLabel}
              </button>
              <button className="secondary-btn" id="octDl" type="button" onClick={handleDownload}>
                ↓ Download .m
              </button>
            </div>
          </div>
          <pre ref={codeRef} className="oct-code" id="octCode" tabIndex={0}>
            {highlightedLines}
          </pre>
          <div className="oct-meta">
            <span id="octLines">{fileStats.lines}</span>
            <span id="octSize">{fileStats.size}</span>
            <span>GNU Octave 8.x tested</span>
          </div>
        </div>
      </div>

      <div className="oct-block">
        <div className="oct-h">
          <div>
            <div className="eyebrow">C / Graph output</div>
            <h3>
              SEVEN GRAPHS,
              <br />
              ONE SHARED SCALE
            </h3>
          </div>
          <p>Before and after maps use the same colour limits, so a colour always means the same temperature.</p>
        </div>
        <div className="gal">
          {[
            {
              cls: 'g1',
              id: 'og1',
              num: 'Graph 1',
              title: 'Temperature before cooling',
              desc: 'Natural-convection baseline with hotspot marker and 85 °C contour.',
              file: '→ temperature_before.png',
              aria: 'Temperature before cooling preview',
            },
            {
              cls: 'g2',
              id: 'og2',
              num: 'Graph 2',
              title: 'Temperature after cooling',
              desc: 'Same plate, load and colour scale; selected cooling.',
              file: '→ temperature_after.png',
              aria: 'Temperature after cooling preview',
            },
            {
              cls: 'g3',
              id: 'og3',
              num: 'Graph 3',
              title: 'Temperature vs distance',
              desc: 'Centre-line profile, before against after.',
              file: '→ temperature_variation.png',
              aria: 'Temperature vs distance preview',
            },
            {
              cls: 'g4',
              id: 'og4',
              num: 'Graph 4',
              title: 'Temperature reduction',
              desc: 'ΔT = T_before − T_after along the centre line.',
              file: '→ temperature_variation.png',
              aria: 'Temperature reduction preview',
            },
            {
              cls: 'g5',
              id: 'og5',
              num: 'Graph 5',
              title: 'Partial derivatives',
              desc: '∂T/∂x map with diverging colours (∂T/∂y alongside).',
              file: '→ partial_derivatives.png',
              aria: 'Partial derivatives preview',
            },
            {
              cls: 'g6',
              id: 'og6',
              num: 'Graph 6',
              title: '3D temperature surface',
              desc: 'Height and colour both show T(x,y).',
              file: '→ surface_3d.png',
              aria: '3D temperature surface preview',
            },
            {
              cls: 'g7',
              id: 'og7',
              num: 'Graph 7',
              title: 'Cooling effectiveness',
              desc: 'Peak and mean temperature, before against after.',
              file: '→ cooling_effectiveness.png',
              aria: 'Cooling effectiveness preview',
            },
          ].map((item, idx) => (
            <div key={item.id} className={`gal-item rv ${item.cls}`}>
              <canvas
                ref={(el) => {
                  canvasRefs.current[idx] = el;
                }}
                id={item.id}
                width={320}
                height={200}
                aria-label={item.aria}
              />
              <b>
                <em>{item.num}</em>
                {item.title}
              </b>
              <span>{item.desc}</span>
              <code>{item.file}</code>
            </div>
          ))}
          <div className="gal-note rv">
            LIVE PREVIEW
            <br />
            Drawn in your browser from the current lab solve.
            <br />
            Octave exports the same graphs as PNG files.
          </div>
        </div>
      </div>

      <div className="oct-block">
        <div className="oct-h">
          <div>
            <div className="eyebrow">D / Math to code</div>
            <h3>
              EVERY EQUATION
              <br />
              HAS A LINE OF OCTAVE
            </h3>
          </div>
          <p>These six lines carry the whole model. The rest is setup, plotting and file output.</p>
        </div>
        <div className="map-grid">
          <div className="map-card rv">
            <div className="eyebrow">Temperature slope</div>
            <span className="eq">∂T/∂x ≈ (Tᵢ₊₁,ⱼ − Tᵢ₋₁,ⱼ) / 2Δx</span>
            <code className="m">[gx, gy] = gradient(T, dx*1000, dy*1000);</code>
            <p>Central differences inside, one-sided at the edges. Units: °C/mm.</p>
          </div>
          <div className="map-card rv">
            <div className="eyebrow">Finite-difference stencil</div>
            <span className="eq">Tᵢ,ⱼ = [ΣTₙ + QΔx²/k + βT∞] / (4 + β)</span>
            <code className="m">cand = (ax*(Te+Tw) + ay*(Tn+Ts) + rhs)/denom;</code>
            <p>Neighbours via circshift, so the whole grid updates without nested loops.</p>
          </div>
          <div className="map-card rv">
            <div className="eyebrow">Cooling term</div>
            <span className="eq">β = 2hΔx² / (k t)</span>
            <code className="m">
              beta = 2*h/(k*t);
              <br />
              denom = 2*ax + 2*ay + beta;
            </code>
            <p>Both faces lose heat to ambient through h; thin plates feel it more.</p>
          </div>
          <div className="map-card rv">
            <div className="eyebrow">Over-relaxation</div>
            <span className="eq">T ← T + ω(T* − T), ω = 1.55</span>
            <code className="m">T(red) = T(red) + omega*(cand(red) - T(red));</code>
            <p>Red then black nodes: a vectorised successive over-relaxation sweep.</p>
          </div>
          <div className="map-card rv">
            <div className="eyebrow">Heat sources</div>
            <span className="eq">Q(x,y) = P·w(x,y) / (∬w dA · t)</span>
            <code className="m">q = P*w / (sum(w(:))*dx*dy*t);</code>
            <p>Gaussian weights scaled so the plate emits exactly the heat load.</p>
          </div>
          <div className="map-card rv">
            <div className="eyebrow">Convergence</div>
            <span className="eq">max |Tₙ₊₁ − Tₙ| &lt; 10⁻⁴ °C</span>
            <code className="m">
              delta = max(abs(T(:) - Told(:)));
              <br />
              if delta &lt; tol, break; end
            </code>
            <p>Trace is saved and plotted as convergence.png.</p>
          </div>
        </div>
      </div>

      <div className="oct-block">
        <div className="oct-h">
          <div>
            <div className="eyebrow">E / Cooling comparison</div>
            <h3>
              NATURAL, SINK,
              <br />
              FAN, FAN + SINK
            </h3>
          </div>
          <p>
            Output of cooling_analysis(&apos;laptop&apos;). Only the convection coefficient h changes; plate, material
            and heat load stay fixed. The h values are illustrative.
          </p>
        </div>
        <div className="oct-card rv">
          <div className="tbl-wrap">
            <table className="tbl">
              <thead>
                <tr>
                  <th>Method</th>
                  <th>h (W/m²·K)</th>
                  <th>Peak (°C)</th>
                  <th>Mean (°C)</th>
                  <th>Effectiveness</th>
                  <th>Area &gt; 85 °C</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Natural convection</td>
                  <td>10.0</td>
                  <td>121.2</td>
                  <td>51.8</td>
                  <td>
                    0 %<span className="bar" style={{ width: '2%' }} />
                  </td>
                  <td>15.0 %</td>
                </tr>
                <tr>
                  <td>Passive heatsink</td>
                  <td>35.0</td>
                  <td>80.8</td>
                  <td>37.4</td>
                  <td>
                    41.5 %<span className="bar" style={{ width: '41.5%' }} />
                  </td>
                  <td>0 %</td>
                </tr>
                <tr>
                  <td>Fan cooling</td>
                  <td>70.0</td>
                  <td>62.1</td>
                  <td>31.6</td>
                  <td>
                    60.8 %<span className="bar" style={{ width: '60.8%' }} />
                  </td>
                  <td>0 %</td>
                </tr>
                <tr>
                  <td>Fan + heatsink</td>
                  <td>132.4</td>
                  <td>48.9</td>
                  <td>28.3</td>
                  <td>
                    74.3 %<span className="bar" style={{ width: '74.3%' }} />
                  </td>
                  <td>0 %</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="muted-small" style={{ margin: '12px 0 0', lineHeight: 1.55 }}>
            Effectiveness = (T<sub>peak,natural</sub> − T<sub>peak</sub>) / (T<sub>peak,natural</sub> − T
            <sub>ambient</sub>). Laptop, 41 × 41 grid, 85 W electrical, 90 % converted to heat.
          </p>
        </div>
      </div>

      <div className="oct-block">
        <div className="oct-h">
          <div>
            <div className="eyebrow">F / Verification</div>
            <h3>
              CHECKED BEFORE
              <br />
              IT IS TRUSTED
            </h3>
          </div>
          <p>
            verify_model() runs four checks. Results below are from the laptop profile. The Octave solver gives 121.2 °C
            and 48.9 °C, matching this page&apos;s default run.
          </p>
        </div>
        <div className="tests">
          <div className="test rv">
            <span className="ok">PASS</span>
            <b>Partial derivatives</b>
            <span>Numeric gradient vs analytic ∂T/∂x, ∂T/∂y</span>
            <span style={{ marginTop: 6, color: '#8fd1a9' }}>
              max interior error 0.0043 °C/unit
              <br />
              prototype peak 100.0 °C
            </span>
          </div>
          <div className="test rv">
            <span className="ok">PASS</span>
            <b>Mesh convergence</b>
            <span>Peak temperature across 21 → 81 grid points</span>
            <span style={{ marginTop: 6, color: '#8fd1a9' }}>
              48.7 → 48.9 °C
              <br />
              last refinement moved 0.22 %
            </span>
          </div>
          <div className="test rv">
            <span className="ok">PASS</span>
            <b>Energy balance</b>
            <span>Heat generated = faces + fixed edges</span>
            <span style={{ marginTop: 6, color: '#8fd1a9' }}>
              76.5 W: faces 96 %, edges 4 %
              <br />
              imbalance 0.01 %
            </span>
          </div>
          <div className="test rv">
            <span className="ok">PASS</span>
            <b>Cooling monotonic</b>
            <span>Higher h never raises the peak</span>
            <span style={{ marginTop: 6, color: '#8fd1a9' }}>
              h 10 → 200 W/m²K
              <br />
              121.2 → 42.5 °C
            </span>
          </div>
        </div>
      </div>

      <div className="oct-block">
        <div className="oct-h">
          <div>
            <div className="eyebrow">G / Run it</div>
            <h3>
              THREE COMMANDS
              <br />
              TO A FULL REPORT
            </h3>
          </div>
          <p>No toolboxes needed. Results are written to a results/ folder next to the script.</p>
        </div>
        <div className="run-grid">
          <div className="term rv">
            <div className="term-head">
              <i />
              <i />
              <i />
            </div>
            <pre>
              <span className="c"># 1. all-in-one, default device (laptop)</span>
              {'\n'}
              <span className="p">$</span> octave electrotherm_octave.m
              {'\n\n'}
              <span className="c"># 2. or call the pieces yourself</span>
              {'\n'}
              <span className="p">octave:1&gt;</span> thermal_analysis(&apos;gpu&apos;, &apos;results&apos;, 61);
              {'\n'}
              <span className="p">octave:2&gt;</span> cooling_analysis(&apos;phone&apos;);
              {'\n'}
              <span className="p">octave:3&gt;</span> verify_model(&apos;cpu&apos;);
              {'\n\n'}
              <span className="c"># devices</span>
              {'\n'}
              <span className="g">phone  laptop  motherboard  circuit  gpu  cpu  power  custom</span>
              {'\n\n'}
              <span className="c"># no display (server / CI)? use a graphics toolkit that can draw offscreen,</span>
              {'\n'}
              <span className="c"># e.g.  graphics_toolkit(&apos;gnuplot&apos;)  before running.</span>
            </pre>
          </div>
          <div className="oct-card rv">
            <div className="card-kicker">Project folder</div>
            <pre className="tree" style={{ marginTop: 12 }}>
              <span className="d">ElectroTherm/</span>
              {'\n'}├─ <span className="f">index.html</span>
              {'\n'}├─ <span className="d">octave/</span>
              {'\n'}│  ├─ <span className="f">electrotherm_octave.m</span>  <span className="c">all-in-one</span>
              {'\n'}│  ├─ <span className="f">device_profiles.m</span>
              {'\n'}│  ├─ <span className="f">solve_plate.m</span>
              {'\n'}│  ├─ <span className="f">thermal_cmap.m</span>
              {'\n'}│  ├─ <span className="f">thermal_analysis.m</span>
              {'\n'}│  ├─ <span className="f">cooling_analysis.m</span>
              {'\n'}│  └─ <span className="f">verify_model.m</span>
              {'\n'}└─ <span className="d">results/</span>  <span className="c">created on first run</span>
              {'\n'}   ├─ <span className="f">temperature_before.csv / .png</span>
              {'\n'}   ├─ <span className="f">temperature_after.csv / .png</span>
              {'\n'}   ├─ <span className="f">temperature_variation.png</span>
              {'\n'}   ├─ <span className="f">partial_derivatives.png</span>
              {'\n'}   ├─ <span className="f">surface_3d.png</span>
              {'\n'}   ├─ <span className="f">cooling_effectiveness.png</span>
              {'\n'}   ├─ <span className="f">cooling_comparison.csv</span>
              {'\n'}   └─ <span className="f">summary.txt</span>
            </pre>
          </div>
        </div>
        <div className="oct-note rv">
          <b>Read the results correctly.</b> These are mathematical simulation outputs on a simplified 2D equivalent
          plate, not infrared-camera measurements. Powers, sizes, hotspot positions and the cooling h values are
          educational example inputs, not manufacturer data.
        </div>
      </div>
    </section>
  );
}
