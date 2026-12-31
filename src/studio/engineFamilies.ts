import type { EngineId } from '../engine/types';

export type EngineFamilyId = 'character' | 'color' | 'light' | 'composition' | 'motion';

export interface EngineFamilyDef {
  id: EngineFamilyId;
  label: string;
  tagline: string;
  engines: {
    id: EngineId;
    name: string;
    shortLabel: string;
    description: string;
  }[];
}

export const ENGINE_FAMILIES: EngineFamilyDef[] = [
  {
    id: 'character',
    label: 'Character',
    tagline: 'Typographic luminance and multi-plane glyph structure',
    engines: [
      {
        id: 'classic',
        name: 'Classic ASCII',
        shortLabel: 'Classic',
        description: 'Calibrated luminance-to-glyph typography with Sobel edge enhancement.',
      },
      {
        id: 'layered',
        name: 'Layered ASCII',
        shortLabel: 'Layered',
        description: 'Multi-pass typographic depth planes with independent blend modes.',
      },
    ],
  },
  {
    id: 'color',
    label: 'Color',
    tagline: 'Full-spectrum, duotone, gradient, and split-channel ink',
    engines: [
      {
        id: 'chromatic',
        name: 'Chromatic ASCII',
        shortLabel: 'Chromatic',
        description: 'RGB, duotone, gradient, extracted palette, and channel-split typography.',
      },
    ],
  },
  {
    id: 'light',
    label: 'Light',
    tagline: 'Emissive phosphor glow and cathode-ray display optics',
    engines: [
      {
        id: 'luminous',
        name: 'Luminous ASCII',
        shortLabel: 'Luminous',
        description: 'Emissive phosphor filaments with multi-layer bloom and highlight falloff.',
      },
      {
        id: 'crt',
        name: 'CRT ASCII',
        shortLabel: 'CRT',
        description: 'Cathode-ray phosphor monitor optics with scanlines, curvature, and aberration.',
      },
    ],
  },
  {
    id: 'composition',
    label: 'Composition',
    tagline: 'Selective masking, print halftones, and structural geometry',
    engines: [
      {
        id: 'compose',
        name: 'ASCII Composition',
        shortLabel: 'Composition',
        description: 'Selective region masking, automatic subject detection, and photo-ASCII hybrids.',
      },
      {
        id: 'halftone',
        name: 'Dot & Halftone',
        shortLabel: 'Halftone',
        description: 'Circular, angled line, CMYK screen, and pixel-glyph vector halftones.',
      },
      {
        id: 'advanced',
        name: 'Advanced Techniques',
        shortLabel: 'Advanced',
        description: 'Directional contours, edge extraction, depth focus, wave displacement, and stencil.',
      },
    ],
  },
  {
    id: 'motion',
    label: 'Motion',
    tagline: 'Temporal-coherent real-time video transformation',
    engines: [
      {
        id: 'video',
        name: 'ASCII Video',
        shortLabel: 'Video',
        description: 'Real-time frame transformation with temporal smoothing and playback trim.',
      },
    ],
  },
];

export function getEngineMetaById(engineId: EngineId): {
  family: EngineFamilyDef;
  engine: EngineFamilyDef['engines'][number];
} {
  for (const family of ENGINE_FAMILIES) {
    const engine = family.engines.find((e) => e.id === engineId);
    if (engine) return { family, engine };
  }
  return { family: ENGINE_FAMILIES[0], engine: ENGINE_FAMILIES[0].engines[0] };
}

export function getAllFamilyEngineIds(): EngineId[] {
  return ENGINE_FAMILIES.flatMap((f) => f.engines.map((e) => e.id));
}
