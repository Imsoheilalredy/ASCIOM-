import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Eye,
  Image as ImageIcon,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { SAMPLE_PORTRAIT_DATA_URI } from '../assets/asciomAssets';
import { createDefaultStudioState, generateProceduralSampleDataUrl } from '../engine/defaults';
import { createRenderScratch, renderStudioFrame } from '../engine/renderPipeline';
import { getEngineMetaById } from '../studio/engineFamilies';
import {
  EXPLORE_COLLECTIONS,
  EXPLORE_PRESETS,
  filterExplorePresets,
  type ExploreCollectionId,
  type ExplorePresetDef,
} from '../studio/exploreCatalog';

export interface ExploreGalleryProps {
  hasStudioImage: boolean;
  studioMediaVersion: number;
  srcCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  activePresetId: string;
  onApplyPreset: (preset: ExplorePresetDef) => void;
}

const THUMB_W = 360;
const THUMB_H = 270;

// Persistent in-memory cache so re-opening Explore is instant
const thumbnailCache = new Map<string, string>();
const subjectCanvasCache = new Map<'portrait' | 'arch' | 'prism', HTMLCanvasElement>();

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

async function getSubjectCanvas(
  kind: 'portrait' | 'arch' | 'prism'
): Promise<HTMLCanvasElement> {
  const existing = subjectCanvasCache.get(kind);
  if (existing) return existing;

  const srcUrl =
    kind === 'portrait'
      ? SAMPLE_PORTRAIT_DATA_URI
      : generateProceduralSampleDataUrl(kind);
  const img = await loadImageElement(srcUrl);

  const canvas = document.createElement('canvas');
  canvas.width = THUMB_W;
  canvas.height = THUMB_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx) {
    // Center-crop cover fill for crisp 4:3 editorial gallery cards
    const iw = img.naturalWidth || img.width || THUMB_W;
    const ih = img.naturalHeight || img.height || THUMB_H;
    const scale = Math.max(THUMB_W / iw, THUMB_H / ih);
    const dw = iw * scale;
    const dh = ih * scale;
    ctx.drawImage(img, (THUMB_W - dw) / 2, (THUMB_H - dh) / 2, dw, dh);
  }
  subjectCanvasCache.set(kind, canvas);
  return canvas;
}

function buildUserThumbCanvas(srcCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = THUMB_W;
  canvas.height = THUMB_H;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (ctx && srcCanvas.width > 0 && srcCanvas.height > 0) {
    const scale = Math.max(THUMB_W / srcCanvas.width, THUMB_H / srcCanvas.height);
    const dw = srcCanvas.width * scale;
    const dh = srcCanvas.height * scale;
    ctx.drawImage(srcCanvas, (THUMB_W - dw) / 2, (THUMB_H - dh) / 2, dw, dh);
  }
  return canvas;
}

export const ExploreGallery: React.FC<ExploreGalleryProps> = ({
  hasStudioImage,
  studioMediaVersion,
  srcCanvasRef,
  activePresetId,
  onApplyPreset,
}) => {
  const [collection, setCollection] = useState<ExploreCollectionId>('all');
  const [query, setQuery] = useState('');
  const [previewSource, setPreviewSource] = useState<'studio' | 'user'>('studio');
  const [inspectedPreset, setInspectedPreset] = useState<ExplorePresetDef | null>(null);
  const [thumbs, setThumbs] = useState<Record<string, string>>({});

  // Fall back to studio subjects if user clears media
  const effectiveSource = previewSource === 'user' && hasStudioImage ? 'user' : 'studio';
  const sourceCacheKey =
    effectiveSource === 'user' ? `user_v${studioMediaVersion}` : 'studio_subjects';

  const filteredPresets = useMemo(
    () => filterExplorePresets(collection, query),
    [collection, query]
  );

  // Render real ASCIOM engine thumbnails asynchronously in non-blocking slices
  useEffect(() => {
    let cancelled = false;

    const initialMap: Record<string, string> = {};
    for (const p of EXPLORE_PRESETS) {
      const cached = thumbnailCache.get(`${sourceCacheKey}:${p.id}`);
      if (cached) initialMap[p.id] = cached;
    }
    setThumbs(initialMap);

    const pending = EXPLORE_PRESETS.filter((p) => !initialMap[p.id]);
    if (pending.length === 0) return;

    const run = async () => {
      const outCanvas = document.createElement('canvas');
      outCanvas.width = THUMB_W;
      outCanvas.height = THUMB_H;

      const maskCanvas = document.createElement('canvas');
      maskCanvas.width = THUMB_W;
      maskCanvas.height = THUMB_H;
      const mctx = maskCanvas.getContext('2d');
      if (mctx) {
        mctx.fillStyle = '#ffffff';
        mctx.fillRect(0, 0, THUMB_W, THUMB_H);
      }

      const scratch = createRenderScratch();
      const userCanvas =
        effectiveSource === 'user' && srcCanvasRef.current
          ? buildUserThumbCanvas(srcCanvasRef.current)
          : null;

      for (const preset of pending) {
        if (cancelled) return;
        try {
          const srcCanvas =
            userCanvas ?? (await getSubjectCanvas(preset.sampleSubject));
          if (cancelled) return;

          const baseState = createDefaultStudioState();
          const presetState = preset.apply(baseState);

          // Scale cellSize slightly for 360px preview readability so glyph texture looks crisp
          const previewState = {
            ...presetState,
            classic: { ...presetState.classic, cellSize: Math.max(5, Math.round(presetState.classic.cellSize * 0.85)) },
            chromatic: { ...presetState.chromatic, cellSize: Math.max(5, Math.round(presetState.chromatic.cellSize * 0.85)) },
            luminous: { ...presetState.luminous, cellSize: Math.max(5, Math.round(presetState.luminous.cellSize * 0.85)) },
            layered: { ...presetState.layered, cellSize: Math.max(6, Math.round(presetState.layered.cellSize * 0.85)) },
            halftone: { ...presetState.halftone, gridSpacing: Math.max(6, Math.round(presetState.halftone.gridSpacing * 0.85)) },
          };

          renderStudioFrame({
            srcCanvas,
            outCanvas,
            maskCanvas,
            hasCustomMask: false,
            state: previewState,
            scratch,
            collectVector: false,
            forceTransparent: false,
            scaleFactor: 1,
            animatedPhase: 0,
          });

          const dataUrl = outCanvas.toDataURL('image/jpeg', 0.88);
          thumbnailCache.set(`${sourceCacheKey}:${preset.id}`, dataUrl);

          if (!cancelled) {
            setThumbs((prev) => ({ ...prev, [preset.id]: dataUrl }));
          }
        } catch {
          // Skip individual thumbnail error without breaking gallery
        }
        // Yield to main thread between frames so UI remains instant
        await new Promise((r) => setTimeout(r, 0));
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [effectiveSource, sourceCacheKey, srcCanvasRef]);

  // Close inspect modal on Escape
  useEffect(() => {
    if (!inspectedPreset) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInspectedPreset(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inspectedPreset]);

  return (
    <div
      data-testid="explore-environment"
      className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 pb-20 md:pb-8"
    >
      <div className="max-w-[1440px] mx-auto space-y-6">
        {/* Editorial Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-[640px]">
            <h1 className="text-[22px] sm:text-[26px] font-semibold tracking-tight text-white">
              Explore Visual Styles
            </h1>
            <p className="text-[13.5px] text-slate-400 leading-relaxed">
              Every preview is rendered live by ASCIOM&apos;s real engines. Choose a look to inspect its parameters or apply it directly to Studio.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {hasStudioImage && (
              <div
                className="glass-surface-subtle rounded-xl p-1 flex items-center gap-0.5"
                role="group"
                aria-label="Preview Subject Source"
              >
                <button
                  type="button"
                  onClick={() => setPreviewSource('studio')}
                  className={`h-8 px-3 rounded-lg text-[12px] font-medium transition-colors cursor-pointer ${
                    effectiveSource === 'studio'
                      ? 'bg-white/[0.14] text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Studio Subjects
                </button>
                <button
                  type="button"
                  data-testid="explore-source-user-btn"
                  onClick={() => setPreviewSource('user')}
                  className={`h-8 px-3 rounded-lg text-[12px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                    effectiveSource === 'user'
                      ? 'bg-[#6EA8FE]/20 text-[#9AC6FF]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  <span>Your Image</span>
                </button>
              </div>
            )}

            <div className="relative flex-1 sm:flex-initial sm:w-64">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                data-testid="explore-search-input"
                aria-label="Search visual effects"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search effects or engines…"
                className="w-full h-10 pl-9 pr-3 rounded-xl bg-white/[0.04] border border-white/[0.09] text-[13px] text-white placeholder:text-slate-500 focus:border-[#6EA8FE]/65 focus:outline-none"
              />
            </div>
          </div>
        </div>

        {/* Collection Filter Bar */}
        <div
          className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-1 px-1"
          role="tablist"
          aria-label="Effect Collections"
        >
          {EXPLORE_COLLECTIONS.map((col) => {
            const active = collection === col.id;
            return (
              <button
                key={col.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`explore-col-${col.id}`}
                onClick={() => setCollection(col.id)}
                className={`h-8 px-3 rounded-lg text-[12.5px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer border ${
                  active
                    ? 'bg-[#6EA8FE]/[0.16] text-white border-[#6EA8FE]/40'
                    : 'bg-white/[0.03] text-slate-400 border-white/[0.07] hover:bg-white/[0.07] hover:text-slate-200'
                }`}
              >
                {col.label}
              </button>
            );
          })}
        </div>

        {/* Visual Gallery Grid */}
        {filteredPresets.length === 0 ? (
          <div className="glass-panel rounded-2xl p-10 text-center space-y-3">
            <p className="text-[14px] text-slate-300">No visual styles matched &ldquo;{query}&rdquo;.</p>
            <button
              type="button"
              onClick={() => {
                setCollection('all');
                setQuery('');
              }}
              className="h-8 px-3.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-[12.5px] font-medium text-white cursor-pointer"
            >
              Show All Effects
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
            {filteredPresets.map((preset) => {
              const thumb = thumbs[preset.id];
              const { family } = getEngineMetaById(preset.engine);
              const isApplied = activePresetId === preset.id;

              return (
                <article
                  key={preset.id}
                  data-testid={`explore-card-${preset.id}`}
                  className="group glass-panel rounded-2xl overflow-hidden flex flex-col transition-all duration-200 hover:border-white/[0.18]"
                >
                  {/* Real Engine-Rendered 4:3 Preview */}
                  <button
                    type="button"
                    onClick={() => setInspectedPreset(preset)}
                    className="relative aspect-[4/3] w-full bg-[#06070A] overflow-hidden block text-left cursor-pointer"
                  >
                    {thumb ? (
                      <img
                        src={thumb}
                        alt={`${preset.name} rendered with ${preset.engineLabel}`}
                        className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-slate-500">
                        <Loader2 className="w-5 h-5 animate-spin text-[#6EA8FE]/70" />
                        <span className="text-[11px]">Rendering preview…</span>
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/40 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-end p-2.5">
                      <span className="glass-floating px-2.5 py-1 rounded-lg text-[11px] font-medium text-white flex items-center gap-1">
                        <Eye className="w-3 h-3" />
                        <span>Inspect</span>
                      </span>
                    </div>
                  </button>

                  {/* Card Details */}
                  <div className="p-4 flex-1 flex flex-col justify-between gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11.5px] text-slate-400">
                        <span className="text-[#87BAFF] font-medium">{preset.engineLabel}</span>
                        <span aria-hidden="true" className="text-white/20">
                          ·
                        </span>
                        <span>{family.label}</span>
                      </div>
                      <h2 className="text-[15px] font-semibold text-white tracking-tight">
                        {preset.name}
                      </h2>
                      <p className="text-[12.5px] leading-relaxed text-slate-400 line-clamp-2">
                        {preset.description}
                      </p>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.06]">
                      <button
                        type="button"
                        onClick={() => setInspectedPreset(preset)}
                        className="h-8 px-2.5 rounded-lg text-[12px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
                      >
                        Details
                      </button>

                      <button
                        type="button"
                        data-testid={`apply-preset-${preset.id}`}
                        onClick={() => onApplyPreset(preset)}
                        className={`h-8 px-3 rounded-lg text-[12px] font-medium flex items-center gap-1.5 transition-all cursor-pointer border ${
                          isApplied
                            ? 'bg-[#6EA8FE]/20 text-[#9AC6FF] border-[#6EA8FE]/45'
                            : 'bg-white/[0.07] hover:bg-[#6EA8FE] text-slate-100 hover:text-[#070B13] border-white/[0.1] hover:border-[#6EA8FE]'
                        }`}
                      >
                        {isApplied ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Active</span>
                          </>
                        ) : (
                          <>
                            <span>Apply to Studio</span>
                            <ArrowRight className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Preset Inspect Detail Modal */}
      {inspectedPreset && (
        <div
          className="fixed inset-0 z-50 bg-black/72 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setInspectedPreset(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={inspectedPreset.name}
            className="glass-floating w-full max-w-[680px] rounded-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[16/10] w-full bg-[#06070A]">
              {thumbs[inspectedPreset.id] ? (
                <img
                  src={thumbs[inspectedPreset.id]}
                  alt={inspectedPreset.name}
                  className="w-full h-full object-contain"
                />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-slate-400">
                  <Loader2 className="w-6 h-6 animate-spin text-[#6EA8FE]" />
                </div>
              )}
              <button
                type="button"
                aria-label="Close preview details"
                onClick={() => setInspectedPreset(null)}
                className="absolute top-3 right-3 h-8 w-8 rounded-xl glass-floating flex items-center justify-center text-slate-200 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 sm:p-6 space-y-4">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-[12px] text-slate-400">
                  <Sparkles className="w-3.5 h-3.5 text-[#7DB8FF]" />
                  <span className="text-[#87BAFF] font-medium">{inspectedPreset.engineLabel}</span>
                  <span aria-hidden="true">·</span>
                  <span>{getEngineMetaById(inspectedPreset.engine).family.label}</span>
                </div>
                <h2 className="text-[19px] font-semibold text-white tracking-tight">
                  {inspectedPreset.name}
                </h2>
                <p className="text-[13.5px] leading-relaxed text-slate-300">
                  {inspectedPreset.description}
                </p>
              </div>

              <div className="pt-3 border-t border-white/[0.08] space-y-1.5">
                <div className="text-[11.5px] font-medium text-slate-400">Engine Configuration</div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-slate-200">
                  {inspectedPreset.highlights.map((item) => (
                    <span key={item} className="flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5 text-[#7DB8FF]" />
                      <span>{item}</span>
                    </span>
                  ))}
                </div>
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setInspectedPreset(null)}
                  className="h-9 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] text-[13px] font-medium text-slate-200 cursor-pointer"
                >
                  Close
                </button>
                <button
                  type="button"
                  data-testid="modal-apply-preset-btn"
                  onClick={() => {
                    const target = inspectedPreset;
                    setInspectedPreset(null);
                    onApplyPreset(target);
                  }}
                  className="h-9 px-5 rounded-xl bg-[#6EA8FE] hover:bg-[#82B5FF] text-[#070B13] text-[13px] font-semibold flex items-center gap-1.5 cursor-pointer shadow-[0_4px_16px_rgba(110,168,254,0.28)]"
                >
                  <span>Apply to Studio</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
