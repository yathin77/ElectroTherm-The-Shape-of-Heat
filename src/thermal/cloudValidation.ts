import { DevicePresetKey, MaterialKey, SourcePattern } from './solver';

// Synchronized verbatim with firebase-blueprint.json & firestore.rules
export const VALID_ID_PATTERN = /^[a-zA-Z0-9_-]+$/;
export const VALID_TITLE_PATTERN = /^\S(.{0,78}\S)?$/;
export const MAX_TITLE_LENGTH = 80;
export const MAX_DISPLAY_NAME_LENGTH = 80;

export const VALID_PRESETS: readonly DevicePresetKey[] = [
  'phone',
  'laptop',
  'motherboard',
  'circuit',
  'gpu',
  'cpu',
  'power',
  'custom',
];

export const VALID_MATERIALS: readonly MaterialKey[] = [
  'aluminium',
  'copper',
  'silicon',
  'fr4',
  'pcb',
];

export const VALID_SOURCES: readonly SourcePattern[] = ['hotspot', 'uniform'];
export const VALID_MESHES: readonly number[] = [25, 33, 41, 49];

export interface ThermalRunInput {
  uid: string;
  title: string;
  preset: DevicePresetKey;
  material: MaterialKey;
  source: SourcePattern;
  power: number;
  fraction: number;
  cooling: number;
  ambient: number;
  width: number;
  height: number;
  thickness: number;
  mesh: number;
  peakTemp: number;
  avgTemp: number;
  coolingImpact: number;
  peakGradient: number;
}

export interface SavedThermalRun extends ThermalRunInput {
  id: string;
  createdAtMs: number;
  updatedAtMs: number;
}

export type ValidationResult<T> = { ok: true; value: T } | { ok: false; error: string };

function isFiniteInRange(val: number, min: number, max: number): boolean {
  return typeof val === 'number' && Number.isFinite(val) && val >= min && val <= max;
}

function roundTo(val: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round(val * factor) / factor;
}

export function sanitizeDisplayName(raw: string | null | undefined): string {
  const collapsed = (raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, MAX_DISPLAY_NAME_LENGTH)
    .trim();
  if (collapsed.length >= 1 && VALID_TITLE_PATTERN.test(collapsed)) {
    return collapsed;
  }
  return 'Thermal Engineer';
}

export function validateRunTitle(raw: string): ValidationResult<string> {
  const normalized = raw.replace(/[\r\n\t]+/g, ' ').trim();
  if (!normalized) {
    return { ok: false, error: 'Enter a name for this thermal run (1–80 characters).' };
  }
  if (normalized.length > MAX_TITLE_LENGTH) {
    return { ok: false, error: `Run name must be ${MAX_TITLE_LENGTH} characters or fewer.` };
  }
  if (!VALID_TITLE_PATTERN.test(normalized)) {
    return { ok: false, error: 'Run name contains unsupported formatting.' };
  }
  return { ok: true, value: normalized };
}

export function buildValidatedRunPayload(input: ThermalRunInput): ValidationResult<ThermalRunInput> {
  if (
    typeof input.uid !== 'string' ||
    input.uid.length < 1 ||
    input.uid.length > 128 ||
    !VALID_ID_PATTERN.test(input.uid)
  ) {
    return { ok: false, error: 'Invalid user identifier.' };
  }

  const titleCheck = validateRunTitle(input.title);
  if (!titleCheck.ok) return titleCheck;

  if (!VALID_PRESETS.includes(input.preset)) {
    return { ok: false, error: 'Unsupported device preset.' };
  }
  if (!VALID_MATERIALS.includes(input.material)) {
    return { ok: false, error: 'Unsupported component material.' };
  }
  if (!VALID_SOURCES.includes(input.source)) {
    return { ok: false, error: 'Unsupported heat-source pattern.' };
  }
  if (!isFiniteInRange(input.power, 1, 250)) {
    return { ok: false, error: 'Power must be between 1 W and 250 W.' };
  }
  if (!isFiniteInRange(input.fraction, 40, 100)) {
    return { ok: false, error: 'Heat conversion fraction must be between 40% and 100%.' };
  }
  if (!isFiniteInRange(input.cooling, 0, 100)) {
    return { ok: false, error: 'Cooling intensity must be between 0% and 100%.' };
  }
  if (!isFiniteInRange(input.ambient, 10, 45)) {
    return { ok: false, error: 'Ambient temperature must be between 10 °C and 45 °C.' };
  }
  if (!isFiniteInRange(input.width, 20, 350)) {
    return { ok: false, error: 'Plate width must be between 20 mm and 350 mm.' };
  }
  if (!isFiniteInRange(input.height, 20, 300)) {
    return { ok: false, error: 'Plate height must be between 20 mm and 300 mm.' };
  }
  if (!isFiniteInRange(input.thickness, 1, 10)) {
    return { ok: false, error: 'Plate thickness must be between 1 mm and 10 mm.' };
  }
  if (!Number.isInteger(input.mesh) || !VALID_MESHES.includes(input.mesh)) {
    return { ok: false, error: 'Grid mesh must be 25, 33, 41, or 49.' };
  }
  if (!isFiniteInRange(input.peakTemp, -50, 5000)) {
    return { ok: false, error: 'Peak temperature is outside supported range.' };
  }
  if (!isFiniteInRange(input.avgTemp, -50, 5000)) {
    return { ok: false, error: 'Average temperature is outside supported range.' };
  }
  if (!isFiniteInRange(input.coolingImpact, -5000, 5000)) {
    return { ok: false, error: 'Cooling impact is outside supported range.' };
  }
  if (!isFiniteInRange(input.peakGradient, 0, 5000)) {
    return { ok: false, error: 'Peak gradient is outside supported range.' };
  }

  return {
    ok: true,
    value: {
      uid: input.uid,
      title: titleCheck.value,
      preset: input.preset,
      material: input.material,
      source: input.source,
      power: roundTo(input.power, 2),
      fraction: roundTo(input.fraction, 2),
      cooling: roundTo(input.cooling, 2),
      ambient: roundTo(input.ambient, 2),
      width: roundTo(input.width, 2),
      height: roundTo(input.height, 2),
      thickness: roundTo(input.thickness, 2),
      mesh: input.mesh,
      peakTemp: roundTo(input.peakTemp, 2),
      avgTemp: roundTo(input.avgTemp, 2),
      coolingImpact: roundTo(input.coolingImpact, 2),
      peakGradient: roundTo(input.peakGradient, 3),
    },
  };
}

export function sortThermalRunsDesc(runs: SavedThermalRun[]): SavedThermalRun[] {
  return [...runs].sort((a, b) => b.updatedAtMs - a.updatedAtMs || a.id.localeCompare(b.id));
}
