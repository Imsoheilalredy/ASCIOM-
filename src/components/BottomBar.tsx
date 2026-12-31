import React from 'react';
import { ClipboardCopy, Download, FileCode2, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import type { GridMetrics, MediaInfo } from '../engine/types';

export interface BottomBarProps {
  hasMedia: boolean;
  canUndo: boolean;
  canRedo: boolean;
  statusText: string;
  metrics: GridMetrics;
  media: MediaInfo;
  zoom: number;
  isFitZoom: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onResetEngine: () => void;
  onZoomFit: () => void;
  onCopyAscii: () => void;
  onQuickExportSvg: () => void;
  onOpenExport: () => void;
}

export const BottomBar: React.FC<BottomBarProps> = ({
  hasMedia,
  canUndo,
  canRedo,
  statusText,
  metrics,
  media,
  zoom,
  isFitZoom,
  onUndo,
  onRedo,
  onResetEngine,
  onZoomFit,
  onCopyAscii,
  onQuickExportSvg,
  onOpenExport,
}) => {
  return (
    <footer className="glass-bar h-[44px] shrink-0 border-t px-3 sm:px-4 flex items-center justify-between gap-2 select-none z-30">
      {/* Left: Undo / Redo / Reset */}
      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          data-testid="undo-btn"
          disabled={!canUndo}
          onClick={onUndo}
          title="Undo (Ctrl+Z)"
          className="h-7 px-2 rounded-lg text-[12px] font-medium text-slate-200 hover:bg-white/[0.08] hover:text-white disabled:opacity-35 disabled:pointer-events-none flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Undo2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Undo</span>
        </button>

        <button
          type="button"
          data-testid="redo-btn"
          disabled={!canRedo}
          onClick={onRedo}
          title="Redo (Ctrl+Y)"
          className="h-7 px-2 rounded-lg text-[12px] font-medium text-slate-200 hover:bg-white/[0.08] hover:text-white disabled:opacity-35 disabled:pointer-events-none flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Redo2 className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Redo</span>
        </button>

        <div className="w-px h-4 bg-white/[0.1] mx-1" />

        <button
          type="button"
          data-testid="reset-engine-btn"
          onClick={onResetEngine}
          title="Reset current engine settings"
          className="h-7 px-2 rounded-lg text-[12px] font-medium text-slate-300 hover:bg-white/[0.08] hover:text-white flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Reset</span>
        </button>
      </div>

      {/* Center: Clean Processing Status & Canvas Metadata */}
      <div className="flex items-center gap-3 min-w-0 text-[11.5px] text-slate-400 truncate">
        <span className="truncate text-slate-300" data-testid="status-text">
          {statusText}
        </span>
        {hasMedia && (
          <>
            <span className="hidden md:inline text-white/15">•</span>
            <span className="hidden md:inline font-mono-code text-slate-400 shrink-0">
              {metrics.cols}×{metrics.rows} cells
            </span>
            <span className="hidden lg:inline text-white/15">•</span>
            <span className="hidden lg:inline font-mono-code text-slate-400 shrink-0">
              {media.naturalWidth}×{media.naturalHeight}px
            </span>
            <span className="hidden sm:inline text-white/15">•</span>
            <button
              type="button"
              onClick={onZoomFit}
              title="Reset zoom to Fit"
              className="hidden sm:inline font-mono-code text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
            >
              {isFitZoom ? 'Fit' : `${Math.round(zoom * 100)}%`}
            </button>
          </>
        )}
      </div>

      {/* Right: Copy Text / Quick SVG / Export */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={!hasMedia}
          onClick={onCopyAscii}
          title="Copy plain-text ASCII output to clipboard"
          className="hidden md:flex h-7 px-2.5 rounded-lg text-[12px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none items-center gap-1.5 transition-colors cursor-pointer"
        >
          <ClipboardCopy className="w-3.5 h-3.5" />
          <span>Copy Text</span>
        </button>

        <button
          type="button"
          disabled={!hasMedia}
          onClick={onQuickExportSvg}
          title="Quick export editable vector SVG"
          className="hidden sm:flex h-7 px-2.5 rounded-lg text-[12px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-35 disabled:pointer-events-none items-center gap-1.5 transition-colors cursor-pointer"
        >
          <FileCode2 className="w-3.5 h-3.5" />
          <span>SVG</span>
        </button>

        <button
          type="button"
          disabled={!hasMedia}
          onClick={onOpenExport}
          className="h-7 px-2.5 rounded-lg bg-white/[0.09] hover:bg-white/[0.15] border border-white/[0.12] text-[12px] font-medium text-white disabled:opacity-35 disabled:pointer-events-none flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <Download className="w-3.5 h-3.5 text-[#5EA2FF]" />
          <span>Export</span>
        </button>
      </div>
    </footer>
  );
};
