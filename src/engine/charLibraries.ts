import type { CharLibraryKey } from './types';

export interface CharLibraryDef {
  label: string;
  chars: string;
}

export const CHAR_LIBRARIES: Record<CharLibraryKey, CharLibraryDef> = {
  standard: {
    label: 'Standard Ramp',
    chars: " .'`^\",:;Il!i><~+_-?][}{1)(|\\/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  },
  dense: {
    label: 'Dense Typographic',
    chars: ' .:-=+*#%@&$WMB8Q0OZ#X',
  },
  minimal: {
    label: 'Minimal Structural',
    chars: ' .:+*#@',
  },
  alpha: {
    label: 'Alphabetic (A-z)',
    chars: ' iltjrfvczxnuoseaTYULJCXOVZPQDBKHMWR',
  },
  upper: {
    label: 'Uppercase (A-Z)',
    chars: ' ILTJFVCSUXOYZAPDBKNHMRW',
  },
  lower: {
    label: 'Lowercase (a-z)',
    chars: ' iltrjcvxznuoseadpbqhkmgw',
  },
  numeric: {
    label: 'Numeric (0-9)',
    chars: ' 1723549608',
  },
  punct: {
    label: 'Punctuation',
    chars: ' .,:;\'"`^~-_!?/\\|()[]{}',
  },
  special: {
    label: 'Special Symbols',
    chars: ' ·°•+*×÷=±≠≈∞§¶#%&@▓█',
  },
  math: {
    label: 'Mathematical',
    chars: ' ·−+±×÷=≠≈≡≤≥∑∏∫∂∇√∞⊕⊗',
  },
  binary: {
    label: 'Binary (01)',
    chars: ' 01',
  },
  blocks: {
    label: 'Unicode Blocks',
    chars: ' ░▒▓█',
  },
  random: {
    label: 'Random / Seeded',
    chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#$%&*@+=',
  },
  custom: {
    label: 'Custom Characters',
    chars: ' .:-=+*#%@ASCIOM',
  },
};

export const FONT_OPTIONS: { id: string; label: string }[] = [
  { id: '"JetBrains Mono", Consolas, monospace', label: 'JetBrains Mono' },
  { id: '"Courier New", Courier, monospace', label: 'Courier New' },
  { id: '"Lucida Console", Monaco, monospace', label: 'Lucida / Monaco' },
  { id: 'Menlo, "SFMono-Regular", monospace', label: 'Menlo / SF Mono' },
  { id: '"Plus Jakarta Sans", Helvetica, sans-serif', label: 'Plus Jakarta Sans' },
];

const densityCache = new Map<string, string[]>();
let calibCanvas: HTMLCanvasElement | null = null;
let calibCtx: CanvasRenderingContext2D | null = null;

function ensureCalibrationContext(): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!calibCanvas) {
    calibCanvas = document.createElement('canvas');
    calibCanvas.width = 28;
    calibCanvas.height = 28;
    calibCtx = calibCanvas.getContext('2d', { willReadFrequently: true });
  }
  return calibCtx;
}

export function getCalibratedChars(
  rawChars: string,
  fontFamily: string,
  calibrate: boolean,
  reverseOrder: boolean
): string[] {
  const unique = Array.from(new Set(Array.from(rawChars)));
  if (unique.length < 2) {
    return reverseOrder ? ['#', ' '] : [' ', '#'];
  }
  if (!calibrate) {
    return reverseOrder ? [...unique].reverse() : unique;
  }

  const ctx = ensureCalibrationContext();
  if (!ctx) {
    return reverseOrder ? [...unique].reverse() : unique;
  }

  const key = `${fontFamily}||${unique.join('')}`;
  let sorted = densityCache.get(key);
  if (!sorted) {
    const scored = unique.map((ch) => {
      ctx.clearRect(0, 0, 28, 28);
      ctx.fillStyle = '#ffffff';
      ctx.font = `20px ${fontFamily}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ch, 14, 15);
      const data = ctx.getImageData(0, 0, 28, 28).data;
      let sum = 0;
      for (let i = 3; i < data.length; i += 4) {
        sum += data[i];
      }
      return { ch, score: sum };
    });
    scored.sort((a, b) => a.score - b.score);
    sorted = scored.map((s) => s.ch);
    densityCache.set(key, sorted);
  }
  return reverseOrder ? [...sorted].reverse() : sorted;
}

export function prepareCustomPhraseChars(customStr: string): string[] {
  const cleaned = customStr.replace(/[\r\n]+/g, ' ');
  if (!cleaned.trim()) {
    return Array.from('ASCIOM ');
  }
  const withSeparator = cleaned.length > 1 && !cleaned.endsWith(' ') ? `${cleaned} ` : cleaned;
  return Array.from(withSeparator);
}

export function resolveEngineCharSet(
  libKey: CharLibraryKey,
  customStr: string,
  fontFamily: string,
  calibrate: boolean,
  reverseOrder: boolean
): string[] {
  const raw =
    libKey === 'custom'
      ? customStr.trim().length >= 1
        ? customStr.includes(' ')
          ? customStr
          : ` ${customStr}`
        : ' ASCIOM'
      : CHAR_LIBRARIES[libKey]?.chars || CHAR_LIBRARIES.standard.chars;
  return getCalibratedChars(raw, fontFamily, calibrate && libKey !== 'random', reverseOrder);
}
