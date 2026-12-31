import { FONT_OPTIONS } from './charLibraries';
import type { EngineId, StudioState } from './types';

export interface EngineMeta {
  id: EngineId;
  name: string;
  shortName: string;
  category: 'ASCII Core' | 'Composition & Motion' | 'Stylized & Reconstruction';
  description: string;
}

export const ENGINE_CATALOG: EngineMeta[] = [
  {
    id: 'classic',
    name: 'Classic ASCII',
    shortName: 'Classic',
    category: 'ASCII Core',
    description: 'Calibrated luminance-to-glyph typography with edge enhancement.',
  },
  {
    id: 'layered',
    name: 'Layered ASCII',
    shortName: 'Layered',
    category: 'ASCII Core',
    description: 'Multi-pass depth planes with independent blend modes and luminance bands.',
  },
  {
    id: 'chromatic',
    name: 'Chromatic ASCII',
    shortName: 'Chromatic',
    category: 'ASCII Core',
    description: 'Full RGB, duotone, gradient, extracted palette, and split-channel color mapping.',
  },
  {
    id: 'luminous',
    name: 'Luminous ASCII',
    shortName: 'Luminous',
    category: 'ASCII Core',
    description: 'Emissive phosphor filaments with multi-layer bloom and specular highlights.',
  },
  {
    id: 'compose',
    name: 'ASCII Composition',
    shortName: 'Composition',
    category: 'Composition & Motion',
    description: 'Selective region masking, subject isolation, and hybrid photo-ASCII blending.',
  },
  {
    id: 'video',
    name: 'ASCII Video',
    shortName: 'Video',
    category: 'Composition & Motion',
    description: 'Real-time temporal-coherent video frame transformation with playback controls.',
  },
  {
    id: 'crt',
    name: 'CRT ASCII',
    shortName: 'CRT',
    category: 'Stylized & Reconstruction',
    description: 'Cathode-ray phosphor monitor optics with scanlines, curvature, and aberration.',
  },
  {
    id: 'halftone',
    name: 'Dot & Halftone',
    shortName: 'Halftone',
    category: 'Stylized & Reconstruction',
    description: 'Geometric dot, line, CMYK screen, and pixel-glyph vector reconstruction.',
  },
  {
    id: 'advanced',
    name: 'Advanced Techniques',
    shortName: 'Advanced',
    category: 'Stylized & Reconstruction',
    description: 'Directional contours, edge extraction, depth focus, displacement, and stencil.',
  },
];

export const ENGINE_CATEGORIES: EngineMeta['category'][] = [
  'ASCII Core',
  'Composition & Motion',
  'Stylized & Reconstruction',
];

export function createDefaultStudioState(): StudioState {
  return {
    activeEngine: 'classic',
    viewMode: 'result',
    splitRatio: 0.5,
    checkerBg: false,
    crtChainEnabled: false,
    classic: {
      library: 'standard',
      customChars: 'ASCIOM ',
      customMode: 'phrase',
      calibrateDensity: true,
      reverseOrder: false,
      cellSize: 8,
      resolution: 1.0,
      brightness: -2,
      contrast: 22,
      threshold: 0,
      invert: false,
      bgColor: '#07090d',
      fgColor: '#edf1f8',
      transparentBg: false,
      fontFamily: FONT_OPTIONS[0].id,
      charSpacing: 0,
      lineSpacing: 1.0,
      edgeBoost: 18,
      randomSeed: 42,
    },
    layered: {
      layers: [
        {
          id: 1,
          name: 'Base Structure',
          visible: true,
          library: 'minimal',
          opacity: 0.55,
          brightness: -10,
          density: 1.0,
          offsetX: 0,
          offsetY: 0,
          color: '#52657c',
          blend: 'source-over',
          minLuma: 0.05,
          maxLuma: 0.65,
        },
        {
          id: 2,
          name: 'Midtone Detail',
          visible: true,
          library: 'standard',
          opacity: 0.85,
          brightness: 5,
          density: 1.0,
          offsetX: 1,
          offsetY: 0,
          color: '#b8c8dc',
          blend: 'screen',
          minLuma: 0.24,
          maxLuma: 0.9,
        },
        {
          id: 3,
          name: 'Highlight Specular',
          visible: true,
          library: 'special',
          opacity: 0.95,
          brightness: 18,
          density: 1.0,
          offsetX: -1,
          offsetY: 0,
          color: '#ffffff',
          blend: 'lighter',
          minLuma: 0.6,
          maxLuma: 1.0,
        },
      ],
      cellSize: 9,
      bgColor: '#07090d',
      transparentBg: false,
      useSourceColor: false,
      contrast: 18,
    },
    chromatic: {
      colorMode: 'rgb',
      library: 'standard',
      customChars: 'ASCIOM ',
      customMode: 'phrase',
      cellSize: 8,
      intensity: 1.05,
      saturation: 1.25,
      hue: 0,
      contrast: 18,
      bgColor: '#07090d',
      transparentBg: false,
      duoDark: '#0f172a',
      duoLight: '#5ea2ff',
      gradStops: ['#0d1b2a', '#1b4965', '#5fa8d3', '#f4d35e', '#ffffff'],
      paletteCount: 6,
      customPalette: ['#0d1117', '#2563eb', '#38bdf8', '#f5a524', '#f472b6', '#ffffff'],
      channelSpread: 3,
      fontFamily: FONT_OPTIONS[0].id,
    },
    luminous: {
      style: 'blue_phosphor',
      glowMode: 'multilayer',
      library: 'dense',
      customChars: 'ASCIOM ',
      customMode: 'phrase',
      cellSize: 8,
      lightColor: '#5ea2ff',
      glowIntensity: 1.35,
      glowRadius: 12,
      bloom: 0.65,
      charBrightness: 1.22,
      bgDarkness: 0.98,
      falloff: 1.35,
      glowSoftness: 0.7,
      charOpacity: 0.96,
      contrast: 22,
      transparentBg: false,
    },
    compose: {
      tool: 'brush',
      mode: 'selective_ascii',
      innerEngine: 'classic',
      outerMode: 'original',
      brushSize: 40,
      wandTolerance: 34,
      feather: 6,
      hybridOpacity: 0.65,
      fragmentScale: 16,
      showMaskOverlay: true,
      subjectSensitivity: 36,
      subjectCenterBias: 0.45,
    },
    video: {
      targetEngine: 'classic',
      fps: 24,
      resolutionScale: 0.85,
      temporalCoherence: 0.62,
      motionAware: true,
      motionThreshold: 14,
      preserveAudio: true,
      isDemoVideo: false,
    },
    crt: {
      phosphor: 'amber',
      customColor: '#5ea2ff',
      baseEngine: 'classic',
      scanlines: 0.55,
      scanlinePitch: 3,
      glow: 0.6,
      bloom: 0.42,
      curvature: 0.14,
      aberration: 1.6,
      flicker: 0.08,
      vignette: 0.48,
      noise: 0.1,
      persistence: 0.2,
      distortion: 0.08,
    },
    halftone: {
      style: 'circular',
      dotSize: 1.0,
      density: 1.0,
      gridSpacing: 9,
      shape: 'circle',
      colorMode: 'source',
      fgColor: '#f0f4f8',
      bgColor: '#07090d',
      transparentBg: false,
      contrast: 20,
      pattern: 'grid',
      rotation: 22,
      resolution: 1.0,
    },
    advanced: {
      technique: 'directional',
      cellSize: 8,
      edgeThreshold: 26,
      depthFocus: 0.5,
      morphAmount: 0.65,
      displaceAmp: 14,
      displaceFreq: 0.04,
      mirrorMode: 'horizontal',
      stencilLevels: 4,
      fgColor: '#edf1f8',
      bgColor: '#07090d',
      useSourceColor: true,
      transparentBg: false,
    },
    stillMotion: {
      mode: 'none',
      speed: 1,
      intensity: 0.65,
      previewPlaying: true,
    },
    exportCfg: {
      format: 'png',
      filename: 'asciom_studio_export',
      scale: 2,
      quality: 92,
      transparent: false,
      svgFilters: true,
      svgGroups: true,
      fps: 30,
      duration: 5,
      keepAudio: true,
      videoRangeMode: 'full',
      videoResolution: 'source',
      videoQuality: 'high',
      audioMode: 'asmr',
      asmrIntensity: 0.65,
    },
  };
}

export interface BuiltinPreset {
  id: string;
  name: string;
  engine: EngineId;
  apply: (state: StudioState) => StudioState;
}

export const BUILTIN_PRESETS: BuiltinPreset[] = [
  {
    id: 'classic_editorial',
    name: 'Classic Editorial',
    engine: 'classic',
    apply: (s) => ({
      ...s,
      activeEngine: 'classic',
      crtChainEnabled: false,
      classic: {
        ...s.classic,
        library: 'standard',
        cellSize: 7,
        contrast: 24,
        brightness: -2,
        edgeBoost: 24,
        fgColor: '#edf1f8',
        bgColor: '#07090d',
        invert: false,
      },
    }),
  },
  {
    id: 'dense_typo',
    name: 'Dense Typography',
    engine: 'classic',
    apply: (s) => ({
      ...s,
      activeEngine: 'classic',
      crtChainEnabled: false,
      classic: {
        ...s.classic,
        library: 'dense',
        cellSize: 6,
        contrast: 28,
        brightness: -2,
        edgeBoost: 28,
        fgColor: '#f8fafc',
        bgColor: '#050608',
        charSpacing: -0.5,
        lineSpacing: 0.92,
      },
    }),
  },
  {
    id: 'glacier_phosphor',
    name: 'Glacier Phosphor',
    engine: 'luminous',
    apply: (s) => ({
      ...s,
      activeEngine: 'luminous',
      crtChainEnabled: false,
      luminous: {
        ...s.luminous,
        style: 'blue_phosphor',
        glowMode: 'multilayer',
        lightColor: '#5ea2ff',
        glowIntensity: 1.4,
        glowRadius: 14,
        bloom: 0.68,
        cellSize: 8,
        contrast: 24,
      },
    }),
  },
  {
    id: 'emerald_terminal',
    name: 'Emerald Phosphor',
    engine: 'luminous',
    apply: (s) => ({
      ...s,
      activeEngine: 'luminous',
      crtChainEnabled: false,
      luminous: {
        ...s.luminous,
        style: 'green_phosphor',
        glowMode: 'multilayer',
        lightColor: '#34ff8c',
        glowIntensity: 1.45,
        glowRadius: 14,
        bloom: 0.72,
        cellSize: 8,
        contrast: 26,
      },
    }),
  },
  {
    id: 'amber_crt',
    name: 'Amber Monitor CRT',
    engine: 'crt',
    apply: (s) => ({
      ...s,
      activeEngine: 'crt',
      crtChainEnabled: false,
      crt: {
        ...s.crt,
        phosphor: 'amber',
        baseEngine: 'classic',
        scanlines: 0.6,
        glow: 0.7,
        bloom: 0.45,
        curvature: 0.16,
        aberration: 1.5,
        vignette: 0.52,
        noise: 0.12,
      },
    }),
  },
  {
    id: 'chromatic_studio',
    name: 'Chromatic RGB',
    engine: 'chromatic',
    apply: (s) => ({
      ...s,
      activeEngine: 'chromatic',
      crtChainEnabled: false,
      chromatic: {
        ...s.chromatic,
        colorMode: 'rgb',
        library: 'standard',
        cellSize: 7,
        saturation: 1.35,
        contrast: 20,
        intensity: 1.05,
        bgColor: '#07090d',
      },
    }),
  },
  {
    id: 'rgb_channel_split',
    name: 'RGB Split Offset',
    engine: 'chromatic',
    apply: (s) => ({
      ...s,
      activeEngine: 'chromatic',
      crtChainEnabled: false,
      chromatic: {
        ...s.chromatic,
        colorMode: 'channel_rgb',
        library: 'dense',
        cellSize: 8,
        channelSpread: 4,
        bgColor: '#050609',
      },
    }),
  },
  {
    id: 'layered_depth',
    name: 'Layered Depth',
    engine: 'layered',
    apply: (s) => ({
      ...s,
      activeEngine: 'layered',
      crtChainEnabled: false,
      layered: {
        ...s.layered,
        cellSize: 8,
        useSourceColor: true,
        contrast: 20,
      },
    }),
  },
  {
    id: 'halftone_print',
    name: 'Halftone Screen',
    engine: 'halftone',
    apply: (s) => ({
      ...s,
      activeEngine: 'halftone',
      crtChainEnabled: false,
      halftone: {
        ...s.halftone,
        style: 'colored',
        colorMode: 'source',
        gridSpacing: 9,
        dotSize: 1.1,
        pattern: 'angled',
        rotation: 24,
        contrast: 24,
        bgColor: '#090b10',
      },
    }),
  },
  {
    id: 'directional_contours',
    name: 'Directional Sketch',
    engine: 'advanced',
    apply: (s) => ({
      ...s,
      activeEngine: 'advanced',
      crtChainEnabled: false,
      advanced: {
        ...s.advanced,
        technique: 'directional',
        cellSize: 7,
        edgeThreshold: 22,
        useSourceColor: true,
        bgColor: '#07090d',
      },
    }),
  },
];

export function generateProceduralSampleDataUrl(kind: 'arch' | 'prism'): string {
  const w = 800;
  const h = 600;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  if (kind === 'arch') {
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#0c1018');
    sky.addColorStop(1, '#283345');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);

    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.arc(590, 145, 72, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#d6dde6';
    ctx.fillRect(110, 160, 210, 440);
    ctx.fillStyle = '#181e27';
    ctx.fillRect(320, 160, 95, 440);

    for (let y = 195; y < 560; y += 44) {
      ctx.fillStyle = '#141922';
      ctx.fillRect(138, y, 64, 22);
      ctx.fillRect(224, y, 64, 22);
    }

    ctx.fillStyle = '#e8eef5';
    ctx.beginPath();
    ctx.moveTo(0, 430);
    ctx.lineTo(800, 310);
    ctx.lineTo(800, 385);
    ctx.lineTo(0, 515);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#0f131a';
    ctx.beginPath();
    ctx.moveTo(0, 515);
    ctx.lineTo(800, 385);
    ctx.lineTo(800, 600);
    ctx.lineTo(0, 600);
    ctx.closePath();
    ctx.fill();
  } else {
    ctx.fillStyle = '#06080d';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'screen';
    const orbs: [number, number, number, string][] = [
      [250, 280, 215, '#ff3385'],
      [430, 220, 205, '#38bdf8'],
      [540, 370, 210, '#6366f1'],
      [360, 410, 180, '#f59e0b'],
    ];
    for (const [x, y, r, col] of orbs) {
      const g = ctx.createRadialGradient(x, y, 10, x, y, r);
      g.addColorStop(0, '#ffffff');
      g.addColorStop(0.38, col);
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(400, 105);
    ctx.lineTo(615, 470);
    ctx.lineTo(185, 470);
    ctx.closePath();
    ctx.stroke();
  }

  return c.toDataURL('image/png');
}

export function drawDemoMotionFrame(ctx: CanvasRenderingContext2D, w: number, h: number, t: number): void {
  const cx = w * 0.5;
  const cy = h * 0.5;
  ctx.fillStyle = '#080a0f';
  ctx.fillRect(0, 0, w, h);

  const colors = ['#5ea2ff', '#38bdf8', '#f5a524', '#f43f5e'];
  colors.forEach((col, i) => {
    const ang = t * 1.15 + i * (Math.PI / 2);
    const rx = cx + Math.cos(ang) * w * 0.24;
    const ry = cy + Math.sin(ang * 1.3) * h * 0.22;
    const r = Math.min(w, h) * (0.14 + 0.04 * Math.sin(t * 2 + i));
    const g = ctx.createRadialGradient(rx - r * 0.25, ry - r * 0.25, r * 0.08, rx, ry, r);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.55, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(rx, ry, r, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(t * 0.72);
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = Math.max(4, w * 0.012);
  const sz = Math.min(w, h) * 0.28;
  ctx.strokeRect(-sz / 2, -sz / 2, sz, sz);
  ctx.restore();
}
