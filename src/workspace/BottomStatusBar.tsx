import React from 'react';
import { ClipboardCopy, Redo2, RotateCcw, Undo2 } from 'lucide-react';
import type { EngineId, GridMetrics, MediaInfo } from '../engine/types';
import { getEngineMetaById } from '../studio/engineFamilies';

export interface BottomStatusBarProps {
  activeEngine: EngineId;
  hasMedia: boolean;
  isProcessing: boolean;
  statusText: string;
  exportStatusText: string;
  metrics: GridMetrics;
  media: MediaInfo;
  zoom: number;
  isFitZoom: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onResetEngine: () => void;
  onZoomFit: () => void;
  onCopyAscii: () => void;
}

export const BottomStatusBar: React.FC<BottomStatusBarProps> = ({
  activeEngine,
  hasMedia,
  isProcessing,
  statusText,
  exportStatusText,
  metrics,
  media,
  zoom,
  isFitZoom,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onResetEngine,
  onZoomFit,
  onCopyAscii,
}) => {
  const { family, engine } = getEngineMetaById(activeEngine);

  return (
    <footer className="glass-bar h-[36px] shrink-0 border-t px-3 sm:px-4 hidden md:flex items-center justify-between gap-3 text-[11.5px] text-slate-400 select-none z-30">
      {/* Left: Active Engine & Processing Status */}
      <div className="flex items-center gap-2 min-w-0 truncate">
        <span className="text-slate-200 font-medium shrink-0">{engine.name}</span>
        <span aria-hidden="true" className="text-white/20">
          ·
        </span>
        <span className="hidden lg:inline text-slate-400 shrink-0">{family.label}</span>
        <span aria-hidden="true" className="hidden lg:inline text-white/20">
          ·
        </span>
        <span data-testid="status-text" className="truncate text-slate-400">
          {isProcessing ? 'Rendering…' : statusText}
        </span>
        {exportStatusText && (
          <>
            <span aria-hidden="true" className="text-white/20">
              ·
            </span>
            <span className="text-emerald-300/90 truncate">{exportStatusText}</span>
          </>
        )}
      </div>

      {/* Center: Dimensions, Grid Cells, Zoom */}
      {hasMedia && (
        <div className="flex items-center gap-2.5 font-mono-code text-[11px] text-slate-400 shrink-0">
          <span>
            {media.naturalWidth}×{media.naturalHeight}px
          </span>
          <span aria-hidden="true" className="text-white/20">
            ·
          </span>
          <span className="hidden lg:inline">
            {metrics.cols}×{metrics.rows} cells
          </span>
          <span aria-hidden="true" className="hidden lg:inline text-white/20">
            ·
          </span>
          <button
            type="button"
            onClick={onZoomFit}
            title="Reset zoom to Fit"
            className="text-slate-300 hover:text-white transition-colors cursor-pointer"
          >
            {isFitZoom ? 'Fit' : `${Math.round(zoom * 100)}%`}
          </button>
        </div>
      )}

      {/* Right: Compact Utility Actions */}
      <div className="flex items-center gap-1 shrink-0">
        <div className="flex lg:hidden items-center gap-0.5 mr-1">
          <button
            type="button"
            disabled={!canUndo}
            onClick={onUndo}
            aria-label="Undo"
            className="h-6 w-6 rounded-md flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 cursor-pointer"
          >
            <Undo2 className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            aria-label="Redo"
            className="h-6 w-6 rounded-md flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-30 cursor-pointer"
          >
            <Redo2 className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          disabled={!hasMedia}
          onClick={onCopyAscii}
          className="h-6 px-2 rounded-md text-slate-300 hover:text-white hover:bg-white/[0.07] disabled:opacity-30 disabled:pointer-events-none flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <ClipboardCopy className="w-3 h-3" />
          <span>Copy ASCII</span>
        </button>

        <button
          type="button"
          data-testid="reset-engine-btn"
          onClick={onResetEngine}
          className="h-6 px-2 rounded-md text-slate-300 hover:text-white hover:bg-white/[0.07] flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      </div>
    </footer>
  );
};
