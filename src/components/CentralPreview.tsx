import React, { useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Film,
  Grid2X2,
  ImagePlus,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  SlidersHorizontal,
  Sparkles,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ASCIOM_LOGO_DATA_URI } from '../assets/asciomAssets';
import type { MediaInfo, StudioState, ViewMode } from '../engine/types';

export interface CentralPreviewProps {
  media: MediaInfo;
  state: StudioState;
  zoom: number;
  isFitZoom: boolean;
  pan: { x: number; y: number };
  isDraggingFile: boolean;
  isFullscreen: boolean;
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
  onSetViewMode: (mode: ViewMode) => void;
  onSetSplitRatio: (ratio: number) => void;
  onToggleChecker: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomFit: () => void;
  onWheelZoom: (deltaY: number) => void;
  onSetPan: (pan: { x: number; y: number }) => void;
  onToggleFullscreen: () => void;
  onTogglePlay: () => void;
  onSeekVideo: (time: number) => void;
  onStepFrame: (dir: -1 | 1) => void;
  onChangeTrim: (trimIn: number, trimOut: number) => void;
  onMaskPointerDown: (x: number, y: number) => void;
  onMaskPointerMove: (x: number, y: number) => void;
  onMaskPointerUp: (x: number, y: number) => void;
}

function formatTimecode(seconds: number): string {
  const safe = Math.max(0, Number.isFinite(seconds) ? seconds : 0);
  const mins = Math.floor(safe / 60);
  const secs = Math.floor(safe % 60);
  const tenths = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

export const CentralPreview: React.FC<CentralPreviewProps> = ({
  media,
  state,
  zoom,
  isFitZoom,
  pan,
  isDraggingFile,
  isFullscreen,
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
  onSetViewMode,
  onSetSplitRatio,
  onToggleChecker,
  onZoomIn,
  onZoomOut,
  onZoomFit,
  onWheelZoom,
  onSetPan,
  onToggleFullscreen,
  onTogglePlay,
  onSeekVideo,
  onStepFrame,
  onChangeTrim,
  onMaskPointerDown,
  onMaskPointerMove,
  onMaskPointerUp,
}) => {
  const stageSlotRef = useRef<HTMLDivElement>(null);
  const canvasBoxRef = useRef<HTMLDivElement>(null);
  const [slotSize, setSlotSize] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const [spacePressed, setSpacePressed] = useState(false);
  const dragModeRef = useRef<'none' | 'pan' | 'split' | 'mask'>('none');
  const panStartRef = useRef({ clientX: 0, clientY: 0, panX: 0, panY: 0 });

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
      if (e.code === 'Space' && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement)) {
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

    if (state.activeEngine === 'compose' && !spacePressed && e.button === 0 && target.closest('[data-canvas-box="true"]')) {
      dragModeRef.current = 'mask';
      e.currentTarget.setPointerCapture(e.pointerId);
      const pt = projectToCanvas(e.clientX, e.clientY);
      onMaskPointerDown(pt.x, pt.y);
      return;
    }

    if (e.button === 0 || e.button === 1) {
      dragModeRef.current = 'pan';
      panStartRef.current = {
        clientX: e.clientX,
        clientY: e.clientY,
        panX: pan.x,
        panY: pan.y,
      };
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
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
    }
  };

  const handleStagePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (dragModeRef.current === 'mask') {
      const pt = projectToCanvas(e.clientX, e.clientY);
      onMaskPointerUp(pt.x, pt.y);
    }
    dragModeRef.current = 'none';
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
  const isComposePaint = media.loaded && state.activeEngine === 'compose' && !spacePressed;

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
      className={`flex-1 min-w-0 min-h-0 relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#07080B] shadow-[inset_0_1px_0_rgba(255,255,255,0.04)] flex flex-col select-none ${
        media.loaded ? (isComposePaint ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing') : ''
      }`}
    >
      {/* Subtle architectural viewport grid texture */}
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.22]"
        style={{
          backgroundImage:
            'radial-gradient(rgba(255,255,255,0.12) 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      />

      {/* FLOATING TOP PREVIEW TOOLBAR (only when media is loaded) */}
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
                  className={`h-7 px-2 sm:px-2.5 rounded-lg text-[11px] sm:text-[11.5px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'bg-white/[0.14] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  {mode === 'result' ? 'Result' : mode === 'original' ? 'Original' : 'Compare'}
                </button>
              );
            })}
          </div>

          {/* Center-Right: Media Name Pill (subtle desktop) */}
          <div className="hidden xl:flex items-center gap-2 px-3 h-8 rounded-xl glass-floating pointer-events-auto text-[11.5px] text-slate-300 max-w-[260px]">
            <span className="truncate">{media.name}</span>
            <span className="text-white/20">•</span>
            <span className="font-mono-code text-slate-400 shrink-0">
              {media.naturalWidth}×{media.naturalHeight}
            </span>
          </div>

          {/* Right: Checkerboard + Zoom + Fullscreen */}
          <div className="glass-floating pointer-events-auto rounded-xl p-0.5 sm:p-1 flex items-center gap-0.5 shrink-0">
            <button
              type="button"
              onClick={onToggleChecker}
              title="Toggle Transparency Grid"
              aria-pressed={state.checkerBg}
              className={`h-7 w-7 rounded-lg flex items-center justify-center transition-colors cursor-pointer ${
                state.checkerBg
                  ? 'bg-[#5EA2FF]/20 text-[#7DB8FF]'
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.07]'
              }`}
            >
              <Grid2X2 className="w-3.5 h-3.5" />
            </button>

            <div className="hidden sm:block w-px h-4 bg-white/[0.1] mx-0.5" />

            <button
              type="button"
              onClick={onZoomOut}
              title="Zoom Out (−)"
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
              className="hidden sm:flex h-7 w-7 rounded-lg items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>

            <div className="w-px h-4 bg-white/[0.1] mx-0.5" />

            <button
              type="button"
              onClick={onToggleFullscreen}
              title={isFullscreen ? 'Exit Fullscreen' : 'Fullscreen Preview'}
              className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
            >
              {isFullscreen ? (
                <Minimize2 className="w-3.5 h-3.5" />
              ) : (
                <Maximize2 className="w-3.5 h-3.5" />
              )}
            </button>
          </div>
        </div>
      )}

      {/* MAIN CANVAS STAGE — mounted permanently so refs remain valid immediately on load */}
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
                className={`relative rounded-lg overflow-hidden shadow-[0_24px_64px_rgba(0,0,0,0.68)] ring-1 ring-white/[0.1] transition-shadow shrink-0 ${
                  state.checkerBg ? 'checker-stage' : 'bg-[#050608]'
                }`}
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

                {/* Original Source Canvas (for Original and Split Compare views) */}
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
                      state.compose.showMaskOverlay &&
                      state.viewMode !== 'original'
                        ? 'block'
                        : 'none',
                  }}
                />

                {/* Before / After Split Compare Handle */}
                {state.viewMode === 'split' && (
                  <div
                    data-preview-ui="true"
                    onPointerDown={handleSplitPointerDown}
                    onPointerMove={handleSplitPointerMove}
                    onPointerUp={handleSplitPointerUp}
                    style={{ left: `${state.splitRatio * 100}%` }}
                    className="absolute inset-y-0 -ml-3 w-6 z-20 cursor-col-resize flex items-center justify-center group"
                  >
                    <div className="w-px h-full bg-white/75 shadow-[0_0_8px_rgba(0,0,0,0.8)]" />
                    <div className="absolute w-7 h-7 rounded-full glass-floating flex items-center justify-center text-white border border-white/30 group-hover:scale-105 transition-transform">
                      <SlidersHorizontal className="w-3.5 h-3.5" />
                    </div>
                  </div>
                )}

                {/* Split Labels */}
                {state.viewMode === 'split' && (
                  <>
                    <span className="pointer-events-none absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-md text-[10.5px] font-medium text-slate-200 border border-white/10">
                      Original
                    </span>
                    <span className="pointer-events-none absolute top-2.5 right-2.5 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-md text-[10.5px] font-medium text-slate-200 border border-white/10">
                      ASCII
                    </span>
                  </>
                )}
              </div>
            );
          })()}
        </div>
      </div>

      {/* MINIMAL GLASSMORPHISM EMPTY STATE (disappears completely when media is loaded) */}
      {!media.loaded && (
        <div
          data-testid="empty-state"
          className="relative z-10 flex-1 flex items-center justify-center p-5 sm:p-8"
        >
          <div className="glass-floating w-full max-w-[468px] rounded-2xl p-6 sm:p-8 text-center space-y-6">
            <div className="space-y-3">
              <img
                src={ASCIOM_LOGO_DATA_URI}
                alt="ASCIOM"
                className="h-7 sm:h-8 w-auto mx-auto object-contain opacity-95"
                draggable={false}
              />
              <p className="text-[13.5px] leading-relaxed text-slate-300/90 max-w-[340px] mx-auto">
                Transform images and videos into calibrated ASCII typography, phosphor light, halftone screens, and editable vector artwork.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
              <button
                type="button"
                data-testid="empty-import-image-btn"
                onClick={onImportImage}
                className="h-10 px-5 rounded-xl bg-[#5EA2FF] hover:bg-[#74B1FF] text-[#060A12] text-[13px] font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-[0_6px_22px_rgba(94,162,255,0.3)]"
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

            <div className="text-[11.5px] text-slate-400 space-y-1">
              <p>Drag &amp; drop PNG, JPG, WebP, GIF, SVG, MP4, or WebM anywhere</p>
              <p className="text-slate-500">or press Ctrl+V to paste an image from clipboard</p>
            </div>

            <div className="pt-4 border-t border-white/[0.07] space-y-2.5">
              <div className="text-[11px] font-medium text-slate-400 flex items-center justify-center gap-1.5">
                <Sparkles className="w-3 h-3 text-[#7DB8FF]" />
                <span>Quick studio samples</span>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                <button
                  type="button"
                  data-testid="sample-portrait-btn"
                  onClick={() => onLoadSample('portrait')}
                  className="h-7 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[11.5px] text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  Portrait
                </button>
                <button
                  type="button"
                  onClick={() => onLoadSample('arch')}
                  className="h-7 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[11.5px] text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  Architecture
                </button>
                <button
                  type="button"
                  onClick={() => onLoadSample('prism')}
                  className="h-7 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[11.5px] text-slate-300 hover:text-white transition-colors cursor-pointer"
                >
                  Chromatic
                </button>
                <button
                  type="button"
                  onClick={() => onLoadSample('demo_video')}
                  className="h-7 px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.09] border border-white/[0.08] text-[11.5px] text-slate-300 hover:text-white transition-colors cursor-pointer"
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
                    className="h-7 w-7 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    data-testid="video-play-btn"
                    onClick={onTogglePlay}
                    className="h-7 px-2.5 rounded-lg bg-[#5EA2FF] hover:bg-[#74B1FF] text-[#060A12] text-[11.5px] font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                    <span>{isPlaying ? 'Pause' : 'Play'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onStepFrame(1)}
                    title="Next Frame"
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
                <span>Viewing static image in Video Engine. Import a video or start the Demo Motion Loop.</span>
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
                    className="h-7 px-2.5 rounded-lg bg-[#5EA2FF] hover:bg-[#74B1FF] text-[#060A12] text-[11.5px] font-semibold cursor-pointer"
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
        <div className="absolute inset-3 z-30 rounded-xl bg-[#0D1320]/85 backdrop-blur-md border-2 border-dashed border-[#5EA2FF]/75 flex flex-col items-center justify-center gap-3 pointer-events-none">
          <div className="w-12 h-12 rounded-2xl bg-[#5EA2FF]/15 border border-[#5EA2FF]/40 flex items-center justify-center text-[#7DB8FF]">
            <Upload className="w-6 h-6" />
          </div>
          <div className="text-[15px] font-semibold text-white">Drop image or video to load</div>
          <div className="text-[12px] text-slate-400">PNG, JPG, WebP, GIF, SVG, MP4, WebM</div>
        </div>
      )}
    </section>
  );
};
