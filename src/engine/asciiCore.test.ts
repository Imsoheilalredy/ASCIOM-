import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adjustColorHSL,
  analyzePixelGrid,
  computeFitCanvasDimensions,
  createHistory,
  hexToRgb,
  nearestPaletteColor,
  pushHistoryState,
  redoHistory,
  rgbToHex,
  sampleGradient,
  undoHistory,
  validateMediaFile,
} from './colorUtils';
import { createDefaultStudioState, ENGINE_CATALOG } from './defaults';
import { serializeVectorSVG } from './svgSerializer';
import type { VectorGroup } from './types';

test('engine catalog preserves exactly the 9 non-Matrix engines', () => {
  assert.equal(ENGINE_CATALOG.length, 9);
  const ids = ENGINE_CATALOG.map((e) => e.id);
  assert.deepEqual(ids, [
    'classic',
    'layered',
    'chromatic',
    'luminous',
    'compose',
    'video',
    'crt',
    'halftone',
    'advanced',
  ]);
  assert.equal(ids.includes('matrix' as never), false);
});

test('color math converts hex/rgb, interpolates gradients, and finds nearest palette color', () => {
  assert.deepEqual(hexToRgb('#5ea2ff'), [94, 162, 255]);
  assert.deepEqual(hexToRgb('#fff'), [255, 255, 255]);
  assert.equal(rgbToHex(94, 162, 255), '#5ea2ff');

  const mid = sampleGradient(['#000000', '#ffffff'], 0.5);
  assert.deepEqual(mid, [128, 128, 128]);

  const nearest = nearestPaletteColor(250, 10, 10, [
    [0, 0, 255],
    [255, 0, 0],
    [0, 255, 0],
  ]);
  assert.deepEqual(nearest, [255, 0, 0]);

  const saturated = adjustColorHSL(120, 120, 120, 1.5, 0, 1);
  assert.deepEqual(saturated, [120, 120, 120]);
});

test('computeFitCanvasDimensions preserves aspect ratio within max dimension', () => {
  assert.deepEqual(computeFitCanvasDimensions(2000, 1000, 1000), { width: 1000, height: 500 });
  assert.deepEqual(computeFitCanvasDimensions(640, 480, 1000), { width: 640, height: 480 });
  assert.deepEqual(computeFitCanvasDimensions(1000, 2000, 800), { width: 400, height: 800 });
});

test('validateMediaFile validates image/video types, rejects invalid files, and warns on large files', () => {
  assert.equal(validateMediaFile({ name: 'photo.png', type: 'image/png', size: 1024 }, 'image').valid, true);
  assert.equal(validateMediaFile({ name: 'vector.svg', type: 'image/svg+xml', size: 2048 }, 'image').valid, true);
  assert.equal(validateMediaFile({ name: 'clip.webm', type: 'video/webm', size: 5000 }, 'video').valid, true);

  const badImg = validateMediaFile({ name: 'doc.pdf', type: 'application/pdf', size: 1000 }, 'image');
  assert.equal(badImg.valid, false);
  assert.ok(badImg.error && badImg.error.includes('Unsupported image format'));

  const hugeImg = validateMediaFile({ name: 'huge.png', type: 'image/png', size: 60 * 1024 * 1024 }, 'image');
  assert.equal(hugeImg.valid, false);

  const largeWarn = validateMediaFile({ name: 'big.jpg', type: 'image/jpeg', size: 15 * 1024 * 1024 }, 'image');
  assert.equal(largeWarn.valid, true);
  assert.ok(largeWarn.warning && largeWarn.warning.includes('Large image'));
});

test('analyzePixelGrid calculates accurate luminance and Sobel edge magnitude', () => {
  const w = 16;
  const h = 16;
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const idx = (y * w + x) * 4;
      const val = x >= w / 2 ? 255 : 0;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }
  const grid = analyzePixelGrid(data, w, h, 4, 4, 0, 0, 0);
  assert.equal(grid.cols, 4);
  assert.equal(grid.rows, 4);
  // Left columns are dark, right columns are bright
  assert.equal(grid.lumaArr[0], 0);
  assert.equal(grid.lumaArr[3], 1);
  // Boundary cells have strong edge response
  assert.ok(grid.edgeArr[1 * grid.cols + 1] > 0.5);
});

test('history stack tracks undo and redo accurately without duplicate snapshots', () => {
  const s0 = createDefaultStudioState();
  let h = createHistory(s0);
  assert.equal(h.index, 0);

  // Duplicate push is ignored
  h = pushHistoryState(h, s0);
  assert.equal(h.entries.length, 1);

  const s1 = { ...s0, classic: { ...s0.classic, cellSize: 12 } };
  h = pushHistoryState(h, s1);
  assert.equal(h.index, 1);
  assert.equal(h.entries.length, 2);

  const u = undoHistory(h);
  assert.ok(u.state);
  assert.equal(u.state!.classic.cellSize, 8);
  assert.equal(u.history.index, 0);

  const r = redoHistory(u.history);
  assert.ok(r.state);
  assert.equal(r.state!.classic.cellSize, 12);
  assert.equal(r.history.index, 1);
});

test('serializeVectorSVG emits genuine vector text and shapes with zero embedded raster images', () => {
  const state = createDefaultStudioState();
  state.activeEngine = 'luminous';
  const groups: VectorGroup[] = [
    {
      id: 'luminous-filament',
      opacity: 0.9,
      blend: 'screen',
      filter: 'url(#asciom-luminous-glow)',
      elements: [
        { type: 'text', x: 10, y: 20, ch: '@', color: '#5ea2ff', size: 10, font: 'JetBrains Mono', opacity: 0.85 },
        { type: 'circle', cx: 30, cy: 40, r: 4.5, color: '#ffffff' },
        { type: 'rect', x: 50, y: 60, w: 8, h: 8, color: '#ff0055' },
      ],
    },
  ];

  const svg = serializeVectorSVG({
    width: 640,
    height: 480,
    exportScale: 2,
    transparent: false,
    includeFilters: true,
    preserveGroups: true,
    state,
    vectorGroups: groups,
  });

  assert.ok(svg.includes('viewBox="0 0 640 480" width="1280" height="960"'));
  assert.ok(svg.includes('<text x="10.0" y="20.0"'));
  assert.ok(svg.includes('<circle cx="30.0" cy="40.0" r="4.50"'));
  assert.ok(svg.includes('<rect x="50.0" y="60.0" width="8.0" height="8.0"'));
  assert.ok(svg.includes('id="asciom-luminous-glow"'));
  assert.equal(svg.includes('<image'), false, 'SVG must not embed raster <image> tags');

  const transparentSvg = serializeVectorSVG({
    width: 320,
    height: 240,
    transparent: true,
    includeFilters: false,
    preserveGroups: true,
    state,
    vectorGroups: groups,
  });
  assert.equal(transparentSvg.includes('id="background"'), false);
});
