import React, { useCallback, useEffect, useRef, useState } from 'react';
import { DevicePresetKey, Prediction, scoreFromPredictions } from '../thermal/solver';
import { pcbHint } from '../thermal/renderers';

export interface DeviceKnowledge {
  icon: string;
  name: string;
  short: string;
  what: string;
  heat: string;
}

export const DEVICE_INFO: Record<DevicePresetKey, DeviceKnowledge> = {
  phone: {
    icon: '📱',
    name: 'Smartphone',
    short: 'smartphone',
    what: 'A hand-held touchscreen device with a battery inside. Everything sits on a small main board behind the screen.',
    heat: 'The processor and the charging chip run hottest. There is no fan, so heat leaves through the metal frame and the back.',
  },
  laptop: {
    icon: '💻',
    name: 'Laptop',
    short: 'laptop',
    what: 'A folding computer with a keyboard. The processor and graphics chip sit under the keyboard area.',
    heat: 'CPU and GPU form two hotspots. Heat pipes carry it to a small fan and vents.',
  },
  motherboard: {
    icon: '🖥️',
    name: 'Desktop motherboard',
    short: 'motherboard',
    what: 'The big flat board inside a desktop PC, about the size of a sheet of paper, with a CPU socket, RAM slots and expansion slots.',
    heat: 'The CPU socket region is the strongest source, with the power-delivery chips (VRM) and chipset next.',
  },
  circuit: {
    icon: '🔌',
    name: 'Circuit board / PCB',
    short: 'circuit board',
    what: 'A small board with chips, resistors and connectors, such as a hobby or Arduino-style board or any compact electronics module.',
    heat: 'Usually one main power chip and a voltage regulator generate most of the heat.',
  },
  gpu: {
    icon: '🎮',
    name: 'Graphics card',
    short: 'graphics card',
    what: 'A long, narrow add-in card with one to three fans or a big heatsink, and a gold-fingered edge connector.',
    heat: 'The GPU chip is a very strong hotspot, with memory and power stages around it.',
  },
  cpu: {
    icon: '🧠',
    name: 'CPU / processor',
    short: 'CPU',
    what: 'A small square chip, often with a shiny metal lid on top and pins or pads underneath.',
    heat: 'Nearly all heat comes from one compact region in the middle of the package.',
  },
  power: {
    icon: '⚡',
    name: 'Power electronics board',
    short: 'power board',
    what: 'Phone chargers, power supplies and motor drivers: big capacitors, a transformer or inductors, and often tall metal heatsink fins.',
    heat: 'Switching transistors and the transformer area dominate the heat.',
  },
  custom: {
    icon: '🛠️',
    name: 'Custom setup',
    short: 'custom',
    what: 'Something else. You choose the size, power and material yourself.',
    heat: 'You define the heat source and cooling in the input deck.',
  },
};

type QuizNodeKey = 'start' | 'screen' | 'nos' | 'board';
type QuizOption = [string, string, string?];

const QUIZ_TREE: Record<QuizNodeKey, { q: string; o: QuizOption[] }> = {
  start: {
    q: 'Does it have a screen?',
    o: [
      ['Yes, it has a screen', 'screen'],
      ['No screen, just a board, chip or box', 'nos'],
    ],
  },
  screen: {
    q: 'What kind of device is it?',
    o: [
      ['Fits in one hand', '=phone'],
      ['Opens like a book, with a keyboard', '=laptop'],
      ['A flat tablet or a monitor', '=laptop', 'Closest match: a thin plate with a chip behind the screen.'],
    ],
  },
  nos: {
    q: 'What does it look like?',
    o: [
      ['A flat board covered in small parts', 'board'],
      ['A small square chip, often with a metal lid', '=cpu'],
      ['A box or board with big capacitors, a transformer or heatsink fins', '=power'],
      ['Something else', '=custom'],
    ],
  },
  board: {
    q: 'How big is the board?',
    o: [
      ['Smaller than your hand', '=circuit'],
      ['Long and narrow, with fans or a big heatsink and a gold edge connector', '=gpu'],
      ['About the size of a sheet of paper, with a CPU socket and RAM slots', '=motherboard'],
      [
        'I am not sure',
        '=circuit',
        'Starting with a generic circuit board. You can change the size and power afterwards.',
      ],
    ],
  },
};

interface MobileNetModel {
  classify: (img: HTMLCanvasElement, topk?: number) => Promise<Prediction[]>;
}

declare global {
  interface Window {
    tf?: unknown;
    mobilenet?: { load: (cfg: { version: number; alpha: number }) => Promise<MobileNetModel> };
  }
}

let modelPromise: Promise<MobileNetModel> | null = null;

function addScript(src: string): Promise<void> {
  return new Promise((res, rej) => {
    const t = document.createElement('script');
    t.src = src;
    t.onload = () => res();
    t.onerror = () => rej(new Error('load ' + src));
    document.head.appendChild(t);
  });
}

function loadModel(): Promise<MobileNetModel> {
  if (modelPromise) return modelPromise;
  modelPromise = (async () => {
    if (!window.tf) {
      await addScript('https://cdn.jsdelivr.net/npm/@tensorflow/tfjs@4.22.0/dist/tf.min.js');
    }
    if (!window.mobilenet) {
      await addScript('https://cdn.jsdelivr.net/npm/@tensorflow-models/mobilenet@2.1.1/dist/mobilenet.min.js');
    }
    if (!window.mobilenet) throw new Error('mobilenet unavailable');
    return window.mobilenet.load({ version: 2, alpha: 1.0 });
  })();
  modelPromise.catch(() => {
    modelPromise = null;
  });
  return modelPromise;
}

type ScanTab = 'camera' | 'upload' | 'ask';
type CameraMsg =
  | null
  | { kind: 'unavailable' }
  | { kind: 'starting' }
  | { kind: 'blocked' }
  | { kind: 'none' };

interface ScanAnalysis {
  scores: Record<DevicePresetKey, number>;
  preds: Prediction[] | null;
  hint: { score: number; green: number; texture: number };
  modelErr: boolean;
}

interface DeviceScannerModalProps {
  open: boolean;
  onClose: () => void;
  onApplyProfile: (key: DevicePresetKey) => void;
}

export function DeviceScannerModal({ open, onClose, onApplyProfile }: DeviceScannerModalProps) {
  const [tab, setTab] = useState<ScanTab>('camera');
  const [facing, setFacing] = useState<'environment' | 'user'>('environment');
  const [live, setLive] = useState(false);
  const [frozen, setFrozen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [camMsg, setCamMsg] = useState<CameraMsg>(null);
  const [dragOver, setDragOver] = useState(false);
  const [analysis, setAnalysis] = useState<ScanAnalysis | null>(null);
  const [quizPath, setQuizPath] = useState<QuizNodeKey[]>(['start']);
  const [quizResult, setQuizResult] = useState<{ key: DevicePresetKey; note?: string } | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const shotRef = useRef<HTMLCanvasElement | null>(null);
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setLive(false);
  }, []);

  const startCamera = useCallback(
    async (nextFacing: 'environment' | 'user') => {
      stopCamera();
      setFrozen(false);
      setBusy(false);
      setAnalysis(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCamMsg({ kind: 'unavailable' });
        return;
      }
      setCamMsg({ kind: 'starting' });
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: nextFacing }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });
        streamRef.current = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          await videoRef.current.play().catch(() => {});
        }
        setCamMsg(null);
        setLive(true);
      } catch (e: unknown) {
        const err = e as { name?: string };
        const denied = err && (err.name === 'NotAllowedError' || err.name === 'SecurityError');
        setCamMsg(denied ? { kind: 'blocked' } : { kind: 'none' });
      }
    },
    [stopCamera]
  );

  useEffect(() => {
    if (open) {
      document.body.classList.add('scan-lock');
      setTab('camera');
      setAnalysis(null);
      setQuizPath(['start']);
      setQuizResult(null);
      void startCamera(facing);
      const timer = setTimeout(() => closeBtnRef.current?.focus(), 50);
      return () => clearTimeout(timer);
    }
    stopCamera();
    document.body.classList.remove('scan-lock');
    setFrozen(false);
    setBusy(false);
    return undefined;
  }, [open, stopCamera]);

  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const onVis = () => {
      if (document.hidden && tab === 'camera') stopCamera();
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('visibilitychange', onVis);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [open, onClose, tab, stopCamera]);

  const switchTab = (next: ScanTab) => {
    setTab(next);
    setAnalysis(null);
    setQuizResult(null);
    if (next === 'camera') {
      void startCamera(facing);
    } else {
      stopCamera();
      setCamMsg(null);
      if (next === 'ask') {
        setQuizPath(['start']);
      } else {
        setFrozen(false);
        setBusy(false);
      }
    }
  };

  const identifyCanvas = async (cv: HTMLCanvasElement) => {
    if (busy) return;
    setBusy(true);
    setLive(false);
    setAnalysis(null);
    const hint = pcbHint(cv);
    let preds: Prediction[] | null = null;
    let modelErr = false;
    try {
      const m = await loadModel();
      preds = await m.classify(cv, 8);
    } catch {
      modelErr = true;
    }
    setBusy(false);
    setAnalysis({
      scores: scoreFromPredictions(preds, hint.score),
      preds,
      hint,
      modelErr,
    });
  };

  const handleCapture = () => {
    const video = videoRef.current;
    const shot = shotRef.current;
    if (!streamRef.current || !video || !video.videoWidth || !shot) return;
    const sc = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
    shot.width = Math.round(video.videoWidth * sc);
    shot.height = Math.round(video.videoHeight * sc);
    const ctx = shot.getContext('2d');
    if (ctx) ctx.drawImage(video, 0, 0, shot.width, shot.height);
    setFrozen(true);
    setLive(false);
    void identifyCanvas(shot);
  };

  const handleFile = (f?: File) => {
    if (!f || !/^image\//.test(f.type)) return;
    const shot = shotRef.current;
    if (!shot) return;
    const img = new Image();
    const url = URL.createObjectURL(f);
    img.onload = () => {
      const sc = Math.min(1, 640 / Math.max(img.naturalWidth, img.naturalHeight));
      shot.width = Math.round(img.naturalWidth * sc);
      shot.height = Math.round(img.naturalHeight * sc);
      const ctx = shot.getContext('2d');
      if (ctx) ctx.drawImage(img, 0, 0, shot.width, shot.height);
      URL.revokeObjectURL(url);
      setFrozen(true);
      setLive(false);
      void identifyCanvas(shot);
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  };

  const handleRetake = () => {
    setAnalysis(null);
    if (tab === 'camera') {
      void startCamera(facing);
    } else {
      setFrozen(false);
      setBusy(false);
    }
  };

  const handleFlip = () => {
    const next = facing === 'environment' ? 'user' : 'environment';
    setFacing(next);
    void startCamera(next);
  };

  const renderCard = (key: DevicePresetKey, idx: number, tag: string, best: boolean) => {
    const f = DEVICE_INFO[key];
    return (
      <div
        key={key}
        className={`sc-card${best ? ' best' : ''}`}
        style={{ ['--i' as string]: idx }}
      >
        <div className="sc-ico">{f.icon}</div>
        <div>
          <div className="sc-top">
            <b>{f.name}</b>
            <em>{tag}</em>
          </div>
          <div className="sc-bar">
            <i style={{ width: best ? '100%' : '60%' }} />
          </div>
          <p>{f.what}</p>
          <p>
            <b>Where the heat comes from:</b> {f.heat}
          </p>
          <button className="sc-use" type="button" onClick={() => onApplyProfile(key)}>
            Use the {f.short} profile →
          </button>
        </div>
      </div>
    );
  };

  const renderManualPicker = () => (
    <details className="sc-more">
      <summary>None of these? Choose it yourself</summary>
      <div className="sc-chips">
        {(Object.keys(DEVICE_INFO) as DevicePresetKey[]).map((k) => (
          <button key={k} className="sc-chip" type="button" onClick={() => onApplyProfile(k)}>
            {DEVICE_INFO[k].icon} {DEVICE_INFO[k].name}
          </button>
        ))}
      </div>
    </details>
  );

  const currentQuizKey = quizPath[quizPath.length - 1];
  const currentQuiz = QUIZ_TREE[currentQuizKey];

  const renderRightPanel = () => {
    if (busy) {
      return (
        <div className="scan-empty">
          <b>Analysing…</b>
          Looking at shapes, parts and colours.
          <br />
          The first scan downloads a small recognition model (about 14&nbsp;MB), so it may take a few seconds.
        </div>
      );
    }

    if (tab === 'ask') {
      if (quizResult) {
        return (
          <>
            <div className="eyebrow" style={{ margin: '2px 0 10px' }}>
              Your answers point to
            </div>
            {renderCard(quizResult.key, 0, 'Your answers', true)}
            {quizResult.note && <p className="sc-more">{quizResult.note}</p>}
            {renderManualPicker()}
          </>
        );
      }
      return (
        <div className="scan-empty">
          <b>No camera needed</b>
          Answer the questions on the left. We will pick the closest device profile for you.
        </div>
      );
    }

    if (analysis) {
      const arr = (Object.keys(analysis.scores) as DevicePresetKey[])
        .filter((k) => k !== 'custom')
        .map((k): [DevicePresetKey, number] => [k, analysis.scores[k]])
        .sort((a, b) => b[1] - a[1]);
      const total = arr.reduce((t, a) => t + a[1], 0);
      const topMatches = arr.slice(0, 3).filter((a, i) => i === 0 || a[1] >= arr[0][1] * 0.25);

      return (
        <>
          <div className="sc-seen">
            {analysis.preds && analysis.preds.length > 0 && (
              <>
                Photo model saw:{' '}
                {analysis.preds.slice(0, 3).map((p, idx) => (
                  <React.Fragment key={idx}>
                    {idx > 0 && ' · '}
                    <b>{String(p.className).split(',')[0]}</b> {Math.round(p.probability * 100)}%
                  </React.Fragment>
                ))}
                <br />
              </>
            )}
            {analysis.modelErr && (
              <>
                <span className="warn">
                  Photo model could not load (needs internet), so only a colour clue was used.
                </span>
                <br />
              </>
            )}
            Circuit-board colour clue:{' '}
            {analysis.hint.score > 0.2 ? (
              <>
                <b>{Math.round(analysis.hint.score * 100)}% match</b> (green/blue board colours with fine detail)
              </>
            ) : (
              'weak'
            )}
          </div>

          {total < 0.15 || arr[0][1] < 0.1 ? (
            <>
              <div className="scan-empty">
                <b>Not sure from the photo</b>
                Bare parts like a CPU, graphics card or motherboard are hard for a general photo model. Answer a few
                easy questions and we will find it.
                <div className="scan-actions">
                  <button className="scan-cap" type="button" onClick={() => switchTab('ask')}>
                    Start quick questions →
                  </button>
                </div>
              </div>
              {renderManualPicker()}
            </>
          ) : (
            <>
              <div className="eyebrow" style={{ margin: '2px 0 10px' }}>
                Best guesses
              </div>
              {topMatches.map((a, i) => renderCard(a[0], i, i === 0 ? 'Best match' : 'Also possible', i === 0))}
              <p className="sc-more" style={{ margin: '4px 0 0' }}>
                This is a best guess from one photo. Please confirm it, or try the quick questions.
              </p>
              {renderManualPicker()}
            </>
          )}
        </>
      );
    }

    return (
      <div className="scan-empty">
        <b>{tab === 'camera' ? 'Show us the device' : 'Add a photo'}</b>
        For the best guess:
        <ul>
          <li>Fill most of the frame with the device</li>
          <li>Use bright, even light and avoid glare</li>
          <li>For a bare board, photograph it from straight above</li>
          <li>
            Unsure? Open <u>Quick questions</u>
          </li>
        </ul>
      </div>
    );
  };

  return (
    <div
      className={`scan-ov${open ? ' open' : ''}`}
      id="scanOverlay"
      data-tab={tab}
      role="dialog"
      aria-modal="true"
      aria-labelledby="scanTitle"
      aria-hidden={!open}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="scan-dlg">
        <div className="scan-head">
          <div>
            <div className="eyebrow">Device finder</div>
            <h3 id="scanTitle">
              POINT. SNAP.
              <br />
              WE&apos;LL GUESS WHAT IT IS.
            </h3>
            <p>
              No electronics knowledge needed. Show the device to your camera, upload a photo, or answer a few simple
              questions. We suggest a profile and you confirm it.
            </p>
          </div>
          <button
            ref={closeBtnRef}
            className="scan-x"
            id="scanClose"
            type="button"
            aria-label="Close"
            onClick={onClose}
          >
            ✕
          </button>
        </div>

        <div className="scan-tabs" role="tablist">
          <button
            className={`scan-tab${tab === 'camera' ? ' on' : ''}`}
            type="button"
            role="tab"
            aria-selected={tab === 'camera'}
            onClick={() => switchTab('camera')}
          >
            📷 Camera
          </button>
          <button
            className={`scan-tab${tab === 'upload' ? ' on' : ''}`}
            type="button"
            role="tab"
            aria-selected={tab === 'upload'}
            onClick={() => switchTab('upload')}
          >
            🖼 Upload photo
          </button>
          <button
            className={`scan-tab${tab === 'ask' ? ' on' : ''}`}
            type="button"
            role="tab"
            aria-selected={tab === 'ask'}
            onClick={() => switchTab('ask')}
          >
            ❓ Not sure? Quick questions
          </button>
        </div>

        <div className="scan-body">
          <div className="scan-left">
            <div className={`scan-view${live ? ' live' : ''}${frozen ? ' frozen' : ''}${busy ? ' busy' : ''}`} id="scanView">
              <video ref={videoRef} id="scanVideo" playsInline muted autoPlay />
              <canvas ref={shotRef} className="shot" id="scanShot" />
              <span className="scan-corner tl" />
              <span className="scan-corner tr" />
              <span className="scan-corner bl" />
              <span className="scan-corner br" />
              <span className="scan-line" />
              <div className="scan-hint" id="scanHint">
                FILL THE FRAME · GOOD LIGHT · HOLD STEADY
              </div>
              <div className="scan-msg" id="scanMsg" hidden={!camMsg}>
                {camMsg?.kind === 'unavailable' && (
                  <>
                    <b>Camera not available here</b>
                    <span>
                      This page needs https or localhost to use the camera. Use <u>Upload photo</u> or{' '}
                      <u>Quick questions</u> instead.
                    </span>
                  </>
                )}
                {camMsg?.kind === 'starting' && (
                  <>
                    <b>Starting camera…</b>
                    <span>Please allow camera access when your browser asks.</span>
                  </>
                )}
                {camMsg?.kind === 'blocked' && (
                  <>
                    <b>Camera blocked</b>
                    <span>
                      Allow camera access in your browser settings, or use <u>Upload photo</u> / <u>Quick questions</u>.
                    </span>
                  </>
                )}
                {camMsg?.kind === 'none' && (
                  <>
                    <b>No camera found</b>
                    <span>
                      Try <u>Upload photo</u> or <u>Quick questions</u> instead.
                    </span>
                  </>
                )}
              </div>
            </div>

            <label
              className={`scan-drop${dragOver ? ' over' : ''}`}
              id="scanDrop"
              htmlFor="scanFile"
              onDragEnter={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                setDragOver(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                handleFile(e.dataTransfer.files[0]);
              }}
            >
              <b>Drop a photo here</b>
              <span>
                or tap to choose / take one
                <br />
                JPG, PNG, WebP · stays on your device
              </span>
            </label>
            <input
              ref={fileInputRef}
              type="file"
              id="scanFile"
              accept="image/*"
              hidden
              onChange={(e) => {
                handleFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />

            <div className="scan-q" id="scanQ">
              <div className="scan-steps">
                {[1, 2, 3].map((step) => (
                  <i key={step} className={step <= quizPath.length ? 'on' : ''} />
                ))}
              </div>
              <div className="eyebrow">Question {quizPath.length}</div>
              <h4>{currentQuiz.q}</h4>
              {currentQuiz.o.map((opt, idx) => (
                <button
                  key={idx}
                  className="scan-opt"
                  type="button"
                  onClick={() => {
                    if (opt[1].startsWith('=')) {
                      setQuizResult({ key: opt[1].slice(1) as DevicePresetKey, note: opt[2] });
                    } else {
                      setQuizPath((prev) => [...prev, opt[1] as QuizNodeKey]);
                    }
                  }}
                >
                  {opt[0]}
                </button>
              ))}
              {quizPath.length > 1 && (
                <button
                  className="scan-back"
                  type="button"
                  onClick={() => {
                    setQuizResult(null);
                    setQuizPath((prev) => prev.slice(0, -1));
                  }}
                >
                  ← Back
                </button>
              )}
            </div>

            <div className="scan-actions scan-camonly" id="scanActions" style={frozen ? { display: 'none' } : undefined}>
              <button className="scan-cap" id="scanCapture" type="button" onClick={handleCapture}>
                ◉ Capture &amp; identify
              </button>
              <button className="scan-sec" id="scanFlip" type="button" onClick={handleFlip}>
                ⟲ Flip camera
              </button>
            </div>

            <div className="scan-actions" id="scanRetakeRow" hidden={!frozen}>
              <button className="scan-sec" id="scanRetake" type="button" onClick={handleRetake}>
                ↺ Scan again
              </button>
            </div>

            <div className="scan-priv">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M12 3l7 3v5c0 4.5-3 8-7 10-4-2-7-5.5-7-10V6z" />
                <path d="M9 12l2 2 4-4" />
              </svg>
              <span>
                Your photo is analysed inside this browser tab. It is never uploaded or saved, and the camera switches
                off when you close this window.
              </span>
            </div>
          </div>

          <div className="scan-right" id="scanOut" aria-live="polite">
            {renderRightPanel()}
          </div>
        </div>
      </div>
    </div>
  );
}
