import { prepareCustomPhraseChars, resolveEngineCharSet } from './charLibraries';
import {
  adjustColorHSL,
  analyzePixelGrid,
  clamp,
  hexToRgb,
  lerpColor,
  nearestPaletteColor,
  rgbToHex,
  sampleGradient,
  seededRand,
} from './colorUtils';
import type { BaseRenderEngineId, StudioState, VectorGroup } from './types';

export interface RenderContextScratch {
  workCanvas: HTMLCanvasElement;
  workCtx: CanvasRenderingContext2D;
  auxCanvas: HTMLCanvasElement;
  auxCtx: CanvasRenderingContext2D;
  prevCrtCanvas: HTMLCanvasElement;
  prevCrtCtx: CanvasRenderingContext2D;
  prevLumaGrid: Float32Array | null;
}

export function createRenderScratch(): RenderContextScratch {
  const mk = () => {
    const c = document.createElement('canvas');
    c.width = 16;
    c.height = 16;
    return { c, ctx: c.getContext('2d', { willReadFrequently: true })! };
  };
  const a = mk();
  const b = mk();
  const p = mk();
  return {
    workCanvas: a.c,
    workCtx: a.ctx,
    auxCanvas: b.c,
    auxCtx: b.ctx,
    prevCrtCanvas: p.c,
    prevCrtCtx: p.ctx,
    prevLumaGrid: null,
  };
}

function syncScratchSize(scratch: RenderContextScratch, w: number, h: number) {
  if (scratch.workCanvas.width !== w || scratch.workCanvas.height !== h) {
    scratch.workCanvas.width = w;
    scratch.workCanvas.height = h;
    scratch.auxCanvas.width = w;
    scratch.auxCanvas.height = h;
    scratch.prevCrtCanvas.width = w;
    scratch.prevCrtCanvas.height = h;
    scratch.prevLumaGrid = null;
  }
}

export interface RenderFrameResult {
  cols: number;
  rows: number;
  asciiText: string;
  vectorGroups: VectorGroup[];
  renderMs: number;
}

interface InternalPassResult {
  cols: number;
  rows: number;
  asciiText: string;
}

function applyTemporalCoherence(
  lumaArr: Float32Array,
  state: StudioState,
  scratch: RenderContextScratch
) {
  if (state.activeEngine !== 'video' || state.video.temporalCoherence <= 0) return;
  const total = lumaArr.length;
  const alpha = 1 - state.video.temporalCoherence * 0.85;
  if (scratch.prevLumaGrid && scratch.prevLumaGrid.length === total) {
    const mThresh = state.video.motionThreshold / 255;
    for (let i = 0; i < total; i++) {
      const diff = Math.abs(lumaArr[i] - scratch.prevLumaGrid[i]);
      if (state.video.motionAware && diff > mThresh) {
        lumaArr[i] =
          scratch.prevLumaGrid[i] +
          (lumaArr[i] - scratch.prevLumaGrid[i]) * Math.min(1, alpha * 2.2);
      } else if (diff < 0.024) {
        lumaArr[i] = scratch.prevLumaGrid[i];
      } else {
        lumaArr[i] = scratch.prevLumaGrid[i] + (lumaArr[i] - scratch.prevLumaGrid[i]) * alpha;
      }
    }
  }
  scratch.prevLumaGrid = new Float32Array(lumaArr);
}

function applyStillMotionCell(
  ch: string,
  chars: string[],
  r: number,
  c: number,
  rows: number,
  cols: number,
  i: number,
  cellH: number,
  state: StudioState,
  animatedPhase: number
): { ch: string; dx: number; dy: number; visible: boolean; isCursor: boolean } {
  const sm = state.stillMotion;
  if (!sm || sm.mode === 'none' || animatedPhase <= 0.0001) {
    return { ch, dx: 0, dy: 0, visible: true, isCursor: false };
  }

  const intensity = clamp(sm.intensity ?? 0.65, 0.05, 1);
  const total = Math.max(1, rows * cols);

  if (sm.mode === 'typewriter') {
    const cycle = (animatedPhase * 0.055) % 1.18;
    const revealed = Math.floor(clamp(cycle, 0, 1) * total);
    const cursorWidth = Math.max(1, Math.round(cols * 0.04));
    if (i > revealed + cursorWidth) {
      return { ch: ' ', dx: 0, dy: 0, visible: false, isCursor: false };
    }
    if (i >= revealed && i <= revealed + cursorWidth && cycle < 1.02) {
      return { ch: '█', dx: 0, dy: 0, visible: true, isCursor: true };
    }
    return { ch, dx: 0, dy: 0, visible: true, isCursor: false };
  }

  if (sm.mode === 'wave') {
    const wave = Math.sin(c * 0.24 + r * 0.14 - animatedPhase * 1.45);
    const dy = wave * cellH * 0.34 * intensity;
    const dx = Math.cos(r * 0.2 - animatedPhase * 1.1) * cellH * 0.12 * intensity;
    let outCh = ch;
    if (ch !== ' ' && chars.length > 2) {
      const idx = chars.indexOf(ch);
      if (idx >= 0) {
        const shift = Math.round(wave * intensity * 2.2);
        outCh = chars[clamp(idx + shift, 1, chars.length - 1)];
      }
    }
    return { ch: outCh, dx, dy, visible: true, isCursor: false };
  }

  if (ch !== ' ' && chars.length > 2) {
    const step = Math.floor(animatedPhase * 2.4);
    const hash = seededRand(i * 1.37 + step * 19.73);
    if (hash < 0.12 + intensity * 0.38) {
      const idx = chars.indexOf(ch);
      const baseIdx = idx >= 0 ? idx : Math.floor(chars.length / 2);
      const delta = Math.round((seededRand(i * 3.1 + step * 7.3) * 2 - 1) * (1 + intensity * 3.5));
      const nextIdx = clamp(baseIdx + delta, 1, chars.length - 1);
      return { ch: chars[nextIdx], dx: 0, dy: 0, visible: true, isCursor: false };
    }
  }
  return { ch, dx: 0, dy: 0, visible: true, isCursor: false };
}

function renderClassic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  imgData: ImageData,
  state: StudioState,
  scratch: RenderContextScratch,
  vectorOut: VectorGroup[] | null,
  forceTransparent: boolean,
  scaleFactor = 1,
  animatedPhase = 0
): InternalPassResult {
  const p = state.classic;
  const cellH = Math.max(4, Math.round((p.cellSize * scaleFactor) / clamp(p.resolution, 0.4, 2)));
  const cellW = Math.max(3, Math.round(cellH * 0.6 + p.charSpacing * scaleFactor));
  const stepY = Math.max(3, Math.round(cellH * p.lineSpacing));
  const grid = analyzePixelGrid(imgData.data, w, h, cellW, stepY, p.brightness, p.contrast, p.edgeBoost);
  applyTemporalCoherence(grid.lumaArr, state, scratch);

  const isCustomPhrase = p.library === 'custom' && (p.customMode ?? 'phrase') === 'phrase';
  const phraseChars = isCustomPhrase ? prepareCustomPhraseChars(p.customChars) : [];
  const chars = isCustomPhrase
    ? phraseChars
    : resolveEngineCharSet(
        p.library,
        p.customChars,
        p.fontFamily,
        p.calibrateDensity,
        p.reverseOrder
      );

  ctx.clearRect(0, 0, w, h);
  if (!p.transparentBg && !forceTransparent) {
    ctx.fillStyle = p.bgColor;
    ctx.fillRect(0, 0, w, h);
  }

  ctx.fillStyle = p.fgColor;
  ctx.font = `${cellH}px ${p.fontFamily}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const lines: string[] = [];
  const group: VectorGroup | null = vectorOut
    ? {
        id: 'classic-ascii',
        opacity: 1,
        blend: 'normal',
        letterSpacing: p.charSpacing,
        elements: [],
      }
    : null;

  for (let r = 0; r < grid.rows; r++) {
    let line = '';
    const y = r * stepY;
    for (let c = 0; c < grid.cols; c++) {
      const i = r * grid.cols + c;
      if (grid.aArr[i] < 16) {
        line += ' ';
        continue;
      }
      let lum = grid.lumaArr[i];
      if (p.threshold > 0) lum = lum * 255 >= p.threshold ? 1 : 0;
      if (p.invert) lum = 1 - lum;
      const ch = isCustomPhrase
        ? lum < 0.08
          ? ' '
          : phraseChars[i % phraseChars.length]
        : p.library === 'random'
          ? lum < 0.08
            ? ' '
            : chars[Math.floor(seededRand(i + p.randomSeed) * chars.length)]
          : chars[clamp(Math.floor(lum * (chars.length - 1)), 0, chars.length - 1)];
      const mot = applyStillMotionCell(ch, chars, r, c, grid.rows, grid.cols, i, cellH, state, animatedPhase);
      if (!mot.visible) {
        line += ' ';
        continue;
      }
      const drawCh = mot.ch;
      line += drawCh;
      if (drawCh !== ' ') {
        const x = c * cellW + mot.dx;
        const yy = y + mot.dy;
        const alpha = mot.isCursor ? 1 : isCustomPhrase ? clamp(0.18 + lum * 0.82, 0.18, 1) : 1;
        if (isCustomPhrase || mot.isCursor) ctx.globalAlpha = alpha;
        ctx.fillText(drawCh, x, yy);
        if (group) {
          group.elements.push({
            type: 'text',
            x,
            y: yy + cellH * 0.85,
            ch: drawCh,
            color: p.fgColor,
            opacity: alpha,
            size: cellH,
            font: p.fontFamily,
          });
        }
      }
    }
    lines.push(line);
  }
  if (isCustomPhrase) ctx.globalAlpha = 1;

  if (group) vectorOut!.push(group);
  return { cols: grid.cols, rows: grid.rows, asciiText: lines.join('\n') };
}

function renderLayered(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  imgData: ImageData,
  state: StudioState,
  scratch: RenderContextScratch,
  vectorOut: VectorGroup[] | null,
  forceTransparent: boolean,
  scaleFactor = 1,
  overrideSourceColor?: boolean
): InternalPassResult {
  const p = state.layered;
  const useSrcCol = overrideSourceColor ?? p.useSourceColor;
  const cellH = Math.max(5, Math.round(p.cellSize * scaleFactor));
  const cellW = Math.max(3, Math.round(cellH * 0.6));
  const grid = analyzePixelGrid(imgData.data, w, h, cellW, cellH, 0, p.contrast, 16);
  applyTemporalCoherence(grid.lumaArr, state, scratch);

  ctx.clearRect(0, 0, w, h);
  if (!p.transparentBg && !forceTransparent) {
    ctx.fillStyle = p.bgColor;
    ctx.fillRect(0, 0, w, h);
  }

  const font = state.classic.fontFamily;
  ctx.font = `${cellH}px ${font}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  const textLines: string[] = [];

  p.layers.forEach((layer, li) => {
    if (!layer.visible || layer.opacity <= 0.01) return;
    const layerCustomStr = layer.customChars ?? state.classic.customChars;
    const isLayerPhrase =
      layer.library === 'custom' && (layer.customMode ?? state.classic.customMode ?? 'phrase') === 'phrase';
    const layerPhrase = isLayerPhrase ? prepareCustomPhraseChars(layerCustomStr) : [];
    const chars = isLayerPhrase
      ? layerPhrase
      : resolveEngineCharSet(layer.library, layerCustomStr, font, true, false);
    const blendCss =
      layer.blend === 'source-over'
        ? 'normal'
        : layer.blend === 'lighter'
          ? 'screen'
          : layer.blend;
    const group: VectorGroup | null = vectorOut
      ? {
          id: `layer-${li + 1}-${layer.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          opacity: layer.opacity,
          blend: blendCss,
          elements: [],
        }
      : null;

    ctx.save();
    ctx.globalAlpha = clamp(layer.opacity, 0, 1);
    ctx.globalCompositeOperation = layer.blend || 'source-over';

    const stride = Math.max(1, Math.round(1 / clamp(layer.density || 1, 0.25, 1)));
    const bShift = (layer.brightness || 0) / 100;
    const minL = clamp(layer.minLuma ?? 0, 0, 0.95);
    const maxL = clamp(layer.maxLuma ?? 1, minL + 0.05, 1);

    for (let r = 0; r < grid.rows; r += stride) {
      let rowStr = '';
      const y = r * cellH + (layer.offsetY || 0) * scaleFactor;
      for (let c = 0; c < grid.cols; c += stride) {
        const i = r * grid.cols + c;
        if (grid.aArr[i] < 16) {
          rowStr += ' ';
          continue;
        }
        const lum = clamp(grid.lumaArr[i] + bShift, 0, 1);
        if (lum < minL || lum > maxL) {
          rowStr += ' ';
          continue;
        }
        const norm = (lum - minL) / Math.max(0.05, maxL - minL);
        const ch = isLayerPhrase
          ? norm < 0.06
            ? ' '
            : layerPhrase[i % layerPhrase.length]
          : chars[clamp(Math.floor(norm * (chars.length - 1)), 0, chars.length - 1)];
        const mot = applyStillMotionCell(ch, chars, r, c, grid.rows, grid.cols, i, cellH, state, animatedPhase);
        if (!mot.visible) {
          rowStr += ' ';
          continue;
        }
        const drawCh = mot.ch;
        rowStr += drawCh;
        if (drawCh === ' ') continue;
        const color = mot.isCursor
          ? '#ffffff'
          : useSrcCol
            ? `rgb(${grid.rArr[i]},${grid.gArr[i]},${grid.bArr[i]})`
            : layer.color;
        ctx.fillStyle = color;
        const x = c * cellW + (layer.offsetX || 0) * scaleFactor + mot.dx;
        const yy = y + mot.dy;
        ctx.fillText(drawCh, x, yy);
        if (group) {
          group.elements.push({
            type: 'text',
            x,
            y: yy + cellH * 0.85,
            ch: drawCh,
            color,
            size: cellH,
            font,
          });
        }
      }
      if (li === 0) textLines.push(rowStr);
    }

    ctx.restore();
    if (group) vectorOut!.push(group);
  });

  return { cols: grid.cols, rows: grid.rows, asciiText: textLines.join('\n') };
}

function renderChromatic(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  imgData: ImageData,
  state: StudioState,
  scratch: RenderContextScratch,
  vectorOut: VectorGroup[] | null,
  forceTransparent: boolean,
  scaleFactor = 1,
  animatedPhase = 0
): InternalPassResult {
  const p = state.chromatic;
  if (p.colorMode === 'multicolor_layered') {
    return renderLayered(ctx, w, h, imgData, state, scratch, vectorOut, forceTransparent, scaleFactor, true, animatedPhase);
  }

  const cellH = Math.max(4, Math.round(p.cellSize * scaleFactor));
  const cellW = Math.max(3, Math.round(cellH * 0.6));
  const grid = analyzePixelGrid(imgData.data, w, h, cellW, cellH, 0, p.contrast, 14);
  applyTemporalCoherence(grid.lumaArr, state, scratch);

  const chromCustomStr = p.customChars ?? state.classic.customChars;
  const isChromPhrase =
    p.library === 'custom' && (p.customMode ?? state.classic.customMode ?? 'phrase') === 'phrase';
  const chromPhrase = isChromPhrase ? prepareCustomPhraseChars(chromCustomStr) : [];
  const chars = isChromPhrase
    ? chromPhrase
    : resolveEngineCharSet(p.library, chromCustomStr, p.fontFamily, true, false);
  ctx.clearRect(0, 0, w, h);
  if (!p.transparentBg && !forceTransparent) {
    ctx.fillStyle = p.bgColor;
    ctx.fillRect(0, 0, w, h);
  }
  ctx.font = `${cellH}px ${p.fontFamily}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  if (p.colorMode === 'channel_rgb') {
    const sp = p.channelSpread * scaleFactor;
    const lines: string[] = [];
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    const passes = [
      { id: 'channel-red', ch: 0, dx: -sp, col: '#ff4264' },
      { id: 'channel-green', ch: 1, dx: 0, col: '#34f598' },
      { id: 'channel-blue', ch: 2, dx: sp, col: '#4a90ff' },
    ];
    for (const pass of passes) {
      const group: VectorGroup | null = vectorOut
        ? { id: pass.id, opacity: 1, blend: 'screen', elements: [] }
        : null;
      ctx.fillStyle = pass.col;
      for (let r = 0; r < grid.rows; r++) {
        let rowStr = '';
        for (let c = 0; c < grid.cols; c++) {
          const i = r * grid.cols + c;
          const val = (pass.ch === 0 ? grid.rArr[i] : pass.ch === 1 ? grid.gArr[i] : grid.bArr[i]) / 255;
          const ch = isChromPhrase
            ? val < 0.1
              ? ' '
              : chromPhrase[i % chromPhrase.length]
            : chars[clamp(Math.floor(val * (chars.length - 1)), 0, chars.length - 1)];
          rowStr += ch;
          if (ch !== ' ') {
            const x = c * cellW + pass.dx;
            const y = r * cellH;
            ctx.fillText(ch, x, y);
            if (group) {
              group.elements.push({
                type: 'text',
                x,
                y: y + cellH * 0.85,
                ch,
                color: pass.col,
                size: cellH,
                font: p.fontFamily,
              });
            }
          }
        }
        if (pass.ch === 1) lines.push(rowStr);
      }
      if (group) vectorOut!.push(group);
    }
    ctx.restore();
    return { cols: grid.cols, rows: grid.rows, asciiText: lines.join('\n') };
  }

  const duo1 = hexToRgb(p.duoDark);
  const duo2 = hexToRgb(p.duoLight);
  const palRgb = (
    p.colorMode === 'limited'
      ? p.customPalette.slice(0, clamp(p.paletteCount, 2, p.customPalette.length))
      : p.customPalette
  ).map(hexToRgb);

  const group: VectorGroup | null = vectorOut
    ? { id: `chromatic-${p.colorMode}`, opacity: 1, blend: 'normal', elements: [] }
    : null;
  const lines: string[] = [];

  for (let r = 0; r < grid.rows; r++) {
    let line = '';
    const y = r * cellH;
    for (let c = 0; c < grid.cols; c++) {
      const i = r * grid.cols + c;
      if (grid.aArr[i] < 16) {
        line += ' ';
        continue;
      }
      const lum = grid.lumaArr[i];
      const ch = isChromPhrase
        ? lum < 0.06
          ? ' '
          : chromPhrase[i % chromPhrase.length]
        : chars[clamp(Math.floor(lum * (chars.length - 1)), 0, chars.length - 1)];
      const mot = applyStillMotionCell(ch, chars, r, c, grid.rows, grid.cols, i, cellH, state, animatedPhase);
      if (!mot.visible) {
        line += ' ';
        continue;
      }
      const drawCh = mot.ch;
      line += drawCh;
      if (drawCh === ' ') continue;

      let rgb = adjustColorHSL(grid.rArr[i], grid.gArr[i], grid.bArr[i], p.saturation, p.hue, p.intensity);
      if (mot.isCursor) {
        rgb = [255, 255, 255];
      } else if (p.colorMode === 'mono') {
        const v = Math.round(lum * 255);
        rgb = [v, v, v];
      } else if (p.colorMode === 'duotone') {
        rgb = lerpColor(duo1, duo2, lum);
      } else if (p.colorMode === 'gradient') {
        rgb = sampleGradient(p.gradStops, lum);
      } else if (p.colorMode === 'limited' || p.colorMode === 'custom') {
        rgb = nearestPaletteColor(rgb[0], rgb[1], rgb[2], palRgb);
      }

      const col = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
      ctx.fillStyle = col;
      const x = c * cellW + mot.dx;
      const yy = y + mot.dy;
      ctx.fillText(drawCh, x, yy);
      if (group) {
        group.elements.push({
          type: 'text',
          x,
          y: yy + cellH * 0.85,
          ch: drawCh,
          color: col,
          size: cellH,
          font: p.fontFamily,
        });
      }
    }
    lines.push(line);
  }

  if (group) vectorOut!.push(group);
  return { cols: grid.cols, rows: grid.rows, asciiText: lines.join('\n') };
}

function renderLuminous(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  imgData: ImageData,
  state: StudioState,
  scratch: RenderContextScratch,
  vectorOut: VectorGroup[] | null,
  forceTransparent: boolean,
  scaleFactor = 1,
  animatedPhase = 0
): InternalPassResult {
  const p = state.luminous;
  const cellH = Math.max(5, Math.round(p.cellSize * scaleFactor));
  const cellW = Math.max(3, Math.round(cellH * 0.6));
  const grid = analyzePixelGrid(imgData.data, w, h, cellW, cellH, 4, p.contrast, 18);
  applyTemporalCoherence(grid.lumaArr, state, scratch);

  const lumCustomStr = p.customChars ?? state.classic.customChars;
  const isLumPhrase =
    p.library === 'custom' && (p.customMode ?? state.classic.customMode ?? 'phrase') === 'phrase';
  const lumPhrase = isLumPhrase ? prepareCustomPhraseChars(lumCustomStr) : [];
  const chars = isLumPhrase
    ? lumPhrase
    : resolveEngineCharSet(p.library, lumCustomStr, state.classic.fontFamily, true, false);
  ctx.clearRect(0, 0, w, h);
  if (!p.transparentBg && !forceTransparent) {
    const bgV = Math.round((1 - clamp(p.bgDarkness, 0.7, 1)) * 45);
    ctx.fillStyle = `rgb(${bgV},${bgV},${bgV + 3})`;
    ctx.fillRect(0, 0, w, h);
  }

  const workCtx = scratch.workCtx;
  workCtx.clearRect(0, 0, w, h);
  workCtx.font = `600 ${cellH}px ${state.classic.fontFamily}`;
  workCtx.textBaseline = 'top';
  workCtx.textAlign = 'left';

  const baseRgb = hexToRgb(p.lightColor);
  const lines: string[] = [];
  const group: VectorGroup | null = vectorOut
    ? {
        id: 'luminous-filament',
        opacity: 1,
        blend: 'normal',
        filter: 'url(#asciom-luminous-glow)',
        elements: [],
      }
    : null;

  for (let r = 0; r < grid.rows; r++) {
    let line = '';
    const y = r * cellH;
    for (let c = 0; c < grid.cols; c++) {
      const i = r * grid.cols + c;
      const lum = Math.pow(grid.lumaArr[i], p.falloff);
      const ch = isLumPhrase
        ? lum < 0.05
          ? ' '
          : lumPhrase[i % lumPhrase.length]
        : chars[clamp(Math.floor(lum * (chars.length - 1)), 0, chars.length - 1)];
      const mot = applyStillMotionCell(ch, chars, r, c, grid.rows, grid.cols, i, cellH, state, animatedPhase);
      if (!mot.visible) {
        line += ' ';
        continue;
      }
      const drawCh = mot.ch;
      line += drawCh;
      if (drawCh === ' ' || (!mot.isCursor && lum < 0.05)) continue;

      const rgb = mot.isCursor
        ? [255, 255, 255]
        : p.style === 'neon'
          ? adjustColorHSL(grid.rArr[i], grid.gArr[i], grid.bArr[i], 1.75, 0, 1.15)
          : baseRgb;
      const hot = Math.max(0, (lum - 0.65) / 0.35);
      const rr = clamp(Math.round((rgb[0] * (1 - hot * 0.6) + 255 * hot * 0.6) * p.charBrightness), 0, 255);
      const gg = clamp(Math.round((rgb[1] * (1 - hot * 0.6) + 255 * hot * 0.6) * p.charBrightness), 0, 255);
      const bb = clamp(Math.round((rgb[2] * (1 - hot * 0.6) + 255 * hot * 0.6) * p.charBrightness), 0, 255);
      const alpha = mot.isCursor ? 1 : clamp(lum * 1.15 * p.charOpacity, 0.08, 1);

      workCtx.fillStyle = `rgba(${rr},${gg},${bb},${alpha.toFixed(3)})`;
      const x = c * cellW + mot.dx;
      const yy = y + mot.dy;
      workCtx.fillText(drawCh, x, yy);
      if (group) {
        group.elements.push({
          type: 'text',
          x,
          y: yy + cellH * 0.85,
          ch: drawCh,
          color: `rgb(${rr},${gg},${bb})`,
          opacity: alpha,
          size: cellH,
          weight: '600',
          font: state.classic.fontFamily,
        });
      }
    }
    lines.push(line);
  }

  if (group) vectorOut!.push(group);

  ctx.save();
  ctx.globalCompositeOperation = p.transparentBg || forceTransparent ? 'source-over' : 'screen';
  if (p.glowMode === 'multilayer' || p.glowMode === 'soft') {
    ctx.filter = `blur(${Math.max(1, p.glowRadius * scaleFactor * (0.8 + p.glowSoftness))}px)`;
    ctx.globalAlpha = clamp(p.bloom * p.glowIntensity * 0.85, 0, 1);
    ctx.drawImage(scratch.workCanvas, 0, 0);
  }
  if (p.glowMode === 'multilayer' || p.glowMode === 'hard') {
    ctx.filter = `blur(${Math.max(1, p.glowRadius * scaleFactor * 0.32)}px)`;
    ctx.globalAlpha = clamp(p.glowIntensity * 0.72, 0, 1);
    ctx.drawImage(scratch.workCanvas, 0, 0);
  }
  ctx.filter = 'none';
  ctx.globalAlpha = 1;
  ctx.drawImage(scratch.workCanvas, 0, 0);
  ctx.restore();

  return { cols: grid.cols, rows: grid.rows, asciiText: lines.join('\n') };
}

function renderHalftone(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  imgData: ImageData,
  state: StudioState,
  scratch: RenderContextScratch,
  vectorOut: VectorGroup[] | null,
  forceTransparent: boolean,
  scaleFactor = 1
): InternalPassResult {
  const p = state.halftone;
  let sp = p.gridSpacing * scaleFactor;
  let ds = p.dotSize;
  if (p.style === 'large_dots') {
    sp = Math.max(12 * scaleFactor, sp * 1.5);
    ds *= 1.15;
  } else if (p.style === 'small_dots') {
    sp = Math.max(5 * scaleFactor, sp * 0.7);
    ds *= 0.85;
  } else if (p.style === 'dense_dots') {
    sp = Math.max(5 * scaleFactor, sp * 0.65);
  } else if (p.style === 'sparse_dots') {
    sp = Math.max(11 * scaleFactor, sp * 1.6);
  }

  sp = Math.max(4, Math.round(sp / clamp(p.resolution, 0.5, 2) / clamp(p.density, 0.4, 2)));
  const grid = analyzePixelGrid(imgData.data, w, h, sp, sp, 0, p.contrast, 8);
  applyTemporalCoherence(grid.lumaArr, state, scratch);

  ctx.clearRect(0, 0, w, h);
  if (!p.transparentBg && !forceTransparent) {
    ctx.fillStyle = p.bgColor;
    ctx.fillRect(0, 0, w, h);
  }

  const mainG: VectorGroup | null = vectorOut
    ? { id: `halftone-${p.style}`, opacity: 1, blend: 'normal', elements: [] }
    : null;
  const glyphG: VectorGroup | null =
    vectorOut && (p.style === 'glyph_dot' || p.style === 'pixel_char')
      ? { id: 'halftone-glyphs', opacity: 1, blend: 'normal', elements: [] }
      : null;
  const cmykG: VectorGroup[] | null =
    vectorOut && p.colorMode === 'cmyk'
      ? [
          { id: 'cmyk-cyan', opacity: 1, blend: 'screen', elements: [] },
          { id: 'cmyk-magenta', opacity: 1, blend: 'screen', elements: [] },
          { id: 'cmyk-yellow', opacity: 1, blend: 'screen', elements: [] },
        ]
      : null;

  const rad = (p.rotation * Math.PI) / 180;
  const chars = resolveEngineCharSet('minimal', '', state.classic.fontFamily, true, false);
  const gSz = Math.round(sp * 0.92);
  ctx.font = `600 ${gSz}px ${state.classic.fontFamily}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      const i = r * grid.cols + c;
      const lum = grid.lumaArr[i];
      if (lum < 0.03 || grid.aArr[i] < 16) continue;

      let cx = (c + 0.5) * sp;
      let cy = (r + 0.5) * sp;
      if (p.pattern === 'hex' && r % 2 === 1) cx += sp * 0.5;
      if (p.pattern === 'angled') {
        const dx = cx - w / 2;
        const dy = cy - h / 2;
        const rx = dx * Math.cos(rad) - dy * Math.sin(rad) + w / 2;
        const ry = dx * Math.sin(rad) + dy * Math.cos(rad) + h / 2;
        if (rx < -sp || rx > w + sp || ry < -sp || ry > h + sp) continue;
        cx = rx;
        cy = ry;
      }

      const radius = sp * 0.52 * Math.sqrt(lum) * ds;
      const srcCol = `rgb(${grid.rArr[i]},${grid.gArr[i]},${grid.bArr[i]})`;
      const col = p.colorMode === 'source' || p.style === 'colored' ? srcCol : p.fgColor;
      ctx.fillStyle = col;
      ctx.strokeStyle = col;

      if (p.style === 'line') {
        const lh = Math.max(1, sp * lum * ds * 0.85);
        const lw = sp * 1.1;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(rad);
        ctx.fillRect(-lw / 2, -lh / 2, lw, lh);
        ctx.restore();
        if (mainG) {
          mainG.elements.push({
            type: 'rect',
            x: cx - lw / 2,
            y: cy - lh / 2,
            w: lw,
            h: lh,
            color: col,
            rotate: p.rotation,
            rx: cx,
            ry: cy,
          });
        }
      } else if (p.style === 'block' || p.style === 'pixel') {
        const sz = p.style === 'pixel' ? sp * 0.96 : sp * Math.sqrt(lum) * ds;
        ctx.fillRect(cx - sz / 2, cy - sz / 2, sz, sz);
        if (mainG) {
          mainG.elements.push({
            type: 'rect',
            x: cx - sz / 2,
            y: cy - sz / 2,
            w: sz,
            h: sz,
            color: col,
          });
        }
      } else if (p.style === 'glyph_dot') {
        if (lum > 0.55) {
          const ch = chars[clamp(Math.floor(lum * (chars.length - 1)), 0, chars.length - 1)];
          ctx.fillText(ch, cx, cy);
          if (glyphG) {
            glyphG.elements.push({
              type: 'text',
              x: cx,
              y: cy + gSz * 0.32,
              ch,
              color: col,
              size: gSz,
              font: state.classic.fontFamily,
              anchor: 'middle',
            });
          }
        } else {
          const rr = Math.max(0.8, radius);
          ctx.beginPath();
          ctx.arc(cx, cy, rr, 0, Math.PI * 2);
          ctx.fill();
          if (mainG) mainG.elements.push({ type: 'circle', cx, cy, r: rr, color: col });
        }
      } else if (p.style === 'pixel_char') {
        const sz = sp * 0.96;
        ctx.fillStyle = `rgba(${grid.rArr[i]},${grid.gArr[i]},${grid.bArr[i]},0.45)`;
        ctx.fillRect(cx - sz / 2, cy - sz / 2, sz, sz);
        if (mainG) {
          mainG.elements.push({
            type: 'rect',
            x: cx - sz / 2,
            y: cy - sz / 2,
            w: sz,
            h: sz,
            color: srcCol,
            opacity: 0.45,
          });
        }
        ctx.fillStyle = '#ffffff';
        const ch = chars[clamp(Math.floor(lum * (chars.length - 1)), 0, chars.length - 1)];
        ctx.fillText(ch, cx, cy);
        if (glyphG) {
          glyphG.elements.push({
            type: 'text',
            x: cx,
            y: cy + gSz * 0.32,
            ch,
            color: '#ffffff',
            size: gSz,
            font: state.classic.fontFamily,
            anchor: 'middle',
          });
        }
      } else if (p.colorMode === 'cmyk') {
        ctx.save();
        ctx.globalCompositeOperation = 'screen';
        const offsets: [number, number, string, number, number][] = [
          [-1.2 * scaleFactor, -0.8 * scaleFactor, '#00e5ff', 1 - grid.rArr[i] / 255, 0],
          [1.2 * scaleFactor, -0.8 * scaleFactor, '#ff2a9d', 1 - grid.gArr[i] / 255, 1],
          [0, 1.2 * scaleFactor, '#ffe600', 1 - grid.bArr[i] / 255, 2],
        ];
        for (const [ox, oy, cc, amt, gi2] of offsets) {
          const rr = sp * 0.45 * (1 - amt * 0.7) * ds;
          if (rr > 0.7) {
            ctx.fillStyle = cc;
            ctx.beginPath();
            ctx.arc(cx + ox, cy + oy, rr, 0, Math.PI * 2);
            ctx.fill();
            if (cmykG) cmykG[gi2].elements.push({ type: 'circle', cx: cx + ox, cy: cy + oy, r: rr, color: cc });
          }
        }
        ctx.restore();
      } else {
        if (p.shape === 'square') {
          ctx.fillRect(cx - radius, cy - radius, radius * 2, radius * 2);
          if (mainG) {
            mainG.elements.push({
              type: 'rect',
              x: cx - radius,
              y: cy - radius,
              w: radius * 2,
              h: radius * 2,
              color: col,
            });
          }
        } else if (p.shape === 'diamond') {
          ctx.beginPath();
          ctx.moveTo(cx, cy - radius);
          ctx.lineTo(cx + radius, cy);
          ctx.lineTo(cx, cy + radius);
          ctx.lineTo(cx - radius, cy);
          ctx.closePath();
          ctx.fill();
          if (mainG) {
            mainG.elements.push({
              type: 'polygon',
              pts: `${cx.toFixed(1)},${(cy - radius).toFixed(1)} ${(cx + radius).toFixed(1)},${cy.toFixed(1)} ${cx.toFixed(1)},${(cy + radius).toFixed(1)} ${(cx - radius).toFixed(1)},${cy.toFixed(1)}`,
              color: col,
            });
          }
        } else if (p.shape === 'cross') {
          const t = Math.max(1.2, radius * 0.45);
          ctx.fillRect(cx - radius, cy - t / 2, radius * 2, t);
          ctx.fillRect(cx - t / 2, cy - radius, t, radius * 2);
          if (mainG) {
            mainG.elements.push({
              type: 'path',
              d: `M${(cx - radius).toFixed(1)},${(cy - t / 2).toFixed(1)}h${(radius * 2).toFixed(1)}v${t.toFixed(1)}h${(-radius * 2).toFixed(1)}ZM${(cx - t / 2).toFixed(1)},${(cy - radius).toFixed(1)}h${t.toFixed(1)}v${(radius * 2).toFixed(1)}h${(-t).toFixed(1)}Z`,
              color: col,
            });
          }
        } else if (p.shape === 'ring') {
          const sw = Math.max(1, radius * 0.35);
          const rr = Math.max(0.8, radius * 0.8);
          ctx.lineWidth = sw;
          ctx.beginPath();
          ctx.arc(cx, cy, rr, 0, Math.PI * 2);
          ctx.stroke();
          if (mainG) mainG.elements.push({ type: 'ring', cx, cy, r: rr, sw, color: col });
        } else {
          const rr = Math.max(0.7, radius);
          ctx.beginPath();
          ctx.arc(cx, cy, rr, 0, Math.PI * 2);
          ctx.fill();
          if (mainG) mainG.elements.push({ type: 'circle', cx, cy, r: rr, color: col });
        }
      }
    }
  }

  if (cmykG) cmykG.forEach((g) => vectorOut!.push(g));
  else if (mainG && mainG.elements.length > 0) vectorOut!.push(mainG);
  if (glyphG && glyphG.elements.length > 0) vectorOut!.push(glyphG);

  return { cols: grid.cols, rows: grid.rows, asciiText: '' };
}

function renderAdvanced(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  imgData: ImageData,
  srcCanvas: HTMLCanvasElement,
  state: StudioState,
  scratch: RenderContextScratch,
  vectorOut: VectorGroup[] | null,
  forceTransparent: boolean,
  scaleFactor = 1
): InternalPassResult {
  const p = state.advanced;
  const cellH = Math.max(5, Math.round(p.cellSize * scaleFactor));
  const cellW = Math.max(3, Math.round(cellH * 0.6));
  let activeData = imgData;

  if (p.technique === 'mirror' || p.technique === 'displacement') {
    const workCtx = scratch.workCtx;
    workCtx.clearRect(0, 0, w, h);
    if (p.technique === 'mirror') {
      workCtx.drawImage(srcCanvas, 0, 0, w, h);
      if (p.mirrorMode === 'horizontal' || p.mirrorMode === 'quad') {
        workCtx.save();
        workCtx.translate(w, 0);
        workCtx.scale(-1, 1);
        workCtx.drawImage(srcCanvas, 0, 0, srcCanvas.width / 2, srcCanvas.height, 0, 0, w / 2, h);
        workCtx.restore();
      }
      if (p.mirrorMode === 'vertical' || p.mirrorMode === 'quad') {
        scratch.auxCtx.clearRect(0, 0, w, h);
        scratch.auxCtx.drawImage(scratch.workCanvas, 0, 0);
        workCtx.save();
        workCtx.translate(0, h);
        workCtx.scale(1, -1);
        workCtx.drawImage(scratch.auxCanvas, 0, 0, w, h / 2, 0, 0, w, h / 2);
        workCtx.restore();
      }
    } else {
      const sD = imgData.data;
      const dImg = workCtx.createImageData(w, h);
      const dd = dImg.data;
      const amp = p.displaceAmp * scaleFactor;
      const freq = p.displaceFreq / scaleFactor;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const idx = (y * w + x) * 4;
          const lum = (sD[idx] + sD[idx + 1] + sD[idx + 2]) / 765;
          const sx = clamp(Math.round(x + Math.sin(y * freq + lum * 4) * amp), 0, w - 1);
          const sy = clamp(Math.round(y + Math.cos(x * freq) * amp * 0.5), 0, h - 1);
          const si = (sy * w + sx) * 4;
          dd[idx] = sD[si];
          dd[idx + 1] = sD[si + 1];
          dd[idx + 2] = sD[si + 2];
          dd[idx + 3] = sD[si + 3];
        }
      }
      workCtx.putImageData(dImg, 0, 0);
    }
    activeData = workCtx.getImageData(0, 0, w, h);
  }

  const grid = analyzePixelGrid(activeData.data, w, h, cellW, cellH, 0, 18, 12);
  applyTemporalCoherence(grid.lumaArr, state, scratch);

  ctx.clearRect(0, 0, w, h);
  if (!p.transparentBg && !forceTransparent) {
    ctx.fillStyle = p.bgColor;
    ctx.fillRect(0, 0, w, h);
  }

  const font = state.classic.fontFamily;
  ctx.font = `${cellH}px ${font}`;
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';

  if (p.technique === 'morph') {
    ctx.save();
    ctx.globalAlpha = 1 - p.morphAmount;
    ctx.drawImage(srcCanvas, 0, 0, w, h);
    ctx.restore();
  }

  const group: VectorGroup | null = vectorOut
    ? {
        id: `advanced-${p.technique}`,
        opacity: p.technique === 'morph' ? p.morphAmount : 1,
        blend: 'normal',
        elements: [],
      }
    : null;
  const stdChars = resolveEngineCharSet('standard', '', font, true, false);
  const lines: string[] = [];

  for (let r = 0; r < grid.rows; r++) {
    let line = '';
    const y = r * cellH;
    for (let c = 0; c < grid.cols; c++) {
      const i = r * grid.cols + c;
      const lum = grid.lumaArr[i];
      const edge = grid.edgeArr[i];
      const ang = grid.angleArr[i];
      let ch = ' ';
      let size = cellH;

      if (p.technique === 'edge') {
        if (edge * 100 >= p.edgeThreshold) ch = edge > 0.65 ? '#' : edge > 0.4 ? '+' : ':';
      } else if (p.technique === 'directional') {
        if (edge * 100 >= p.edgeThreshold * 0.7) {
          const deg = ((ang * 180) / Math.PI + 180) % 180;
          ch = deg < 22.5 || deg >= 157.5 ? '|' : deg < 67.5 ? '/' : deg < 112.5 ? '-' : '\\';
        } else if (lum > 0.74) {
          ch = '·';
        }
      } else if (p.technique === 'depth') {
        const dp = clamp(
          lum * 0.7 + (1 - Math.hypot((c / grid.cols - 0.5) * 2, (r / grid.rows - 0.5) * 2) * 0.55) * 0.3,
          0,
          1
        );
        size = Math.max(5, Math.round(cellH * (1.3 - Math.abs(dp - p.depthFocus) * 0.75)));
        ch = stdChars[clamp(Math.floor(dp * (stdChars.length - 1)), 0, stdChars.length - 1)];
      } else if (p.technique === 'silhouette') {
        ch = lum * 100 >= p.edgeThreshold ? (lum > 0.6 ? '█' : '▓') : ' ';
      } else if (p.technique === 'stencil') {
        const lv = Math.max(2, p.stencilLevels);
        const sc = [' ', '·', '+', '#', '█'];
        ch = sc[clamp(Math.round((Math.floor(lum * lv) / (lv - 1)) * (sc.length - 1)), 0, sc.length - 1)];
      } else {
        ch = stdChars[clamp(Math.floor(lum * (stdChars.length - 1)), 0, stdChars.length - 1)];
      }

      line += ch;
      if (ch === ' ') continue;

      const col = p.useSourceColor
        ? `rgb(${grid.rArr[i]},${grid.gArr[i]},${grid.bArr[i]})`
        : p.fgColor;
      ctx.fillStyle = col;
      if (p.technique === 'depth') ctx.font = `${size}px ${font}`;
      if (p.technique === 'morph') ctx.globalAlpha = p.morphAmount;

      const x = c * cellW;
      ctx.fillText(ch, x, y);
      if (group) {
        group.elements.push({
          type: 'text',
          x,
          y: y + size * 0.85,
          ch,
          color: col,
          size,
          font,
        });
      }
    }
    lines.push(line);
  }

  ctx.globalAlpha = 1;
  if (group) vectorOut!.push(group);
  return { cols: grid.cols, rows: grid.rows, asciiText: lines.join('\n') };
}

function applyCRTPostProcess(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  state: StudioState,
  scratch: RenderContextScratch,
  animatedPhase: number
) {
  const p = state.crt;
  const sCtx = scratch.auxCtx;
  sCtx.clearRect(0, 0, w, h);
  sCtx.drawImage(ctx.canvas, 0, 0, w, h);

  if (p.persistence > 0.02 && state.activeEngine === 'video') {
    sCtx.save();
    sCtx.globalCompositeOperation = 'screen';
    sCtx.globalAlpha = p.persistence * 0.32;
    sCtx.drawImage(scratch.prevCrtCanvas, 0, 0, w, h);
    sCtx.restore();
  }
  scratch.prevCrtCtx.clearRect(0, 0, w, h);
  scratch.prevCrtCtx.drawImage(scratch.auxCanvas, 0, 0);

  const srcData = sCtx.getImageData(0, 0, w, h).data;
  const outImg = ctx.createImageData(w, h);
  const od = outImg.data;

  const phMap: Record<string, [number, number, number]> = {
    green: [60, 255, 130],
    blue: [75, 195, 255],
    red: [255, 78, 78],
    amber: [255, 178, 48],
    white: [242, 248, 255],
    custom: hexToRgb(p.customColor),
  };
  const tint = phMap[p.phosphor] || phMap.amber;
  const tintMode = state.activeEngine === 'crt';
  const kCurv = p.curvature * 0.44;
  const ab = p.aberration;
  const flick = 1 - (Math.sin(animatedPhase * 0.8) * 0.5 + 0.5) * p.flicker * 0.14;
  const nAmt = p.noise * 40;
  const dAmt = p.distortion * 5;
  const pitch = Math.max(2, Math.round(p.scanlinePitch));

  for (let y = 0; y < h; y++) {
    const ny = (y / h) * 2 - 1;
    const sc = y % pitch === 0 ? 1 - p.scanlines * 0.52 : 1;
    const hSh = dAmt > 0.05 ? Math.sin(y * 0.06 + animatedPhase) * dAmt : 0;
    for (let x = 0; x < w; x++) {
      const nx = (x / w) * 2 - 1;
      const r2 = nx * nx + ny * ny;
      const fac = 1 + kCurv * r2;
      const sx = (nx * fac + 1) * 0.5 * w + hSh;
      const sy = (ny * fac + 1) * 0.5 * h;
      const oi = (y * w + x) * 4;

      if (sx < 0 || sx >= w - 1 || sy < 0 || sy >= h - 1) {
        od[oi] = 4;
        od[oi + 1] = 5;
        od[oi + 2] = 7;
        od[oi + 3] = 255;
        continue;
      }

      const iy = sy | 0;
      const ixR = clamp((sx + ab) | 0, 0, w - 1);
      const ixG = clamp(sx | 0, 0, w - 1);
      const ixB = clamp((sx - ab) | 0, 0, w - 1);

      let r = srcData[(iy * w + ixR) * 4];
      let g = srcData[(iy * w + ixG) * 4 + 1];
      let b = srcData[(iy * w + ixB) * 4 + 2];

      if (tintMode) {
        const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
        r = tint[0] * lum * 1.15;
        g = tint[1] * lum * 1.15;
        b = tint[2] * lum * 1.15;
      }

      const vig = 1 - p.vignette * Math.min(1, r2 * 0.58);
      const n = nAmt > 0.5 ? (seededRand(oi * 0.013 + animatedPhase) - 0.5) * nAmt : 0;
      const m = sc * vig * flick;
      od[oi] = clamp(r * m + n, 0, 255);
      od[oi + 1] = clamp(g * m + n, 0, 255);
      od[oi + 2] = clamp(b * m + n, 0, 255);
      od[oi + 3] = 255;
    }
  }
  ctx.putImageData(outImg, 0, 0);

  if (p.glow > 0.05 || p.bloom > 0.05) {
    scratch.workCtx.clearRect(0, 0, w, h);
    scratch.workCtx.drawImage(ctx.canvas, 0, 0, w, h);
    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.filter = `blur(${Math.round(3 + p.glow * 9)}px)`;
    ctx.globalAlpha = clamp(p.bloom * 0.65 + p.glow * 0.25, 0, 0.9);
    ctx.drawImage(scratch.workCanvas, 0, 0);
    ctx.restore();
  }
}

function dispatchBaseEngine(
  engId: BaseRenderEngineId | 'crt',
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  imgData: ImageData,
  srcCanvas: HTMLCanvasElement,
  state: StudioState,
  scratch: RenderContextScratch,
  vectorOut: VectorGroup[] | null,
  forceTransparent: boolean,
  scaleFactor: number,
  animatedPhase: number
): InternalPassResult {
  switch (engId) {
    case 'classic':
      return renderClassic(ctx, w, h, imgData, state, scratch, vectorOut, forceTransparent, scaleFactor, animatedPhase);
    case 'layered':
      return renderLayered(ctx, w, h, imgData, state, scratch, vectorOut, forceTransparent, scaleFactor, false, animatedPhase);
    case 'chromatic':
      return renderChromatic(ctx, w, h, imgData, state, scratch, vectorOut, forceTransparent, scaleFactor, animatedPhase);
    case 'luminous':
      return renderLuminous(ctx, w, h, imgData, state, scratch, vectorOut, forceTransparent, scaleFactor, animatedPhase);
    case 'halftone':
      return renderHalftone(ctx, w, h, imgData, state, scratch, vectorOut, forceTransparent, scaleFactor);
    case 'advanced':
      return renderAdvanced(ctx, w, h, imgData, srcCanvas, state, scratch, vectorOut, forceTransparent, scaleFactor);
    case 'crt': {
      const r = dispatchBaseEngine(
        state.crt.baseEngine,
        ctx,
        w,
        h,
        imgData,
        srcCanvas,
        state,
        scratch,
        vectorOut,
        false,
        scaleFactor,
        animatedPhase
      );
      applyCRTPostProcess(ctx, w, h, state, scratch, animatedPhase);
      return r;
    }
  }
}

function filterVectorGroupsByMask(
  groups: VectorGroup[],
  maskCanvas: HTMLCanvasElement,
  targetW: number,
  targetH: number
) {
  const mCanvas = document.createElement('canvas');
  mCanvas.width = targetW;
  mCanvas.height = targetH;
  const mCtx = mCanvas.getContext('2d', { willReadFrequently: true })!;
  mCtx.drawImage(maskCanvas, 0, 0, targetW, targetH);
  const mData = mCtx.getImageData(0, 0, targetW, targetH).data;

  for (const grp of groups) {
    grp.elements = grp.elements.filter((el) => {
      let x = 0;
      let y = 0;
      if (el.type === 'text') {
        x = el.x;
        y = el.y - el.size * 0.4;
      } else if (el.type === 'circle' || el.type === 'ring') {
        x = el.cx;
        y = el.cy;
      } else if (el.type === 'rect') {
        x = el.x + el.w / 2;
        y = el.y + el.h / 2;
      } else {
        return true;
      }
      const px = clamp(Math.round(x), 0, targetW - 1);
      const py = clamp(Math.round(y), 0, targetH - 1);
      return mData[(py * targetW + px) * 4] > 96;
    });
  }
}

function renderCompose(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  imgData: ImageData,
  srcCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  hasCustomMask: boolean,
  state: StudioState,
  scratch: RenderContextScratch,
  vectorOut: VectorGroup[] | null,
  forceTransparent: boolean,
  scaleFactor: number,
  animatedPhase: number
): InternalPassResult {
  const p = state.compose;
  const innerC = document.createElement('canvas');
  innerC.width = w;
  innerC.height = h;
  const innerCtx = innerC.getContext('2d', { willReadFrequently: true })!;

  const res = dispatchBaseEngine(
    p.innerEngine,
    innerCtx,
    w,
    h,
    imgData,
    srcCanvas,
    state,
    scratch,
    vectorOut,
    forceTransparent,
    scaleFactor,
    animatedPhase
  );

  // Filter vector primitives against mask so SVG export stays 100% vector (zero raster mask image)
  if (vectorOut && hasCustomMask) {
    filterVectorGroupsByMask(vectorOut, maskCanvas, w, h);
  }

  ctx.clearRect(0, 0, w, h);
  if (p.outerMode === 'original' && !forceTransparent) {
    ctx.drawImage(srcCanvas, 0, 0, w, h);
  } else if (p.outerMode === 'dimmed' && !forceTransparent) {
    ctx.drawImage(srcCanvas, 0, 0, w, h);
    ctx.fillStyle = 'rgba(6,8,12,0.6)';
    ctx.fillRect(0, 0, w, h);
  } else if (p.outerMode !== 'transparent' && !forceTransparent) {
    dispatchBaseEngine(
      p.outerMode as BaseRenderEngineId,
      ctx,
      w,
      h,
      imgData,
      srcCanvas,
      state,
      scratch,
      null,
      false,
      scaleFactor,
      animatedPhase
    );
  }

  // Apply mask alpha to inner rendered layer
  const maskScaled = document.createElement('canvas');
  maskScaled.width = w;
  maskScaled.height = h;
  const msCtx = maskScaled.getContext('2d', { willReadFrequently: true })!;
  msCtx.drawImage(maskCanvas, 0, 0, w, h);
  const mData = msCtx.getImageData(0, 0, w, h).data;
  const tImg = innerCtx.getImageData(0, 0, w, h);
  const td = tImg.data;
  for (let i = 0; i < td.length; i += 4) {
    td[i + 3] = Math.round((td[i + 3] * mData[i]) / 255);
  }
  innerCtx.putImageData(tImg, 0, 0);

  if (p.mode === 'image_ascii_hybrid') {
    if (!forceTransparent) ctx.drawImage(srcCanvas, 0, 0, w, h);
    ctx.save();
    ctx.globalAlpha = p.hybridOpacity;
    ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(innerC, 0, 0);
    ctx.restore();
  } else if (p.mode === 'pixel_ascii_hybrid') {
    const pxS = Math.max(6, Math.round(p.fragmentScale * scaleFactor));
    const sw = Math.max(8, Math.floor(w / pxS));
    const sh = Math.max(8, Math.floor(h / pxS));
    scratch.workCtx.clearRect(0, 0, w, h);
    scratch.workCtx.imageSmoothingEnabled = false;
    scratch.workCtx.drawImage(srcCanvas, 0, 0, sw, sh);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(scratch.workCanvas, 0, 0, sw, sh, 0, 0, w, h);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(innerC, 0, 0);
  } else if (p.mode === 'fragmentation') {
    const bs = Math.max(12, Math.round(p.fragmentScale * 2 * scaleFactor));
    for (let y = 0; y < h; y += bs) {
      for (let x = 0; x < w; x += bs) {
        if (seededRand(x * 13 + y * 31) > 0.42) {
          ctx.drawImage(innerC, x, y, bs, bs, x, y, bs, bs);
        }
      }
    }
  } else if (p.mode === 'masking' || p.mode === 'stencil_comp') {
    if (!forceTransparent) {
      ctx.fillStyle = '#07090d';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.drawImage(innerC, 0, 0);
  } else if (p.mode === 'partial_reconstruct') {
    const g = innerCtx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0.12)');
    innerCtx.globalCompositeOperation = 'destination-in';
    innerCtx.fillStyle = g;
    innerCtx.fillRect(0, 0, w, h);
    ctx.drawImage(innerC, 0, 0);
  } else if (p.mode === 'layered_comp') {
    ctx.save();
    ctx.globalAlpha = 0.88;
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(innerC, 0, 0);
    ctx.restore();
  } else {
    ctx.drawImage(innerC, 0, 0);
  }

  return res;
}

export function renderStudioFrame(params: {
  srcCanvas: HTMLCanvasElement;
  outCanvas: HTMLCanvasElement;
  maskCanvas: HTMLCanvasElement;
  hasCustomMask: boolean;
  state: StudioState;
  scratch: RenderContextScratch;
  collectVector?: boolean;
  forceTransparent?: boolean;
  scaleFactor?: number;
  animatedPhase?: number;
}): RenderFrameResult {
  const {
    srcCanvas,
    outCanvas,
    maskCanvas,
    hasCustomMask,
    state,
    scratch,
    collectVector = false,
    forceTransparent = false,
    scaleFactor = 1,
    animatedPhase = 0,
  } = params;

  const t0 = performance.now();
  const w = outCanvas.width;
  const h = outCanvas.height;
  const outCtx = outCanvas.getContext('2d', { willReadFrequently: true })!;
  syncScratchSize(scratch, w, h);

  // Sample source at target output resolution (supports video resolutionScale & crisp 2x/3x export!)
  let sampleW = w;
  let sampleH = h;
  if (state.activeEngine === 'video' && scaleFactor === 1) {
    const vScale = clamp(state.video.resolutionScale, 0.35, 1);
    sampleW = Math.max(64, Math.round(w * vScale));
    sampleH = Math.max(64, Math.round(h * vScale));
  }

  scratch.workCtx.clearRect(0, 0, w, h);
  if (sampleW !== w || sampleH !== h) {
    scratch.auxCtx.clearRect(0, 0, sampleW, sampleH);
    scratch.auxCtx.drawImage(srcCanvas, 0, 0, sampleW, sampleH);
    scratch.workCtx.drawImage(scratch.auxCanvas, 0, 0, sampleW, sampleH, 0, 0, w, h);
  } else {
    scratch.workCtx.drawImage(srcCanvas, 0, 0, w, h);
  }
  const imgData = scratch.workCtx.getImageData(0, 0, w, h);

  const vectorGroups: VectorGroup[] | null = collectVector ? [] : null;
  const eng = state.activeEngine;
  let passRes: InternalPassResult;

  if (eng === 'video') {
    passRes = dispatchBaseEngine(
      state.video.targetEngine,
      outCtx,
      w,
      h,
      imgData,
      srcCanvas,
      state,
      scratch,
      vectorGroups,
      forceTransparent,
      scaleFactor,
      animatedPhase
    );
    if (state.crtChainEnabled && state.video.targetEngine !== 'crt') {
      applyCRTPostProcess(outCtx, w, h, state, scratch, animatedPhase);
    }
  } else if (eng === 'compose') {
    passRes = renderCompose(
      outCtx,
      w,
      h,
      imgData,
      srcCanvas,
      maskCanvas,
      hasCustomMask,
      state,
      scratch,
      vectorGroups,
      forceTransparent,
      scaleFactor,
      animatedPhase
    );
  } else {
    passRes = dispatchBaseEngine(
      eng,
      outCtx,
      w,
      h,
      imgData,
      srcCanvas,
      state,
      scratch,
      vectorGroups,
      forceTransparent,
      scaleFactor,
      animatedPhase
    );
    if (state.crtChainEnabled && ['classic', 'layered', 'chromatic', 'luminous'].includes(eng)) {
      applyCRTPostProcess(outCtx, w, h, state, scratch, animatedPhase);
    }
  }

  return {
    cols: passRes.cols,
    rows: passRes.rows,
    asciiText: passRes.asciiText,
    vectorGroups: vectorGroups || [],
    renderMs: Math.max(1, Math.round(performance.now() - t0)),
  };
}

export function extractDominantPalette(srcCanvas: HTMLCanvasElement, k = 6): string[] {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const ctx = srcCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx || w === 0 || h === 0) return ['#0d1117', '#2563eb', '#38bdf8', '#f5a524', '#f472b6', '#ffffff'];
  const data = ctx.getImageData(0, 0, w, h).data;
  const samples: [number, number, number][] = [];
  const stride = Math.max(4, Math.floor((w * h) / 1400));
  for (let i = 0; i < w * h; i += stride) {
    samples.push([data[i * 4], data[i * 4 + 1], data[i * 4 + 2]]);
  }
  const centers: [number, number, number][] = Array.from({ length: k }, (_, c) => {
    const s = samples[Math.floor((c / k) * samples.length)] || [128, 128, 128];
    return [s[0], s[1], s[2]];
  });

  for (let it = 0; it < 6; it++) {
    const sums = centers.map(() => [0, 0, 0, 0]);
    for (const s of samples) {
      let best = 0;
      let bd = Infinity;
      for (let c = 0; c < k; c++) {
        const d =
          (s[0] - centers[c][0]) ** 2 +
          (s[1] - centers[c][1]) ** 2 +
          (s[2] - centers[c][2]) ** 2;
        if (d < bd) {
          bd = d;
          best = c;
        }
      }
      sums[best][0] += s[0];
      sums[best][1] += s[1];
      sums[best][2] += s[2];
      sums[best][3] += 1;
    }
    for (let c = 0; c < k; c++) {
      if (sums[c][3] > 0) {
        centers[c] = [
          sums[c][0] / sums[c][3],
          sums[c][1] / sums[c][3],
          sums[c][2] / sums[c][3],
        ];
      }
    }
  }

  centers.sort((a, b) => a[0] * 0.3 + a[1] * 0.59 + a[2] * 0.11 - (b[0] * 0.3 + b[1] * 0.59 + b[2] * 0.11));
  return centers.map((c) => rgbToHex(c[0], c[1], c[2]));
}

export function detectSubjectToMask(
  srcCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  sensitivity: number,
  centerBias: number,
  feather: number
): number {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const sw = Math.min(200, w);
  const sh = Math.max(24, Math.round((sw / w) * h));

  const tmp = document.createElement('canvas');
  tmp.width = sw;
  tmp.height = sh;
  const tctx = tmp.getContext('2d', { willReadFrequently: true })!;
  tctx.drawImage(srcCanvas, 0, 0, sw, sh);
  const px = tctx.getImageData(0, 0, sw, sh).data;

  const border: [number, number, number][] = [];
  for (let x = 0; x < sw; x += 2) {
    border.push([px[x * 4], px[x * 4 + 1], px[x * 4 + 2]]);
    const bi = ((sh - 1) * sw + x) * 4;
    border.push([px[bi], px[bi + 1], px[bi + 2]]);
  }
  for (let y = 0; y < sh; y += 2) {
    const li = y * sw * 4;
    const ri = (y * sw + sw - 1) * 4;
    border.push([px[li], px[li + 1], px[li + 2]], [px[ri], px[ri + 1], px[ri + 2]]);
  }

  const protos: [number, number, number][] = [0, 0.33, 0.66, 0.99].map((f) => {
    const b = border[Math.floor(f * (border.length - 1))] || [0, 0, 0];
    return [b[0], b[1], b[2]];
  });

  for (let it = 0; it < 5; it++) {
    const acc = protos.map(() => [0, 0, 0, 0]);
    for (const s of border) {
      let best = 0;
      let bd = Infinity;
      for (let k = 0; k < 4; k++) {
        const d = (s[0] - protos[k][0]) ** 2 + (s[1] - protos[k][1]) ** 2 + (s[2] - protos[k][2]) ** 2;
        if (d < bd) {
          bd = d;
          best = k;
        }
      }
      acc[best][0] += s[0];
      acc[best][1] += s[1];
      acc[best][2] += s[2];
      acc[best][3] += 1;
    }
    for (let k = 0; k < 4; k++) {
      if (acc[k][3] > 0) {
        protos[k] = [acc[k][0] / acc[k][3], acc[k][1] / acc[k][3], acc[k][2] / acc[k][3]];
      }
    }
  }

  const thresh = sensitivity * 1.45;
  const isBg = new Uint8Array(sw * sh);
  const vis = new Uint8Array(sw * sh);
  const q = new Int32Array(sw * sh);
  let qH = 0;
  let qT = 0;

  const bgDist = (i4: number) => {
    let m = Infinity;
    for (const p of protos) {
      const d = Math.sqrt(
        (px[i4] - p[0]) ** 2 * 0.3 +
          (px[i4 + 1] - p[1]) ** 2 * 0.59 +
          (px[i4 + 2] - p[2]) ** 2 * 0.11
      );
      if (d < m) m = d;
    }
    return m;
  };

  for (let x = 0; x < sw; x++) {
    for (const y of [0, sh - 1]) {
      const pos = y * sw + x;
      if (!vis[pos] && bgDist(pos * 4) < thresh * 1.25) {
        vis[pos] = 1;
        isBg[pos] = 1;
        q[qT++] = pos;
      }
    }
  }
  for (let y = 0; y < sh; y++) {
    for (const x of [0, sw - 1]) {
      const pos = y * sw + x;
      if (!vis[pos] && bgDist(pos * 4) < thresh * 1.25) {
        vis[pos] = 1;
        isBg[pos] = 1;
        q[qT++] = pos;
      }
    }
  }

  while (qH < qT) {
    const cur = q[qH++];
    const cx = cur % sw;
    const cy = (cur / sw) | 0;
    const c4 = cur * 4;
    const neighbors: [number, number][] = [
      [cx - 1, cy],
      [cx + 1, cy],
      [cx, cy - 1],
      [cx, cy + 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx < 0 || nx >= sw || ny < 0 || ny >= sh) continue;
      const np = ny * sw + nx;
      if (vis[np]) continue;
      const n4 = np * 4;
      const loc = Math.hypot(px[c4] - px[n4], px[c4 + 1] - px[n4 + 1], px[c4 + 2] - px[n4 + 2]) * 0.58;
      const rad = Math.min(1, Math.hypot((nx / sw - 0.5) * 2, (ny / sh - 0.5) * 2));
      if (bgDist(n4) < thresh * (1 - centerBias * 0.45 * (1 - rad)) && loc < thresh * 0.85) {
        vis[np] = 1;
        isBg[np] = 1;
        q[qT++] = np;
      }
    }
  }

  const outImg = tctx.createImageData(sw, sh);
  let fg = 0;
  for (let i = 0; i < sw * sh; i++) {
    const v = isBg[i] ? 0 : 255;
    if (v) fg++;
    outImg.data[i * 4] = v;
    outImg.data[i * 4 + 1] = v;
    outImg.data[i * 4 + 2] = v;
    outImg.data[i * 4 + 3] = 255;
  }
  tctx.putImageData(outImg, 0, 0);

  const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true })!;
  maskCtx.save();
  maskCtx.fillStyle = '#000000';
  maskCtx.fillRect(0, 0, w, h);
  if (feather > 0) maskCtx.filter = `blur(${feather}px)`;
  maskCtx.drawImage(tmp, 0, 0, w, h);
  maskCtx.restore();

  return Math.round((fg / (sw * sh)) * 100);
}

export function modifyMaskCanvas(
  maskCanvas: HTMLCanvasElement,
  op: 'invert' | 'expand' | 'contract' | 'feather' | 'clear',
  featherAmount: number
) {
  const w = maskCanvas.width;
  const h = maskCanvas.height;
  const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true })!;
  if (op === 'clear') {
    maskCtx.fillStyle = '#ffffff';
    maskCtx.fillRect(0, 0, w, h);
    return;
  }
  if (op === 'invert') {
    const img = maskCtx.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = 255 - d[i];
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    maskCtx.putImageData(img, 0, 0);
    return;
  }
  if (op === 'expand' || op === 'contract') {
    const sw = Math.min(320, w);
    const sh = Math.max(24, Math.round((sw / w) * h));
    const t = document.createElement('canvas');
    t.width = sw;
    t.height = sh;
    const tc = t.getContext('2d', { willReadFrequently: true })!;
    tc.drawImage(maskCanvas, 0, 0, sw, sh);
    const s = tc.getImageData(0, 0, sw, sh).data;
    const dst = tc.createImageData(sw, sh);
    const dil = op === 'expand';
    for (let y = 0; y < sh; y++) {
      for (let x = 0; x < sw; x++) {
        let best = dil ? 0 : 255;
        for (let dy = -3; dy <= 3; dy++) {
          for (let dx = -3; dx <= 3; dx++) {
            const v = s[(clamp(y + dy, 0, sh - 1) * sw + clamp(x + dx, 0, sw - 1)) * 4];
            if (dil ? v > best : v < best) best = v;
          }
        }
        const o = (y * sw + x) * 4;
        dst.data[o] = best;
        dst.data[o + 1] = best;
        dst.data[o + 2] = best;
        dst.data[o + 3] = 255;
      }
    }
    tc.putImageData(dst, 0, 0);
    maskCtx.drawImage(t, 0, 0, w, h);
    return;
  }
  if (op === 'feather' && featherAmount > 0) {
    const tmp = document.createElement('canvas');
    tmp.width = w;
    tmp.height = h;
    const tctx = tmp.getContext('2d')!;
    tctx.filter = `blur(${featherAmount}px)`;
    tctx.drawImage(maskCanvas, 0, 0);
    maskCtx.clearRect(0, 0, w, h);
    maskCtx.drawImage(tmp, 0, 0);
  }
}

export function magicWandFillMask(
  srcCanvas: HTMLCanvasElement,
  maskCanvas: HTMLCanvasElement,
  sx: number,
  sy: number,
  tolerance: number
) {
  const w = srcCanvas.width;
  const h = srcCanvas.height;
  const x0 = clamp(Math.floor(sx), 0, w - 1);
  const y0 = clamp(Math.floor(sy), 0, h - 1);
  const px = srcCanvas.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, w, h).data;
  const maskCtx = maskCanvas.getContext('2d', { willReadFrequently: true })!;
  const mImg = maskCtx.getImageData(0, 0, w, h);
  const md = mImg.data;
  const i0 = (y0 * w + x0) * 4;
  const tr = px[i0];
  const tg = px[i0 + 1];
  const tb = px[i0 + 2];
  const tol = tolerance * 1.8;
  const vis = new Uint8Array(w * h);
  const stack: number[] = [y0 * w + x0];
  vis[y0 * w + x0] = 1;

  while (stack.length > 0) {
    const cur = stack.pop()!;
    const cx = cur % w;
    const cy = (cur / w) | 0;
    const c4 = cur * 4;
    md[c4] = 255;
    md[c4 + 1] = 255;
    md[c4 + 2] = 255;
    md[c4 + 3] = 255;

    const neighbors: [number, number][] = [
      [cx - 1, cy],
      [cx + 1, cy],
      [cx, cy - 1],
      [cx, cy + 1],
    ];
    for (const [nx, ny] of neighbors) {
      if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
      const np = ny * w + nx;
      if (vis[np]) continue;
      const n4 = np * 4;
      if (Math.hypot(px[n4] - tr, px[n4 + 1] - tg, px[n4 + 2] - tb) <= tol) {
        vis[np] = 1;
        stack.push(np);
      }
    }
  }
  maskCtx.putImageData(mImg, 0, 0);
}
