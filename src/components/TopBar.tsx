import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ClipboardCopy,
  Download,
  Film,
  FolderOpen,
  Grid2X2,
  ImagePlus,
  Maximize2,
  Redo2,
  RotateCcw,
  Save,
  Sparkles,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ASCIOM_LOGO_DATA_URI } from '../assets/asciomAssets';
import type { ViewMode } from '../engine/types';

export interface TopBarProps {
  hasMedia: boolean;
  canUndo: boolean;
  canRedo: boolean;
  viewMode: ViewMode;
  checkerBg: boolean;
  onImportImage: () => void;
  onImportVideo: () => void;
  onLoadSample: (kind: 'portrait' | 'arch' | 'prism' | 'demo_video') => void;
  onOpenExport: () => void;
  onQuickExportSvg: () => void;
  onCopyAscii: () => void;
  onOpenSavePreset: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onResetEngine: () => void;
  onResetAll: () => void;
  onSetViewMode: (mode: ViewMode) => void;
  onToggleChecker: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onZoomFit: () => void;
  onToggleFullscreen: () => void;
}

type MenuKey = 'file' | 'edit' | 'view' | 'project' | null;

export const TopBar: React.FC<TopBarProps> = ({
  hasMedia,
  canUndo,
  canRedo,
  viewMode,
  checkerBg,
  onImportImage,
  onImportVideo,
  onLoadSample,
  onOpenExport,
  onQuickExportSvg,
  onCopyAscii,
  onOpenSavePreset,
  onUndo,
  onRedo,
  onResetEngine,
  onResetAll,
  onSetViewMode,
  onToggleChecker,
  onZoomIn,
  onZoomOut,
  onZoomFit,
  onToggleFullscreen,
}) => {
  const [openMenu, setOpenMenu] = useState<MenuKey>(null);
  const navRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handlePointerDown = (e: MouseEvent) => {
      if (navRef.current && !navRef.current.contains(e.target as Node)) {
        setOpenMenu(null);
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu(null);
    };
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const runAction = (fn: () => void) => {
    setOpenMenu(null);
    fn();
  };

  return (
    <header className="glass-bar h-[52px] shrink-0 border-b px-3 sm:px-4 flex items-center justify-between gap-2 relative z-40 select-none">
      {/* Left: Brand + Application Menus */}
      <div className="flex items-center gap-2 sm:gap-4 min-w-0" ref={navRef}>
        <div className="flex items-center gap-2.5 shrink-0 pr-1 sm:pr-2 border-r border-white/[0.08]">
          <img
            src={ASCIOM_LOGO_DATA_URI}
            alt="ASCIOM"
            className="h-[19px] sm:h-[21px] w-auto object-contain block opacity-95"
            draggable={false}
          />
        </div>

        <nav className="hidden md:flex items-center gap-0.5" aria-label="Application menus">
          {/* FILE MENU */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'file' ? null : 'file')}
              aria-expanded={openMenu === 'file'}
              className={`px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                openMenu === 'file'
                  ? 'bg-white/[0.1] text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              File
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {openMenu === 'file' && (
              <div className="glass-floating absolute left-0 top-full mt-1.5 w-60 rounded-xl p-1.5 z-50 text-[12.5px]">
                <MenuItem
                  icon={<ImagePlus className="w-3.5 h-3.5" />}
                  label="Import Image…"
                  shortcut="Ctrl+O"
                  onClick={() => runAction(onImportImage)}
                />
                <MenuItem
                  icon={<Film className="w-3.5 h-3.5" />}
                  label="Import Video…"
                  onClick={() => runAction(onImportVideo)}
                />
                <MenuDivider />
                <div className="px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-slate-400">
                  Studio Samples
                </div>
                <MenuItem
                  icon={<Sparkles className="w-3.5 h-3.5" />}
                  label="Studio Portrait"
                  onClick={() => runAction(() => onLoadSample('portrait'))}
                />
                <MenuItem
                  icon={<Sparkles className="w-3.5 h-3.5" />}
                  label="Brutalist Architecture"
                  onClick={() => runAction(() => onLoadSample('arch'))}
                />
                <MenuItem
                  icon={<Sparkles className="w-3.5 h-3.5" />}
                  label="Chromatic Prism"
                  onClick={() => runAction(() => onLoadSample('prism'))}
                />
                <MenuItem
                  icon={<Film className="w-3.5 h-3.5" />}
                  label="Demo Motion Loop"
                  onClick={() => runAction(() => onLoadSample('demo_video'))}
                />
                <MenuDivider />
                <MenuItem
                  icon={<Download className="w-3.5 h-3.5" />}
                  label="Export Studio Artwork…"
                  shortcut="Ctrl+E"
                  disabled={!hasMedia}
                  onClick={() => runAction(onOpenExport)}
                />
                <MenuItem
                  icon={<FolderOpen className="w-3.5 h-3.5" />}
                  label="Quick Export Vector SVG"
                  disabled={!hasMedia}
                  onClick={() => runAction(onQuickExportSvg)}
                />
              </div>
            )}
          </div>

          {/* EDIT MENU */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'edit' ? null : 'edit')}
              aria-expanded={openMenu === 'edit'}
              className={`px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                openMenu === 'edit'
                  ? 'bg-white/[0.1] text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              Edit
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {openMenu === 'edit' && (
              <div className="glass-floating absolute left-0 top-full mt-1.5 w-56 rounded-xl p-1.5 z-50 text-[12.5px]">
                <MenuItem
                  icon={<Undo2 className="w-3.5 h-3.5" />}
                  label="Undo"
                  shortcut="Ctrl+Z"
                  disabled={!canUndo}
                  onClick={() => runAction(onUndo)}
                />
                <MenuItem
                  icon={<Redo2 className="w-3.5 h-3.5" />}
                  label="Redo"
                  shortcut="Ctrl+Y"
                  disabled={!canRedo}
                  onClick={() => runAction(onRedo)}
                />
                <MenuDivider />
                <MenuItem
                  icon={<ClipboardCopy className="w-3.5 h-3.5" />}
                  label="Copy ASCII Text"
                  disabled={!hasMedia}
                  onClick={() => runAction(onCopyAscii)}
                />
                <MenuDivider />
                <MenuItem
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                  label="Reset Active Engine"
                  onClick={() => runAction(onResetEngine)}
                />
              </div>
            )}
          </div>

          {/* VIEW MENU */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'view' ? null : 'view')}
              aria-expanded={openMenu === 'view'}
              className={`px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                openMenu === 'view'
                  ? 'bg-white/[0.1] text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              View
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {openMenu === 'view' && (
              <div className="glass-floating absolute left-0 top-full mt-1.5 w-56 rounded-xl p-1.5 z-50 text-[12.5px]">
                <MenuItem
                  icon={viewMode === 'result' ? <Check className="w-3.5 h-3.5 text-[#5EA2FF]" /> : <span className="w-3.5" />}
                  label="Processed Result"
                  onClick={() => runAction(() => onSetViewMode('result'))}
                />
                <MenuItem
                  icon={viewMode === 'original' ? <Check className="w-3.5 h-3.5 text-[#5EA2FF]" /> : <span className="w-3.5" />}
                  label="Original Source"
                  onClick={() => runAction(() => onSetViewMode('original'))}
                />
                <MenuItem
                  icon={viewMode === 'split' ? <Check className="w-3.5 h-3.5 text-[#5EA2FF]" /> : <span className="w-3.5" />}
                  label="Before / After Compare"
                  onClick={() => runAction(() => onSetViewMode('split'))}
                />
                <MenuDivider />
                <MenuItem
                  icon={<Grid2X2 className="w-3.5 h-3.5" />}
                  label={checkerBg ? 'Hide Transparency Grid' : 'Show Transparency Grid'}
                  onClick={() => runAction(onToggleChecker)}
                />
                <MenuDivider />
                <MenuItem
                  icon={<ZoomIn className="w-3.5 h-3.5" />}
                  label="Zoom In"
                  shortcut="+"
                  disabled={!hasMedia}
                  onClick={() => runAction(onZoomIn)}
                />
                <MenuItem
                  icon={<ZoomOut className="w-3.5 h-3.5" />}
                  label="Zoom Out"
                  shortcut="−"
                  disabled={!hasMedia}
                  onClick={() => runAction(onZoomOut)}
                />
                <MenuItem
                  icon={<span className="w-3.5 text-center text-[10px] font-mono-code">1:1</span>}
                  label="Fit to Screen"
                  shortcut="0"
                  disabled={!hasMedia}
                  onClick={() => runAction(onZoomFit)}
                />
                <MenuItem
                  icon={<Maximize2 className="w-3.5 h-3.5" />}
                  label="Toggle Fullscreen"
                  onClick={() => runAction(onToggleFullscreen)}
                />
              </div>
            )}
          </div>

          {/* PROJECT MENU */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setOpenMenu(openMenu === 'project' ? null : 'project')}
              aria-expanded={openMenu === 'project'}
              className={`px-2.5 py-1.5 rounded-lg text-[12.5px] font-medium flex items-center gap-1 transition-colors cursor-pointer ${
                openMenu === 'project'
                  ? 'bg-white/[0.1] text-white'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
              }`}
            >
              Project
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {openMenu === 'project' && (
              <div className="glass-floating absolute left-0 top-full mt-1.5 w-56 rounded-xl p-1.5 z-50 text-[12.5px]">
                <MenuItem
                  icon={<Save className="w-3.5 h-3.5" />}
                  label="Save Current Preset…"
                  onClick={() => runAction(onOpenSavePreset)}
                />
                <MenuDivider />
                <MenuItem
                  icon={<RotateCcw className="w-3.5 h-3.5" />}
                  label="Reset All Workspace Settings"
                  onClick={() => runAction(onResetAll)}
                />
              </div>
            )}
          </div>
        </nav>
      </div>

      {/* Right: Prominent Always-Accessible Import & Export Actions */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          data-testid="import-image-btn"
          onClick={onImportImage}
          title="Import Image (PNG, JPG, WebP, GIF, SVG)"
          className="h-8 px-2.5 sm:px-3 rounded-lg bg-white/[0.08] hover:bg-white/[0.14] border border-white/[0.12] hover:border-white/[0.2] text-[12.5px] font-medium text-white flex items-center gap-1.5 transition-all cursor-pointer"
        >
          <ImagePlus className="w-3.5 h-3.5 text-[#5EA2FF]" />
          <span className="hidden xs:inline sm:inline">Import Image</span>
          <span className="sm:hidden">Image</span>
        </button>

        <button
          type="button"
          data-testid="import-video-btn"
          onClick={onImportVideo}
          title="Import Video (MP4, WebM, MOV)"
          className="h-8 px-2 sm:px-3 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.09] hover:border-white/[0.18] text-[12.5px] font-medium text-slate-200 hover:text-white flex items-center gap-1.5 transition-all cursor-pointer"
        >
          <Film className="w-3.5 h-3.5 text-slate-300" />
          <span className="hidden sm:inline">Import Video</span>
          <span className="sm:hidden">Video</span>
        </button>

        <button
          type="button"
          data-testid="open-export-btn"
          onClick={onOpenExport}
          disabled={!hasMedia}
          title={hasMedia ? 'Export Artwork (PNG, JPEG, WebP, SVG, GIF, WebM, MP4)' : 'Import an image or video first'}
          className="h-8 px-3 sm:px-3.5 rounded-lg bg-[#5EA2FF] hover:bg-[#74B1FF] disabled:bg-white/[0.06] disabled:text-slate-500 disabled:border-white/[0.06] border border-[#7DB8FF]/40 text-[#060A12] text-[12.5px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer disabled:cursor-not-allowed shadow-[0_2px_12px_rgba(94,162,255,0.28)] disabled:shadow-none"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};

interface MenuItemProps {
  icon: React.ReactNode;
  label: string;
  shortcut?: string;
  disabled?: boolean;
  onClick: () => void;
}

const MenuItem: React.FC<MenuItemProps> = ({ icon, label, shortcut, disabled, onClick }) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="w-full px-2.5 py-1.5 rounded-lg flex items-center justify-between gap-2 text-left text-slate-200 hover:bg-white/[0.09] hover:text-white disabled:opacity-40 disabled:pointer-events-none transition-colors cursor-pointer"
  >
    <span className="flex items-center gap-2 min-w-0 truncate">
      <span className="text-slate-400 shrink-0">{icon}</span>
      <span className="truncate">{label}</span>
    </span>
    {shortcut && <span className="text-[11px] font-mono-code text-slate-400 shrink-0">{shortcut}</span>}
  </button>
);

const MenuDivider: React.FC = () => <div className="my-1 h-px bg-white/[0.08]" />;
