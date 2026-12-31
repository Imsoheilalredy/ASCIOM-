import type { EngineId, StudioState } from '../engine/types';
import type { EngineFamilyId } from './engineFamilies';

export type ExploreCollectionId =
  | 'all'
  | 'monochrome'
  | 'chromatic'
  | 'luminous'
  | 'layered'
  | 'halftone'
  | 'composition'
  | 'crt';

export interface ExploreCollectionDef {
  id: ExploreCollectionId;
  label: string;
}

export const EXPLORE_COLLECTIONS: ExploreCollectionDef[] = [
  { id: 'all', label: 'All Effects' },
  { id: 'monochrome', label: 'Monochrome' },
  { id: 'chromatic', label: 'Chromatic' },
  { id: 'luminous', label: 'Neon & Luminous' },
  { id: 'layered', label: 'Layered Typography' },
  { id: 'halftone', label: 'Halftone' },
  { id: 'composition', label: 'Experimental Composition' },
  { id: 'crt', label: 'CRT & Retro Display' },
];

export interface ExplorePresetDef {
  id: string;
  name: string;
  description: string;
  engine: EngineId;
  engineLabel: string;
  family: EngineFamilyId;
  collection: Exclude<ExploreCollectionId, 'all'>;
  sampleSubject: 'portrait' | 'arch' | 'prism';
  highlights: string[];
  apply: (state: StudioState) => StudioState;
}

export const EXPLORE_PRESETS: ExplorePresetDef[] = [
  {
    id: 'editorial_mono',
    name: 'Editorial Monograph',
    description: 'High-clarity calibrated ASCII typography tuned for crisp tonal transitions and architectural contrast.',
    engine: 'classic',
    engineLabel: 'Classic ASCII',
    family: 'character',
    collection: 'monochrome',
    sampleSubject: 'portrait',
    highlights: ['Standard 70-glyph ramp', '7px fine cell grid', 'Subtle Sobel edge boost'],
    apply: (s) => ({
      ...s,
      activeEngine: 'classic',
      crtChainEnabled: false,
      classic: {
        ...s.classic,
        library: 'standard',
        cellSize: 7,
        contrast: 26,
        brightness: -2,
        edgeBoost: 24,
        fgColor: '#edf1f8',
        bgColor: '#07090d',
        invert: false,
        transparentBg: false,
      },
    }),
  },
  {
    id: 'dense_print_plate',
    name: 'Dense Lead Type',
    description: 'Tightly kerned micro-glyph matrix inspired by Swiss letterpress proofs and darkroom contact sheets.',
    engine: 'classic',
    engineLabel: 'Classic ASCII',
    family: 'character',
    collection: 'monochrome',
    sampleSubject: 'arch',
    highlights: ['Dense typographic ramp', '6px micro grid', 'Tightened line rhythm'],
    apply: (s) => ({
      ...s,
      activeEngine: 'classic',
      crtChainEnabled: false,
      classic: {
        ...s.classic,
        library: 'dense',
        cellSize: 6,
        contrast: 30,
        brightness: 0,
        edgeBoost: 30,
        fgColor: '#f8fafc',
        bgColor: '#050608',
        charSpacing: -0.5,
        lineSpacing: 0.92,
        invert: false,
        transparentBg: false,
      },
    }),
  },
  {
    id: 'paper_inversion',
    name: 'Archival Ink on Paper',
    description: 'Inverted high-contrast charcoal glyphs on warm gallery paper for print-ready editorial studies.',
    engine: 'classic',
    engineLabel: 'Classic ASCII',
    family: 'character',
    collection: 'monochrome',
    sampleSubject: 'arch',
    highlights: ['Inverted luminance', 'Charcoal ink #14171D', 'Warm gallery stock #F2EFE9'],
    apply: (s) => ({
      ...s,
      activeEngine: 'classic',
      crtChainEnabled: false,
      classic: {
        ...s.classic,
        library: 'standard',
        cellSize: 7,
        contrast: 22,
        brightness: 4,
        edgeBoost: 20,
        fgColor: '#14171d',
        bgColor: '#f2efe9',
        invert: true,
        transparentBg: false,
      },
    }),
  },
  {
    id: 'tritone_depth_planes',
    name: 'Three-Plane Depth Stack',
    description: 'Separates shadows, midtones, and specular highlights across three offset typographic depth planes.',
    engine: 'layered',
    engineLabel: 'Layered ASCII',
    family: 'character',
    collection: 'layered',
    sampleSubject: 'portrait',
    highlights: ['3 luminance-banded planes', 'Screen + Additive compositing', 'Subtle horizontal parallax'],
    apply: (s) => ({
      ...s,
      activeEngine: 'layered',
      crtChainEnabled: false,
      layered: {
        ...s.layered,
        cellSize: 8,
        useSourceColor: false,
        contrast: 22,
        bgColor: '#07090d',
        transparentBg: false,
      },
    }),
  },
  {
    id: 'chromatic_depth_weave',
    name: 'Chromatic Depth Weave',
    description: 'Multi-layer glyph stack sampling live source color to weave rich painterly depth and texture.',
    engine: 'layered',
    engineLabel: 'Layered ASCII',
    family: 'character',
    collection: 'layered',
    sampleSubject: 'prism',
    highlights: ['Source-colored layers', 'Multi-band glyph density', '8px balanced weave'],
    apply: (s) => ({
      ...s,
      activeEngine: 'layered',
      crtChainEnabled: false,
      layered: {
        ...s.layered,
        cellSize: 8,
        useSourceColor: true,
        contrast: 20,
        bgColor: '#06080c',
        transparentBg: false,
      },
    }),
  },
  {
    id: 'full_spectrum_rgb',
    name: 'Chromatic Studio RGB',
    description: 'Preserves full-spectrum photographic hue and saturation inside a crisp monospace character grid.',
    engine: 'chromatic',
    engineLabel: 'Chromatic ASCII',
    family: 'color',
    collection: 'chromatic',
    sampleSubject: 'prism',
    highlights: ['Full source RGB mapping', '1.35× color vibrancy', '7px detailed typography'],
    apply: (s) => ({
      ...s,
      activeEngine: 'chromatic',
      crtChainEnabled: false,
      chromatic: {
        ...s.chromatic,
        colorMode: 'rgb',
        library: 'standard',
        cellSize: 7,
        saturation: 1.38,
        hue: 0,
        intensity: 1.08,
        contrast: 20,
        bgColor: '#06080c',
        transparentBg: false,
      },
    }),
  },
  {
    id: 'cobalt_duotone',
    name: 'Cobalt Editorial Duotone',
    description: 'Maps full tonal range onto a curated midnight-to-glacier blue duotone print gradient.',
    engine: 'chromatic',
    engineLabel: 'Chromatic ASCII',
    family: 'color',
    collection: 'chromatic',
    sampleSubject: 'portrait',
    highlights: ['Midnight to Glacier ramp', 'Dense glyph calibration', 'High tonal separation'],
    apply: (s) => ({
      ...s,
      activeEngine: 'chromatic',
      crtChainEnabled: false,
      chromatic: {
        ...s.chromatic,
        colorMode: 'duotone',
        library: 'dense',
        cellSize: 7,
        duoDark: '#0b162c',
        duoLight: '#8cc4ff',
        contrast: 24,
        intensity: 1.05,
        bgColor: '#05080f',
        transparentBg: false,
      },
    }),
  },
  {
    id: 'rgb_prism_split',
    name: 'Anaglyph RGB Offset',
    description: 'Splits red, green, and blue luminance channels into horizontally shifted screen-blended character passes.',
    engine: 'chromatic',
    engineLabel: 'Chromatic ASCII',
    family: 'color',
    collection: 'chromatic',
    sampleSubject: 'arch',
    highlights: ['3-channel RGB separation', '4px optical spread', 'Additive screen blend'],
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
        contrast: 22,
        bgColor: '#050609',
        transparentBg: false,
      },
    }),
  },
  {
    id: 'glacier_phosphor',
    name: 'Glacier Phosphor Filament',
    description: 'Cold silver-blue emissive typography with multi-layer optical bloom and hot white specular cores.',
    engine: 'luminous',
    engineLabel: 'Luminous ASCII',
    family: 'light',
    collection: 'luminous',
    sampleSubject: 'portrait',
    highlights: ['Multi-layer optical bloom', 'Glacier #6EA8FE phosphor', 'Hot highlight core'],
    apply: (s) => ({
      ...s,
      activeEngine: 'luminous',
      crtChainEnabled: false,
      luminous: {
        ...s.luminous,
        style: 'blue_phosphor',
        glowMode: 'multilayer',
        library: 'dense',
        lightColor: '#6ea8fe',
        glowIntensity: 1.4,
        glowRadius: 14,
        bloom: 0.68,
        charBrightness: 1.24,
        cellSize: 8,
        contrast: 24,
        transparentBg: false,
      },
    }),
  },
  {
    id: 'neon_source_bloom',
    name: 'Neon Chromatic Glow',
    description: 'Samples original vivid source colors and drives them through an intense multi-stage luminous halo.',
    engine: 'luminous',
    engineLabel: 'Luminous ASCII',
    family: 'light',
    collection: 'luminous',
    sampleSubject: 'prism',
    highlights: ['Source-driven neon emission', '16px wide diffusion halo', 'High-saturation bloom'],
    apply: (s) => ({
      ...s,
      activeEngine: 'luminous',
      crtChainEnabled: false,
      luminous: {
        ...s.luminous,
        style: 'neon',
        glowMode: 'multilayer',
        library: 'standard',
        glowIntensity: 1.5,
        glowRadius: 16,
        bloom: 0.78,
        charBrightness: 1.28,
        cellSize: 8,
        contrast: 22,
        transparentBg: false,
      },
    }),
  },
  {
    id: 'amber_p3_crt',
    name: 'Amber P3 Studio Monitor',
    description: 'Warm amber cathode-ray phosphor display with precision scanlines, barrel curvature, and glass vignette.',
    engine: 'crt',
    engineLabel: 'CRT ASCII',
    family: 'light',
    collection: 'crt',
    sampleSubject: 'portrait',
    highlights: ['Amber P3 phosphor', 'Scanlines + barrel optics', 'RGB beam aberration'],
    apply: (s) => ({
      ...s,
      activeEngine: 'crt',
      crtChainEnabled: false,
      crt: {
        ...s.crt,
        phosphor: 'amber',
        baseEngine: 'classic',
        scanlines: 0.6,
        scanlinePitch: 3,
        glow: 0.68,
        bloom: 0.46,
        curvature: 0.16,
        aberration: 1.5,
        vignette: 0.52,
        noise: 0.1,
      },
    }),
  },
  {
    id: 'emerald_terminal_crt',
    name: 'P1 Oscilloscope Terminal',
    description: 'Classic green laboratory cathode-ray terminal with tight scanline pitch and luminous phosphor glow.',
    engine: 'crt',
    engineLabel: 'CRT ASCII',
    family: 'light',
    collection: 'crt',
    sampleSubject: 'arch',
    highlights: ['Green P1 phosphor', 'High-contrast scanline grid', 'Subtle analog grain'],
    apply: (s) => ({
      ...s,
      activeEngine: 'crt',
      crtChainEnabled: false,
      crt: {
        ...s.crt,
        phosphor: 'green',
        baseEngine: 'classic',
        scanlines: 0.64,
        scanlinePitch: 3,
        glow: 0.75,
        bloom: 0.5,
        curvature: 0.18,
        aberration: 1.8,
        vignette: 0.5,
        noise: 0.12,
      },
    }),
  },
  {
    id: 'angled_print_halftone',
    name: 'Angled Print Screen',
    description: 'Offset 24° geometric halftone dot lattice preserving original color for crisp vector print exports.',
    engine: 'halftone',
    engineLabel: 'Dot & Halftone',
    family: 'composition',
    collection: 'halftone',
    sampleSubject: 'prism',
    highlights: ['24° angled print grid', 'Full vector circles', 'Source color sampling'],
    apply: (s) => ({
      ...s,
      activeEngine: 'halftone',
      crtChainEnabled: false,
      halftone: {
        ...s.halftone,
        style: 'colored',
        colorMode: 'source',
        shape: 'circle',
        gridSpacing: 9,
        dotSize: 1.12,
        pattern: 'angled',
        rotation: 24,
        contrast: 24,
        bgColor: '#090b10',
        transparentBg: false,
      },
    }),
  },
  {
    id: 'cmyk_risograph_plates',
    name: 'CMYK Plate Halftone',
    description: 'Simulates separated Cyan, Magenta, and Yellow screen-printed dot plates with optical misregistration.',
    engine: 'halftone',
    engineLabel: 'Dot & Halftone',
    family: 'composition',
    collection: 'halftone',
    sampleSubject: 'portrait',
    highlights: ['3-plate CMYK separation', 'Screen-blended dots', '10px print frequency'],
    apply: (s) => ({
      ...s,
      activeEngine: 'halftone',
      crtChainEnabled: false,
      halftone: {
        ...s.halftone,
        style: 'circular',
        colorMode: 'cmyk',
        shape: 'circle',
        gridSpacing: 10,
        dotSize: 1.08,
        pattern: 'grid',
        contrast: 22,
        bgColor: '#07090d',
        transparentBg: false,
      },
    }),
  },
  {
    id: 'directional_contour_sketch',
    name: 'Directional Contour Study',
    description: 'Traces Sobel gradient angles with oriented stroke characters (|, /, -, \\) for architectural line work.',
    engine: 'advanced',
    engineLabel: 'Advanced Techniques',
    family: 'composition',
    collection: 'composition',
    sampleSubject: 'arch',
    highlights: ['Gradient-aligned glyphs', 'Color-preserved contours', 'Vector-ready strokes'],
    apply: (s) => ({
      ...s,
      activeEngine: 'advanced',
      crtChainEnabled: false,
      advanced: {
        ...s.advanced,
        technique: 'directional',
        cellSize: 7,
        edgeThreshold: 20,
        useSourceColor: true,
        bgColor: '#07090d',
        transparentBg: false,
      },
    }),
  },
  {
    id: 'hybrid_photo_ascii',
    name: 'Photo-ASCII Hybrid Blend',
    description: 'Fuses photographic luminance with screen-blended ASCII typography for editorial collage compositions.',
    engine: 'compose',
    engineLabel: 'ASCII Composition',
    family: 'composition',
    collection: 'composition',
    sampleSubject: 'portrait',
    highlights: ['Photo + ASCII screen blend', 'Supports custom brush masks', 'Auto subject isolation'],
    apply: (s) => ({
      ...s,
      activeEngine: 'compose',
      crtChainEnabled: false,
      compose: {
        ...s.compose,
        mode: 'image_ascii_hybrid',
        innerEngine: 'luminous',
        outerMode: 'original',
        hybridOpacity: 0.72,
        showMaskOverlay: false,
      },
    }),
  },
];

export function filterExplorePresets(
  collection: ExploreCollectionId,
  query = ''
): ExplorePresetDef[] {
  const q = query.trim().toLowerCase();
  return EXPLORE_PRESETS.filter((p) => {
    const matchesCol = collection === 'all' || p.collection === collection;
    if (!matchesCol) return false;
    if (!q) return true;
    return (
      p.name.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q) ||
      p.engineLabel.toLowerCase().includes(q)
    );
  });
}
