export type EngineId =
  | 'classic'
  | 'layered'
  | 'chromatic'
  | 'luminous'
  | 'compose'
  | 'video'
  | 'crt'
  | 'halftone'
  | 'advanced';

export type BaseRenderEngineId =
  | 'classic'
  | 'layered'
  | 'chromatic'
  | 'luminous'
  | 'halftone'
  | 'advanced';

export type ViewMode = 'result' | 'original' | 'split';

export type CharLibraryKey =
  | 'standard'
  | 'dense'
  | 'minimal'
  | 'alpha'
  | 'upper'
  | 'lower'
  | 'numeric'
  | 'punct'
  | 'special'
  | 'math'
  | 'binary'
  | 'blocks'
  | 'random'
  | 'custom';

export type CustomCharMode = 'phrase' | 'ramp';

export interface ClassicConfig {
  library: CharLibraryKey;
  customChars: string;
  customMode?: CustomCharMode;
  calibrateDensity: boolean;
  reverseOrder: boolean;
  cellSize: number;
  resolution: number;
  brightness: number;
  contrast: number;
  threshold: number;
  invert: boolean;
  bgColor: string;
  fgColor: string;
  transparentBg: boolean;
  fontFamily: string;
  charSpacing: number;
  lineSpacing: number;
  edgeBoost: number;
  randomSeed: number;
}

export interface AsciiLayer {
  id: number;
  name: string;
  visible: boolean;
  library: CharLibraryKey;
  customChars?: string;
  customMode?: CustomCharMode;
  opacity: number;
  brightness: number;
  density: number;
  offsetX: number;
  offsetY: number;
  color: string;
  blend: GlobalCompositeOperation;
  minLuma: number;
  maxLuma: number;
}

export interface LayeredConfig {
  layers: AsciiLayer[];
  cellSize: number;
  bgColor: string;
  transparentBg: boolean;
  useSourceColor: boolean;
  contrast: number;
}

export type ChromaticColorMode =
  | 'rgb'
  | 'mono'
  | 'duotone'
  | 'gradient'
  | 'limited'
  | 'custom'
  | 'channel_rgb'
  | 'multicolor_layered';

export interface ChromaticConfig {
  colorMode: ChromaticColorMode;
  library: CharLibraryKey;
  customChars?: string;
  customMode?: CustomCharMode;
  cellSize: number;
  intensity: number;
  saturation: number;
  hue: number;
  contrast: number;
  bgColor: string;
  transparentBg: boolean;
  duoDark: string;
  duoLight: string;
  gradStops: string[];
  paletteCount: number;
  customPalette: string[];
  channelSpread: number;
  fontFamily: string;
}

export type LuminousStyle =
  | 'white_phosphor'
  | 'green_phosphor'
  | 'blue_phosphor'
  | 'red_phosphor'
  | 'amber_phosphor'
  | 'neon'
  | 'custom';

export interface LuminousConfig {
  style: LuminousStyle;
  glowMode: 'multilayer' | 'soft' | 'hard';
  library: CharLibraryKey;
  customChars?: string;
  customMode?: CustomCharMode;
  cellSize: number;
  lightColor: string;
  glowIntensity: number;
  glowRadius: number;
  bloom: number;
  charBrightness: number;
  bgDarkness: number;
  falloff: number;
  glowSoftness: number;
  charOpacity: number;
  contrast: number;
  transparentBg: boolean;
}

export type MaskTool =
  | 'brush'
  | 'eraser'
  | 'lasso'
  | 'polygon'
  | 'rect'
  | 'circle'
  | 'wand';

export type ComposeMode =
  | 'selective_ascii'
  | 'image_ascii_hybrid'
  | 'pixel_ascii_hybrid'
  | 'fragmentation'
  | 'masking'
  | 'partial_reconstruct'
  | 'layered_comp'
  | 'stencil_comp';

export interface ComposeConfig {
  tool: MaskTool;
  mode: ComposeMode;
  innerEngine: BaseRenderEngineId;
  outerMode: 'original' | 'dimmed' | 'transparent' | 'chromatic' | 'luminous' | 'halftone';
  brushSize: number;
  wandTolerance: number;
  feather: number;
  hybridOpacity: number;
  fragmentScale: number;
  showMaskOverlay: boolean;
  subjectSensitivity: number;
  subjectCenterBias: number;
}

export interface VideoConfig {
  targetEngine: BaseRenderEngineId | 'crt';
  fps: number;
  resolutionScale: number;
  temporalCoherence: number;
  motionAware: boolean;
  motionThreshold: number;
  preserveAudio: boolean;
  isDemoVideo: boolean;
}

export type CrtPhosphor = 'green' | 'blue' | 'red' | 'amber' | 'white' | 'custom';

export interface CrtConfig {
  phosphor: CrtPhosphor;
  customColor: string;
  baseEngine: 'classic' | 'layered' | 'chromatic' | 'luminous';
  scanlines: number;
  scanlinePitch: number;
  glow: number;
  bloom: number;
  curvature: number;
  aberration: number;
  flicker: number;
  vignette: number;
  noise: number;
  persistence: number;
  distortion: number;
}

export type HalftoneStyle =
  | 'circular'
  | 'large_dots'
  | 'small_dots'
  | 'dense_dots'
  | 'sparse_dots'
  | 'line'
  | 'colored'
  | 'block'
  | 'pixel'
  | 'glyph_dot'
  | 'pixel_char';

export interface HalftoneConfig {
  style: HalftoneStyle;
  dotSize: number;
  density: number;
  gridSpacing: number;
  shape: 'circle' | 'square' | 'diamond' | 'cross' | 'ring';
  colorMode: 'source' | 'mono' | 'cmyk';
  fgColor: string;
  bgColor: string;
  transparentBg: boolean;
  contrast: number;
  pattern: 'grid' | 'hex' | 'angled';
  rotation: number;
  resolution: number;
}

export type AdvancedTechnique =
  | 'edge'
  | 'depth'
  | 'directional'
  | 'silhouette'
  | 'morph'
  | 'displacement'
  | 'mirror'
  | 'stencil';

export interface AdvancedConfig {
  technique: AdvancedTechnique;
  cellSize: number;
  edgeThreshold: number;
  depthFocus: number;
  morphAmount: number;
  displaceAmp: number;
  displaceFreq: number;
  mirrorMode: 'horizontal' | 'vertical' | 'quad';
  stencilLevels: number;
  fgColor: string;
  bgColor: string;
  useSourceColor: boolean;
  transparentBg: boolean;
}

export type ExportFormat = 'png' | 'jpeg' | 'webp' | 'svg' | 'txt' | 'gif' | 'webm' | 'mp4';

export type VideoRangeMode = 'full' | 'trim' | 'custom';
export type VideoResolutionPreset = 'source' | '1080p' | '720p' | 'preview';
export type VideoQualityPreset = 'standard' | 'high' | 'ultra';
export type VideoAudioMode = 'asmr' | 'original' | 'mute';
export type StillMotionMode = 'none' | 'glyph_shimmer' | 'wave' | 'typewriter';

export interface StillMotionConfig {
  mode: StillMotionMode;
  speed: number;
  intensity: number;
  previewPlaying: boolean;
}

export interface ExportConfig {
  format: ExportFormat;
  filename: string;
  scale: number;
  quality: number;
  transparent: boolean;
  svgFilters: boolean;
  svgGroups: boolean;
  fps: number;
  duration: number;
  keepAudio: boolean;
  videoRangeMode?: VideoRangeMode;
  videoResolution?: VideoResolutionPreset;
  videoQuality?: VideoQualityPreset;
  audioMode?: VideoAudioMode;
  asmrIntensity?: number;
}

export interface StudioState {
  activeEngine: EngineId;
  viewMode: ViewMode;
  splitRatio: number;
  checkerBg: boolean;
  crtChainEnabled: boolean;
  classic: ClassicConfig;
  layered: LayeredConfig;
  chromatic: ChromaticConfig;
  luminous: LuminousConfig;
  compose: ComposeConfig;
  video: VideoConfig;
  crt: CrtConfig;
  halftone: HalftoneConfig;
  advanced: AdvancedConfig;
  stillMotion?: StillMotionConfig;
  exportCfg: ExportConfig;
}

export interface CustomPreset {
  id: string;
  name: string;
  engine: EngineId;
  state: StudioState;
}

export type VectorElement =
  | {
      type: 'text';
      x: number;
      y: number;
      ch: string;
      color: string;
      size: number;
      font: string;
      opacity?: number;
      weight?: string;
      anchor?: 'start' | 'middle' | 'end';
    }
  | {
      type: 'circle';
      cx: number;
      cy: number;
      r: number;
      color: string;
      opacity?: number;
    }
  | {
      type: 'ring';
      cx: number;
      cy: number;
      r: number;
      sw: number;
      color: string;
      opacity?: number;
    }
  | {
      type: 'rect';
      x: number;
      y: number;
      w: number;
      h: number;
      color: string;
      opacity?: number;
      rotate?: number;
      rx?: number;
      ry?: number;
    }
  | {
      type: 'polygon';
      pts: string;
      color: string;
      opacity?: number;
    }
  | {
      type: 'path';
      d: string;
      color: string;
      opacity?: number;
    };

export interface VectorGroup {
  id: string;
  opacity: number;
  blend: string;
  filter?: string;
  letterSpacing?: number;
  elements: VectorElement[];
}

export interface GridMetrics {
  cols: number;
  rows: number;
  renderMs: number;
}

export interface MediaInfo {
  loaded: boolean;
  type: 'image' | 'video';
  name: string;
  naturalWidth: number;
  naturalHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  fileSizeBytes?: number;
}
