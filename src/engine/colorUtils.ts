export function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

export function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

export function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const expanded =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const n = parseInt(expanded, 16);
  if (Number.isNaN(n)) return [255, 255, 255];
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex(r: number, g: number, b: number): string {
  return (
    '#' +
    [r, g, b]
      .map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'))
      .join('')
  );
}

export function adjustColorHSL(
  r: number,
  g: number,
  b: number,
  satMult: number,
  hueDeg: number,
  intensity: number
): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  let h = 0;
  let s = 0;
  let l = (max + min) / 2;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
  }

  h = (h + hueDeg / 360 + 10) % 1;
  s = clamp(s * satMult, 0, 1);
  l = clamp(l * intensity, 0, 1);

  const hue2rgb = (p: number, q: number, tIn: number): number => {
    let t = tIn;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };

  let rr: number;
  let gg: number;
  let bb: number;
  if (s === 0) {
    rr = gg = bb = l;
  } else {
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    rr = hue2rgb(p, q, h + 1 / 3);
    gg = hue2rgb(p, q, h);
    bb = hue2rgb(p, q, h - 1 / 3);
  }
  return [Math.round(rr * 255), Math.round(gg * 255), Math.round(bb * 255)];
}

export function lerpColor(
  c1: [number, number, number],
  c2: [number, number, number],
  t: number
): [number, number, number] {
  const k = clamp(t, 0, 1);
  return [
    Math.round(c1[0] + (c2[0] - c1[0]) * k),
    Math.round(c1[1] + (c2[1] - c1[1]) * k),
    Math.round(c1[2] + (c2[2] - c1[2]) * k),
  ];
}

export function sampleGradient(stopsHex: string[], t: number): [number, number, number] {
  const n = stopsHex.length - 1;
  if (n <= 0) return hexToRgb(stopsHex[0] || '#ffffff');
  const pos = clamp(t, 0, 1) * n;
  const idx = Math.min(Math.floor(pos), n - 1);
  return lerpColor(hexToRgb(stopsHex[idx]), hexToRgb(stopsHex[idx + 1]), pos - idx);
}

export function nearestPaletteColor(
  r: number,
  g: number,
  b: number,
  palRgb: [number, number, number][]
): [number, number, number] {
  let best = palRgb[0] || [255, 255, 255];
  let bestDist = Infinity;
  for (const p of palRgb) {
    const d =
      (r - p[0]) * (r - p[0]) * 0.3 +
      (g - p[1]) * (g - p[1]) * 0.59 +
      (b - p[2]) * (b - p[2]) * 0.11;
    if (d < bestDist) {
      bestDist = d;
      best = p;
    }
  }
  return best;
}

export interface PixelGridAnalysis {
  cols: number;
  rows: number;
  rArr: Uint8Array;
  gArr: Uint8Array;
  bArr: Uint8Array;
  aArr: Uint8Array;
  lumaArr: Float32Array;
  edgeArr: Float32Array;
  angleArr: Float32Array;
}

export function analyzePixelGrid(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  cellW: number,
  cellH: number,
  brightness: number,
  contrast: number,
  edgeBoost: number
): PixelGridAnalysis {
  const safeCellW = Math.max(2, cellW);
  const safeCellH = Math.max(2, cellH);
  const cols = Math.max(4, Math.floor(w / safeCellW));
  const rows = Math.max(4, Math.floor(h / safeCellH));
  const total = cols * rows;

  const rArr = new Uint8Array(total);
  const gArr = new Uint8Array(total);
  const bArr = new Uint8Array(total);
  const aArr = new Uint8Array(total);
  const lumaArr = new Float32Array(total);
  const edgeArr = new Float32Array(total);
  const angleArr = new Float32Array(total);

  const clampedContrast = clamp(contrast, -120, 120);
  const cFactor = (259 * (clampedContrast + 255)) / (255 * (259 - clampedContrast));
  const bOff = brightness * 1.6;

  for (let row = 0; row < rows; row++) {
    const y0 = Math.floor(row * safeCellH);
    const y1 = Math.min(h, Math.max(y0 + 1, Math.floor((row + 1) * safeCellH)));
    const stepY = Math.max(1, Math.floor((y1 - y0) / 3));

    for (let col = 0; col < cols; col++) {
      const x0 = Math.floor(col * safeCellW);
      const x1 = Math.min(w, Math.max(x0 + 1, Math.floor((col + 1) * safeCellW)));
      const stepX = Math.max(1, Math.floor((x1 - x0) / 3));

      let sr = 0;
      let sg = 0;
      let sb = 0;
      let sa = 0;
      let cnt = 0;

      for (let y = y0; y < y1; y += stepY) {
        const ro = y * w;
        for (let x = x0; x < x1; x += stepX) {
          const idx = (ro + x) * 4;
          sr += data[idx];
          sg += data[idx + 1];
          sb += data[idx + 2];
          sa += data[idx + 3];
          cnt++;
        }
      }

      const inv = 1 / (cnt || 1);
      const gi = row * cols + col;
      const rr = clamp(cFactor * (sr * inv + bOff - 128) + 128, 0, 255);
      const gg = clamp(cFactor * (sg * inv + bOff - 128) + 128, 0, 255);
      const bb = clamp(cFactor * (sb * inv + bOff - 128) + 128, 0, 255);
      const aa = clamp(sa * inv, 0, 255);

      rArr[gi] = rr;
      gArr[gi] = gg;
      bArr[gi] = bb;
      aArr[gi] = aa;
      lumaArr[gi] = (0.2126 * rr + 0.7152 * gg + 0.0722 * bb) / 255;
    }
  }

  for (let y = 1; y < rows - 1; y++) {
    for (let x = 1; x < cols - 1; x++) {
      const i = y * cols + x;
      const gx =
        -lumaArr[i - cols - 1] +
        lumaArr[i - cols + 1] -
        2 * lumaArr[i - 1] +
        2 * lumaArr[i + 1] -
        lumaArr[i + cols - 1] +
        lumaArr[i + cols + 1];
      const gy =
        -lumaArr[i - cols - 1] -
        2 * lumaArr[i - cols] -
        lumaArr[i - cols + 1] +
        lumaArr[i + cols - 1] +
        2 * lumaArr[i + cols] +
        lumaArr[i + cols + 1];
      edgeArr[i] = Math.min(1, Math.hypot(gx, gy) * 0.65);
      angleArr[i] = Math.atan2(gy, gx);
    }
  }

  if (edgeBoost > 0) {
    const eb = edgeBoost / 180;
    for (let i = 0; i < total; i++) {
      lumaArr[i] = clamp(
        lumaArr[i] + edgeArr[i] * eb * (lumaArr[i] > 0.5 ? 1 : -0.6),
        0,
        1
      );
    }
  }

  return { cols, rows, rArr, gArr, bArr, aArr, lumaArr, edgeArr, angleArr };
}

export interface FileValidationResult {
  valid: boolean;
  kind?: 'image' | 'video';
  warning?: string;
  error?: string;
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'svg']);
const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov', 'ogv', 'm4v']);

export function validateMediaFile(
  file: { name: string; type: string; size: number },
  expectedKind?: 'image' | 'video'
): FileValidationResult {
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  const mime = (file.type || '').toLowerCase();

  const isImg = mime.startsWith('image/') || IMAGE_EXTENSIONS.has(ext);
  const isVid = mime.startsWith('video/') || VIDEO_EXTENSIONS.has(ext);

  if (expectedKind === 'image' && !isImg) {
    return {
      valid: false,
      error: `Unsupported image format "${ext || mime || 'unknown'}". Please select PNG, JPG, JPEG, WebP, GIF, or SVG.`,
    };
  }
  if (expectedKind === 'video' && !isVid) {
    return {
      valid: false,
      error: `Unsupported video format "${ext || mime || 'unknown'}". Please select MP4, WebM, or MOV.`,
    };
  }
  if (!isImg && !isVid) {
    return {
      valid: false,
      error: `Unsupported file "${file.name}". Supported formats: PNG, JPG, WebP, GIF, SVG, MP4, WebM.`,
    };
  }

  const kind: 'image' | 'video' = isVid ? 'video' : 'image';
  const maxHardBytes = kind === 'video' ? 300 * 1024 * 1024 : 45 * 1024 * 1024;
  const warnBytes = kind === 'video' ? 80 * 1024 * 1024 : 12 * 1024 * 1024;

  if (file.size > maxHardBytes) {
    return {
      valid: false,
      error: `File exceeds the ${kind === 'video' ? '300 MB' : '45 MB'} browser processing limit. Please use a smaller file.`,
    };
  }

  const warning =
    file.size > warnBytes
      ? `Large ${kind} detected (${(file.size / (1024 * 1024)).toFixed(1)} MB) — automatically optimizing preview resolution for smooth performance.`
      : undefined;

  return { valid: true, kind, warning };
}

export interface HistoryManager<T> {
  entries: string[];
  index: number;
  maxEntries: number;
}

export function createHistory<T>(initial: T, maxEntries = 50): HistoryManager<T> {
  return {
    entries: [JSON.stringify(initial)],
    index: 0,
    maxEntries,
  };
}

export function pushHistoryState<T>(
  history: HistoryManager<T>,
  nextState: T
): HistoryManager<T> {
  const serialized = JSON.stringify(nextState);
  if (history.entries[history.index] === serialized) {
    return history;
  }
  const truncated = history.entries.slice(0, history.index + 1);
  truncated.push(serialized);
  if (truncated.length > history.maxEntries) {
    truncated.shift();
  }
  return {
    entries: truncated,
    index: truncated.length - 1,
    maxEntries: history.maxEntries,
  };
}

export function undoHistory<T>(
  history: HistoryManager<T>
): { history: HistoryManager<T>; state: T | null } {
  if (history.index <= 0) {
    return { history, state: null };
  }
  const nextIndex = history.index - 1;
  return {
    history: { ...history, index: nextIndex },
    state: JSON.parse(history.entries[nextIndex]) as T,
  };
}

export function redoHistory<T>(
  history: HistoryManager<T>
): { history: HistoryManager<T>; state: T | null } {
  if (history.index >= history.entries.length - 1) {
    return { history, state: null };
  }
  const nextIndex = history.index + 1;
  return {
    history: { ...history, index: nextIndex },
    state: JSON.parse(history.entries[nextIndex]) as T,
  };
}

export function computeFitCanvasDimensions(
  naturalWidth: number,
  naturalHeight: number,
  maxDim = 1024
): { width: number; height: number } {
  const safeW = Math.max(1, Math.round(naturalWidth));
  const safeH = Math.max(1, Math.round(naturalHeight));
  const longest = Math.max(safeW, safeH);
  if (longest <= maxDim) {
    return { width: safeW, height: safeH };
  }
  const ratio = maxDim / longest;
  return {
    width: Math.max(64, Math.round(safeW * ratio)),
    height: Math.max(64, Math.round(safeH * ratio)),
  };
}
