import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronLeft,
  ChevronRight,
  Compass,
  Film,
  Grid2X2,
  Hand,
  ImagePlus,
  Loader2,
  Maximize2,
  Minimize2,
  Paintbrush,
  Pause,
  Play,
  Redo2,
  SlidersHorizontal,
  Sparkles,
  Undo2,
  Upload,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ASCIOM_LOGO_DATA_URI } from '../assets/asciomAssets';
import type { MediaInfo, StudioState, ViewMode } from '../engine/types';

export type StageBackdrop = 'void' | 'graphite' | 'paper' | 'checker';

export interface PreviewWorkspaceProps {
  media: MediaInfo;
  state: StudioState;
  backdrop: StageBackdrop;
  zoom: number;
  isFitZoom: boolean;
  pan: { x: number; y: number };
  isDraggingFile: boolean;
  isFullscreen: boolean;
  isProcessing: boolean;
  isPlaying: boolean;
  videoCurrentTime: number;
  videoDuration: number;
  trimIn: number;
  trimOut: number;
  isDemoVideo: boolean;
  stageContainerRef: React.RefObject<HTMLDivElement | null>;
  outputCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  originalCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  overlayCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  onImportImage: () => void;
  onImportVideo: () => void;
  onLoadSample: (kind: 'portrait' | 'arch' | 'prism' | 'demo_video') => void;
  onOpenExplore: () => void;
  onSetViewMode: (mode: ViewMode) => void;
  onSetSplitRatio: (ratio: number) => void;
  onCycleBackdrop: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomFit: () => void;
  onWheelZoom: (deltaY: number) => void;
  onSetZoom: (zoom: number) => void;
  onSetPan: (pan: { x: number; y: number }) => void;
  onToggleFullscreen: () => void;
  onTogglePlay: () => void;
  onSeekVideo: (time: number) => void;
  onStepFrame: (dir: -1 | 1) => void;
  onChangeTrim: (trimIn: number, trimOut: number) => void;
  onMaskPointerDown: (x: number, y: number) => void;
  onMaskPointerMove: (x: number, y: number) => void;
  onMaskPointerUp: (x: number, y: number) => void;
  onMaskPointerCancel: () => void;
  canUndoMask: boolean;
  canRedoMask: boolean;
  onUndoMask: () => void;
  onRedoMask: () => void;
  isMaskDrawing: boolean;
  polygonPointCount: number;
  onFinishPolygon: () => void;
  onCancelPolygon: () => void;
}

const BACKDROP_META: Record<StageBackdrop, { label: string; stageClass: string; boxClass: string }> = {
  void: {
    label: 'Void',
    stageClass: 'bg-[#060709]',
    boxClass: 'bg-[#050608]',
  },
  graphite: {
    label: 'Graphite',
    stageClass: 'bg-[#14171D]',
    boxClass: 'bg-[#181C24]',
  },
  paper: {
    label: 'Paper',
    stageClass: 'bg-[#DCD9D0]',
    boxClass: 'bg-[#ECEAE3]',
  },
  checker: {
    label: 'Alpha',
    stageClass: 'bg-[#0B0D12]',
    boxClass: 'checker-stage',
  },
};

function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export const PreviewWorkspace: React.FC<PreviewWorkspaceProps> = ({
  media,
  state,
  backdrop,
  zoom,
  isFitZoom,
  pan,
  isDraggingFile,
  isFullscreen,
  isProcessing,
  isPlaying,
  videoCurrentTime,
  videoDuration,
  trimIn,
  trimOut,
  isDemoVideo,
  stageContainerRef,
  outputCanvasRef,
  originalCanvasRef,
  overlayCanvasRef,
  onImportImage,
  onImportVideo,
  onLoadSample,
  onOpenExplore,
  onSetViewMode,
  onSetSplitRatio,
  onCycleBackdrop,
  onZoomIn,
  onZoomOut,
  onZoomFit,
  onWheelZoom,
  onSetZoom,
  onSetPan,
  onToggleFullscreen,
  onTogglePlay,
  onSeekVideo,
  onStepFrame,
  onChangeTrim,
  onMaskPointerDown,
  onMaskPointerMove,
  onMaskPointerUp,
  onMaskPointerCancel,
  canUndoMask,
  canRedoMask,
  onUndoMask,
  onRedoMask,
  isMaskDrawing,
  polygonPointCount,
  onFinishPolygon,
  onCancelPolygon,
}) => {
  const stageSlotRef = useRef<HTMLDivElement>(null);
  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const [slotSize, setSlotSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [spacePressed, setSpacePressed] = useState(false);
  const [composeTouchMode, setComposeTouchMode] = useState<'paint' | 'pan'>('paint');
  const dragModeRef = useRef<'none' | 'pan' | 'split' | 'mask' | 'pinch'>('none');
  const panStartRef = useRef({ clientX: 0, clientY: 0, panX: 0, panY: 0 });
  const activePointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchStartRef = useRef({
    dist: 1,
    midX: 0,
    midY: 0,
    zoom: 1,
    panX: 0,
    panY: 0,
  });

  useEffect(() => {
    const el = stageSlotRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      setSlotSize({ w: Math.max(0, rect.width), h: Math.max(0, rect.height) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [media.loaded]);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (
        e.code === 'Space' &&
        !(
          e.target instanceof HTMLInputElement ||
          e.target instanceof HTMLTextAreaElement ||
          e.target instanceof HTMLSelectElement
        )
      ) {
        setSpacePressed(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') setSpacePressed(false);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  const projectToCanvas = (clientX: number, clientY: number) => {
    const canvas = outputCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const x = ((clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const y = ((clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    return { x, y };
  };

  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!media.loaded) return;
    const target = e.target as HTMLElement;
    if (target.closest('[data-preview-ui="true"]')) return;

    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture is unavailable
    }

    // Two-finger Pinch-to-Zoom & Two-Finger Pan (works in ALL modes, even while Paint is active)
    if (activePointersRef.current.size === 2) {
      if (dragModeRef.current === 'mask') {
        onMaskPointerCancel();
      }
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      pinchStartRef.current = {
        dist,
        midX,
        midY,
        zoom,
        panX: pan.x,
        panY: pan.y,
      };
      dragModeRef.current = 'pinch';
      return;
    }

    if (activePointersRef.current.size > 2) return;

    const canPaintMask =
      state.activeEngine === 'compose' &&
      !spacePressed &&
      composeTouchMode === 'paint' &&
      (e.pointerType === 'touch' || e.pointerType === 'pen' || e.button === 0) &&
      Boolean(target.closest('[data-canvas-box="true"]'));

    if (canPaintMask) {
      dragModeRef.current = 'mask';
      const pt = projectToCanvas(e.clientX, e.clientY);
      onMaskPointerDown(pt.x, pt.y);
      return;
    }

    if (e.pointerType === 'touch' || e.pointerType === 'pen' || e.button === 0 || e.button === 1) {
      dragModeRef.current = 'pan';
      panStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (dragModeRef.current === 'pinch' && activePointersRef.current.size >= 2) {
      const pts = Array.from(activePointersRef.current.values());
      const dist = Math.max(1, Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y));
      const midX = (pts[0].x + pts[1].x) / 2;
      const midY = (pts[0].y + pts[1].y) / 2;
      const scaleRatio = dist / Math.max(1, pinchStartRef.current.dist);
      onSetZoom(pinchStartRef.current.zoom * scaleRatio);
      onSetPan({
        x: pinchStartRef.current.panX + (midX - pinchStartRef.current.midX),
        y: pinchStartRef.current.panY + (midY - pinchStartRef.current.midY),
      });
      return;
    }

    if (dragModeRef.current === 'pan') {
      onSetPan({
        x: panStartRef.current.panX + (e.clientX - panStartRef.current.clientX),
        y: panStartRef.current.panY + (e.clientY - panStartRef.current.clientY),
      });
    } else if (dragModeRef.current === 'mask') {
      const pt = projectToCanvas(e.clientX, e.clientY);
      onMaskPointerMove(pt.x, pt.y);
    } else if (dragModeRef.current === 'split' && canvasBoxRef.current) {
      const rect = canvasBoxRef.current.getBoundingClientRect();
      const ratio = Math.min(0.98, Math.max(0.02, (e.clientX - rect.left) / Math.max(1, rect.width)));
      onSetSplitRatio(ratio);
    } else if (
      state.activeEngine === 'compose' &&
      state.compose.tool === 'polygon' &&
      polygonPointCount > 0 &&
      e.pointerType === 'mouse'
    ) {
      const pt = projectToCanvas(e.clientX, e.clientY);
      onMaskPointerMove(pt.x, pt.y);
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);

    if (dragModeRef.current === 'mask') {
      const pt = projectToCanvas(e.clientX, e.clientY);
      onMaskPointerUp(pt.x, pt.y);
      dragModeRef.current = 'none';
    } else if (dragModeRef.current === 'pinch') {
      if (activePointersRef.current.size < 2) {
        dragModeRef.current = 'none';
      }
    } else {
      dragModeRef.current = 'none';
    }

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleStagePointerCancel = (e: React.PointerEvent<HTMLDivElement>) => {
    activePointersRef.current.delete(e.pointerId);
    if (dragModeRef.current === 'mask') {
      onMaskPointerCancel();
    }
    if (activePointersRef.current.size === 0) {
      dragModeRef.current = 'none';
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleSplitPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    dragModeRef.current = 'split';
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleSplitPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragModeRef.current !== 'split' || !canvasBoxRef.current) return;
    e.stopPropagation();
    const rect = canvasBoxRef.current.getBoundingClientRect();
    const ratio = Math.min(0.98, Math.max(0.02, (e.clientX - rect.left) / Math.max(1, rect.width)));
    onSetSplitRatio(ratio);
  };

  const handleSplitPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    dragModeRef.current = 'none';
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const showVideoTransport = media.loaded && (media.type === 'video' || state.activeEngine === 'video');
  const isComposePaint =
    media.loaded && state.activeEngine === 'compose' && !spacePressed && composeTouchMode === 'paint';
  const activeBackdrop = BACKDROP_META[backdrop];

  return (
    <section
      ref={stageContainerRef}
      data-testid="central-preview"
      aria-label="Preview Workspace"
      onWheel={(e) => {
        if (!media.loaded) return;
        e.preventDefault();
        onWheelZoom(e.deltaY);
      }}
      onPointerDown={handleStagePointerDown}
      onPointerMove={handleStagePointerMove}
      onPointerUp={handleStagePointerUp}
      onPointerCancel={handleStagePointerCancel}
      className={`flex-1 min-w-0 min-h-0 relative overflow-hidden rounded-2xl border border-white/[0.08] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] flex flex-col select-none touch-none transition-colors duration-200 ${
        media.loaded ? activeBackdrop.stageClass : 'bg-[#060709]'
      } ${media.loaded ? (isComposePaint ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing') : ''}`}
    >
      {/* Subtle architectural dot matrix on dark backdrops */}
      {(!media.loaded || backdrop !== 'paper') && (
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.18]"
          style={{
            backgroundImage: 'radial-gradient(rgba(255,255,255,0.14) 1px, transparent 1px)',
            backgroundSize: '24px 24px',
          }}
        />
      )}

      {/* FLOATING TOP PREVIEW TOOLBAR */}
      {media.loaded && (
        <div
          data-preview-ui="true"
          className="absolute top-2.5 sm:top-3 inset-x-2.5 sm:inset-x-3 z-20 flex items-center justify-between gap-1.5 sm:gap-2 pointer-events-none"
        >
          {/* Left: View Mode Segmented Control */}
          <div className="glass-floating pointer-events-auto rounded-xl p-0.5 sm:p-1 flex items-center gap-0.5 shrink-0">
            {(['result', 'original', 'split'] as ViewMode[]).map((mode) => {
              const active = state.viewMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  data-testid={`view-mode-${mode}`}
                  onClick={() => onSetViewMode(mode)}
                  className={`h-7 px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/[0.15] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  {mode === 'result' ? 'Result' : mode === 'original' ? 'Original' : 'Compare'}
                </button>
              );
            })}
          </div>

          {/* Center-Right: Clean Media Filename & Dimensions */}
          <div className="hidden xl:flex items-center gap-2 px-3 h-8 rounded-xl glass-floating pointer-events-auto text-[11.5px] text-slate-300 max-w-[260px]">
            <span className="truncate">{media.name}</span>
            <span aria-hidden="true" className="text-white/25">
              ·
            </span>
            <span className="font-mono-code text-slate-400 shrink-0">
              {media.naturalWidth}×{media.naturalHeight}
            </span>
          </div>

          {/* Right: Backdrop Switcher + Zoom + Fullscreen */}
          <div className="glass-floating pointer-events-auto rounded-xl p-0.5 sm:p-1 flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              data-testid="backdrop-cycle-btn"
              onClick={onCycleBackdrop}
              title={`Stage Backdrop: ${activeBackdrop.label} (click to cycle Void / Graphite / Paper / Alpha)`}
              className="h-7 px-2 rounded-lg flex items-center gap-1.5 text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              <Grid2X2 className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden sm:inline">{activeBackdrop.label}</span>
            </button>

            <div className="hidden sm:block w-px h-4 bg-white/[0.1] mx-0.5" />

            <button
              type="button"
              onClick={onZoomOut}
              title="Zoom Out (−)"
              aria-label="Zoom Out"
              className="hidden sm:flex h-7 w-7 rounded-lg items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              data-testid="zoom-fit-btn"
              onClick={onZoomFit}
              title="Fit to Screen (0)"
              className="h-7 px-1.5 sm:px-2 rounded-lg text-[11px] sm:text-[11.5px] font-mono-code text-slate-200 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer min-w-[34px] sm:min-w-[44px]"
            >
              {isFitZoom ? 'Fit' : `${Math.round(zoom * 100)}%`}
            </button>

            <button
              type="button"
              onClick={onZoomIn}
              title="Zoom In (+)"
              aria-label="Zoom In"
              className="hidden sm:flex h-7 w-7 rounded-lg items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            <div className="w-px h-4 bg-white/[0.1] mx-0.5" />

            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Preview'}
              aria-label={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Preview'}
              className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
            </button>
          </div>
        </div>
      )}

      {/* FLOATING COMPOSE TOUCH & MASK ACTION BAR */}
      {media.loaded && state.activeEngine === 'compose' && (
        <div
          data-preview-ui="true"
          className="absolute top-12 sm:top-13 left-1/2 -translate-x-1/2 z-20 flex flex-wrap items-center justify-center gap-1.5 px-2 max-w-full pointer-events-none"
        >
          <div className="glass-floating pointer-events-auto rounded-xl p-0.5 flex items-center gap-0.5 shadow-lg">
            <button
              type="button"
              onClick={() => setComposeTouchMode('paint')}
              title="Select / Paint Mask Mode"
              className={`h-7 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                composeTouchMode === 'paint'
                  ? 'bg-[#6EA8FE]/25 text-white border border-[#6EA8FE]/50'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Paintbrush className="w-3.5 h-3.5" />
              <span>Paint</span>
            </button>
            <button
              type="button"
              onClick={() => setComposeTouchMode('pan')}
              title="Pan / Move Canvas Mode"
              className={`h-7 px-2.5 rounded-lg text-[11px] font-medium flex items-center gap-1.5 transition-colors cursor-pointer ${
                composeTouchMode === 'pan'
                  ? 'bg-[#6EA8FE]/25 text-white border border-[#6EA8FE]/50'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              <Hand className="w-3.5 h-3.5" />
              <span>Pan</span>
            </button>

            <div className="w-px h-4 bg-white/[0.1] mx-0.5" />

            <button
              type="button"
              disabled={!canUndoMask}
              onClick={onUndoMask}
              title="Undo Mask Stroke"
              aria-label="Undo Mask"
              className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canRedoMask}
              onClick={onRedoMask}
              title="Redo Mask Stroke"
              aria-label="Redo Mask"
              className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>

          {state.compose.tool === 'polygon' && polygonPointCount > 0 && (
            <div className="glass-floating pointer-events-auto rounded-xl p-0.5 flex items-center gap-1 shadow-lg">
              <button
                type="button"
                disabled={polygonPointCount < 3}
                onClick={onFinishPolygon}
                className="h-7 px-2.5 rounded-lg bg-emerald-500/25 hover:bg-emerald-500/35 border border-emerald-400/45 text-emerald-200 text-[11px] font-semibold flex items-center gap-1 disabled:opacity-40 transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Finish ({polygonPointCount})</span>
              </button>
              <button
                type="button"
                onClick={onCancelPolygon}
                className="h-7 px-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/30 text-rose-200 text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* SUBTLE PROCESSING INDICATOR */}
      {media.loaded && isProcessing && (
        <div className="absolute top-14 left-1/2 -translate-x-1/2 z-20 glass-floating rounded-lg px-2.5 py-1 flex items-center gap-1.5 text-[11.5px] text-slate-200 pointer-events-none">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#6EA8FE]" />
          <span>Processing…</span>
        </div>
      )}

      {/* PERMANENT CANVAS STAGE */}
      <div
        className={
          media.loaded
            ? `flex-1 min-h-0 w-full flex items-center justify-center px-3 sm:px-8 pt-13 ${
                showVideoTransport ? 'pb-18' : 'pb-4 sm:pb-6'
              } relative`
            : 'absolute inset-0 opacity-0 pointer-events-none flex items-center justify-center'
        }
      >
        <div ref={stageSlotRef} className="w-full h-full flex items-center justify-center min-w-0 min-h-0">
          {(() => {
            const cw = Math.max(1, media.canvasWidth);
            const ch = Math.max(1, media.canvasHeight);
            const hasSlot = slotSize.w > 20 && slotSize.h > 20;
            const fitScale = hasSlot ? Math.min(slotSize.w / cw, slotSize.h / ch) : 1;
            const boxW = hasSlot ? Math.max(64, Math.floor(cw * fitScale)) : cw;
            const boxH = hasSlot ? Math.max(64, Math.floor(ch * fitScale)) : ch;
            return (
              <div
                ref={canvasBoxRef}
                data-canvas-box="true"
                className={`relative rounded-lg overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.58)] ring-1 ${
                  backdrop === 'paper' ? 'ring-black/15' : 'ring-white/[0.1]'
                } transition-shadow shrink-0 ${activeBackdrop.boxClass}`}
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transformOrigin: 'center center',
                  width: `${boxW}px`,
                  height: `${boxH}px`,
                }}
              >
                {/* Processed Output Canvas */}
                <canvas
                  ref={outputCanvasRef}
                  data-testid="output-canvas"
                  className="block w-full h-full"
                />

                {/* Original Source Canvas */}
                <canvas
                  ref={originalCanvasRef}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  style={{
                    display: state.viewMode === 'result' ? 'none' : 'block',
                    clipPath:
                      state.viewMode === 'split'
                        ? `inset(0 ${(1 - state.splitRatio) * 100}% 0 0)`
                        : 'none',
                  }}
                />

                {/* Composition Mask Overlay Canvas */}
                <canvas
                  ref={overlayCanvasRef}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                  style={{
                    display:
                      state.activeEngine === 'compose' &&
                      state.viewMode !== 'original' &&
                      (state.compose.showMaskOverlay || isMaskDrawing || polygonPointCount > 0)
                        ? 'block'
                        : 'none',
                  }}
                />

                {/* Before / After Split Divider */}
                {state.viewMode === 'split' && (
                  <div
                    data-preview-ui="true"
                    onPointerDown={handleSplitPointerDown}
                    onPointerMove={handleSplitPointerMove}
                    onPointerUp={handleSplitPointerUp}
                    style={{ left: `${state.splitRatio * 100}%` }}
                    className="absolute inset-y-0 -ml-3 w-6 z-20 cursor-col-resize touch-none flex items-center justify-center group"
                  >
                    <div className="w-px h-full bg-white/80 shadow-[0_0_8px_rgba(0,0,0,0.85)]" />
                    <div className="absolute w-7 h-7 rounded-full glass-floating flex items-center justify-center text-white border border-white/30 group-hover:scale-105 transition-transform">
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    </div>
                  </div>
                )}

                {state.viewMode === 'split' && (
                  <>
                    <span className="pointer-events-none absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-[10.5px] font-medium text-slate-200 border border-white/10">
                      Original
                    </span>
                    <span className="pointer-events-none absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/70 backdrop-blur-md text-[10.5px] font-medium text-slate-200 border border-white/10">
                      Transformed
                    </span>
                  </>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* EDITORIAL EMPTY STATE */}
      {!media.loaded && (
        <div
          data-testid="empty-state"
          className="relative z-10 flex-1 flex items-center justify-center p-5 sm:p-8"
        >
          <div className="glass-floating w-full max-w-[496px] rounded-2xl p-6 sm:p-8 text-center space-y-6">
            <div className="space-y-3">
              <img
                src={ASCIOM_LOGO_DATA_URI}
                alt="ASCIOM"
                className="h-7 sm:h-8 w-auto mx-auto object-contain opacity-95"
                draggable={false}
              />
              <p className="text-[13.5px] leading-relaxed text-slate-300 max-w-[360px] mx-auto">
                Discover visually. Sculpt typography, color, phosphor light, halftone screens, and motion into precision raster or vector artwork.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
              <button
                type="button"
                data-testid="empty-import-image-btn"
                onClick={onImportImage}
                className="h-10 px-5 rounded-xl bg-[#6EA8FE] hover:bg-[#82B5FF] text-[#070B13] text-[13px] font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-[0_6px_22px_rgba(110,168,254,0.28)]"
              >
                <ImagePlus className="w-4 h-4" />
                <span>Import Image</span>
              </button>

              <button
                type="button"
                data-testid="empty-import-video-btn"
                onClick={onImportVideo}
                className="h-10 px-5 rounded-xl glass-surface-subtle hover:bg-white/[0.08] text-slate-100 text-[13px] font-medium flex items-center justify-center gap-2 transition-all cursor-pointer"
              >
                <Film className="w-4 h-4 text-slate-300" />
                <span>Import Video</span>
              </button>
            </div>

            <div className="text-[11.5px] text-slate-400 space-y-0.5">
              <p>Drop PNG, JPG, WebP, GIF, SVG, MP4, or WebM anywhere on the studio</p>
              <p className="text-slate-500">or press Ctrl+V to paste directly from clipboard</p>
            </div>

            <div className="pt-4 border-t border-white/[0.08] space-y-3">
              <div className="flex items-center justify-between text-[11.5px]">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#7DB8FF]" />
                  <span>Start with a studio subject</span>
                </span>
                <button
                  type="button"
                  onClick={onOpenExplore}
                  className="text-[#7DB8FF] hover:text-[#A4CEFF] font-medium flex items-center gap-1 transition-colors cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Explore Gallery</span>
                </button>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                <button
                  type="button"
                  data-testid="sample-portrait-btn"
                  onClick={() => onLoadSample('portrait')}
                  className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[12px] text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  Portrait
                </button>
                <button
                  type="button"
                  onClick={() => onLoadSample('arch')}
                  className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[12px] text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  Architecture
                </button>
                <button
                  type="button"
                  onClick={() => onLoadSample('prism')}
                  className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[12px] text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  Chromatic
                </button>
                <button
                  type="button"
                  onClick={() => onLoadSample('demo_video')}
                  className="h-8 px-2.5 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[12px] text-slate-200 hover:text-white transition-colors cursor-pointer"
                >
                  Motion Loop
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* FLOATING VIDEO TRANSPORT BAR */}
      {showVideoTransport && (
        <div
          data-preview-ui="true"
          className="absolute bottom-3 inset-x-3 z-20 flex justify-center pointer-events-none"
        >
          <div className="glass-floating pointer-events-auto rounded-xl px-3 py-2 w-full max-w-[680px] flex flex-wrap sm:flex-nowrap items-center gap-2.5">
            {media.type === 'video' || isDemoVideo ? (
              <>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => onStepFrame(-1)}
                    title="Previous Frame"
                    aria-label="Previous Frame"
                    className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    data-testid="video-play-btn"
                    onClick={onTogglePlay}
                    className="h-7 px-2.5 rounded-lg bg-[#6EA8FE] hover:bg-[#82B5FF] text-[#070B13] text-[11.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStepFrame(1)}
                    title="Next Frame"
                    aria-label="Next Frame"
                    className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex-1 min-w-[120px] flex items-center gap-2">
                  <input
                    type="range"
                    aria-label="Video Timeline Scrubber"
                    min={0}
                    max={Math.max(0.1, videoDuration)}
                    step={0.05}
                    value={Math.min(videoCurrentTime, Math.max(0.1, videoDuration))}
                    onChange={(e) => onSeekVideo(Number(e.target.value))}
                    className="studio-slider"
                  />
                  <span className="text-[11px] font-mono-code text-slate-300 shrink-0">
                    {formatTimecode(videoCurrentTime)} / {formatTimecode(videoDuration)}
                  </span>
                </div>

                {!isDemoVideo && videoDuration > 0 && (
                  <div className="hidden md:flex items-center gap-1.5 text-[11px] text-slate-400 shrink-0 border-l border-white/[0.1] pl-2.5">
                    <span>In</span>
                    <input
                      type="number"
                      aria-label="Trim In seconds"
                      min={0}
                      max={Math.max(0, trimOut - 0.1)}
                      step={0.1}
                      value={Number(trimIn.toFixed(1))}
                      onChange={(e) => {
                        const v = Math.max(0, Math.min(Number(e.target.value) || 0, trimOut - 0.1));
                        onChangeTrim(v, trimOut);
                      }}
                      className="w-12 h-6 px-1.5 rounded bg-white/[0.06] border border-white/[0.1] font-mono-code text-[11px] text-slate-200"
                    />
                    <span>Out</span>
                    <input
                      type="number"
                      aria-label="Trim Out seconds"
                      min={trimIn + 0.1}
                      max={Number(videoDuration.toFixed(1))}
                      step={0.1}
                      value={Number(trimOut.toFixed(1))}
                      onChange={(e) => {
                        const v = Math.max(
                          trimIn + 0.1,
                          Math.min(Number(e.target.value) || videoDuration, videoDuration)
                        );
                        onChangeTrim(trimIn, v);
                      }}
                      className="w-12 h-6 px-1.5 rounded bg-white/[0.06] border border-white/[0.1] font-mono-code text-[11px] text-slate-200"
                    />
                  </div>
                )}
              </>
            ) : (
              <div className="w-full flex items-center justify-between gap-3 text-[12px] text-slate-300">
                <span className="truncate">Import a video or launch the live Demo Motion Loop.</span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => onLoadSample('demo_video')}
                    className="h-7 px-2.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] text-white text-[11.5px] font-medium cursor-pointer"
                  >
                    Demo Motion
                  </button>
                  <button
                    type="button"
                    onClick={onImportVideo}
                    className="h-7 px-2.5 rounded-lg bg-[#6EA8FE] hover:bg-[#82B5FF] text-[#070B13] text-[11.5px] font-semibold cursor-pointer"
                  >
                    Import Video
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* DRAG-AND-DROP OVERLAY */}
      {isDraggingFile && (
        <div className="absolute inset-3 z-30 rounded-xl bg-[#0C121D]/88 backdrop-blur-md border-2 border-dashed border-[#6EA8FE]/75 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <div className="w-12 h-12 rounded-2xl bg-[#6EA8FE]/15 border border-[#6EA8FE]/40 flex items-center justify-center text-[#87BAFF]">
            <Upload className="w-6 h-6" />
          </div>
          <div className="text-[15px] font-semibold text-white">Drop image or video to open in Studio</div>
          <div className="text-[12px] text-slate-400">PNG, JPG, WebP, GIF, SVG, MP4, WebM</div>
        </div>
      )}
    </section>
  );
};
