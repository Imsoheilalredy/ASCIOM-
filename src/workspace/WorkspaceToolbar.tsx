import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Download,
  Film,
  FolderPlus,
  ImagePlus,
  Pencil,
  Redo2,
  Save,
  Undo2,
} from 'lucide-react';
import { ASCIOM_LOGO_DATA_URI } from '../assets/asciomAssets';

export type WorkspaceEnv = 'studio' | 'explore' | 'projects';

export interface WorkspaceToolbarProps {
  activeEnv: WorkspaceEnv;
  projectName: string;
  isProjectDirty: boolean;
  hasMedia: boolean;
  canUndo: boolean;
  canRedo: boolean;
  projectCount: number;
  onChangeEnv: (env: WorkspaceEnv) => void;
  onRenameProject: (name: string) => void;
  onSaveProject: () => void;
  onNewProject: () => void;
  onImportImage: () => void;
  onImportVideo: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenExport: () => void;
}

export const WorkspaceToolbar: React.FC<WorkspaceToolbarProps> = ({
  activeEnv,
  projectName,
  isProjectDirty,
  hasMedia,
  canUndo,
  canRedo,
  projectCount,
  onChangeEnv,
  onRenameProject,
  onSaveProject,
  onNewProject,
  onImportImage,
  onImportVideo,
  onUndo,
  onRedo,
  onOpenExport,
}) => {
  const [editingName, setEditingName] = useState(false);
  const [draftName, setDraftName] = useState(projectName);
  const [importMenuOpen, setImportMenuOpen] = useState(false);
  const importMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraftName(projectName);
  }, [projectName]);

  useEffect(() => {
    const onPointer = (e: MouseEvent) => {
      if (importMenuRef.current && !importMenuRef.current.contains(e.target as Node)) {
        setImportMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setImportMenuOpen(false);
        setEditingName(false);
      }
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const commitName = () => {
    setEditingName(false);
    const trimmed = draftName.trim();
    if (trimmed && trimmed !== projectName) {
      onRenameProject(trimmed);
    } else {
      setDraftName(projectName);
    }
  };

  return (
    <header className="glass-bar h-[52px] shrink-0 border-b px-3 sm:px-4 flex items-center justify-between gap-3 relative z-40 select-none">
      {/* ZONE 1: Brand Identity + Inline Project Title */}
      <div className="flex items-center gap-3 min-w-0 shrink-0">
        <button
          type="button"
          onClick={() => onChangeEnv('studio')}
          aria-label="ASCIOM Studio Home"
          className="flex items-center shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#6EA8FE]/60 rounded-md"
        >
          <img
            src={ASCIOM_LOGO_DATA_URI}
            alt="ASCIOM"
            className="h-[19px] sm:h-[21px] w-auto object-contain block opacity-95"
            draggable={false}
          />
        </button>

        <div className="hidden lg:flex items-center gap-2 pl-3 border-l border-white/[0.08] min-w-0">
          {editingName ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commitName();
              }}
              className="flex items-center gap-1"
            >
              <input
                type="text"
                aria-label="Project name"
                autoFocus
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                onBlur={commitName}
                className="h-7 w-40 px-2 rounded-md bg-white/[0.08] border border-[#6EA8FE]/60 text-[12.5px] font-medium text-white focus:outline-none"
              />
              <button
                type="submit"
                aria-label="Confirm project name"
                className="h-7 w-7 rounded-md bg-[#6EA8FE]/20 text-[#9AC6FF] flex items-center justify-center cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
              </button>
            </form>
          ) : (
            <button
              type="button"
              data-testid="project-name-btn"
              onClick={() => setEditingName(true)}
              title="Click to rename current project"
              className="group h-7 px-2 rounded-md hover:bg-white/[0.06] flex items-center gap-1.5 text-left transition-colors cursor-pointer max-w-[190px]"
            >
              <span className="text-[12.5px] font-medium text-slate-200 group-hover:text-white truncate">
                {projectName}
              </span>
              <Pencil className="w-3 h-3 text-slate-500 opacity-0 group-hover:opacity-100 transition-opacity shrink-0" />
            </button>
          )}
          {hasMedia && (
            <span className="hidden xl:inline text-[11px] text-slate-500 whitespace-nowrap">
              {isProjectDirty ? 'Modified' : 'Saved'}
            </span>
          )}
        </div>
      </div>

      {/* ZONE 2: Primary Environment Navigation (Clean Editorial Typography) */}
      <nav
        aria-label="Workspace Environments"
        className="hidden md:flex items-center gap-6 h-full shrink-0"
      >
        {(
          [
            { id: 'studio', label: 'Studio' },
            { id: 'explore', label: 'Explore' },
            { id: 'projects', label: projectCount > 0 ? `Projects (${projectCount})` : 'Projects' },
          ] as { id: WorkspaceEnv; label: string }[]
        ).map((item) => {
          const active = activeEnv === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`nav-env-${item.id}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => onChangeEnv(item.id)}
              className={`relative h-full px-1 flex items-center text-[13px] font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.label}
              {active && (
                <span className="absolute bottom-0 inset-x-0 h-[2px] bg-[#6EA8FE] rounded-full" />
              )}
            </button>
          );
        })}
      </nav>

      {/* ZONE 3: Creative Actions (Undo/Redo, Import, Save, Export) */}
      <div className="flex items-center gap-1.5 shrink-0">
        {activeEnv === 'studio' && (
          <div className="hidden lg:flex items-center gap-0.5 pr-1.5 mr-0.5 border-r border-white/[0.08]">
            <button
              type="button"
              data-testid="undo-btn"
              disabled={!canUndo}
              onClick={onUndo}
              title="Undo (Ctrl+Z)"
              aria-label="Undo"
              className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.07] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              data-testid="redo-btn"
              disabled={!canRedo}
              onClick={onRedo}
              title="Redo (Ctrl+Y)"
              aria-label="Redo"
              className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-300 hover:text-white hover:bg-white/[0.07] disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Import Menu / Direct Button */}
        <div className="relative" ref={importMenuRef}>
          <button
            type="button"
            data-testid="import-menu-btn"
            onClick={() => setImportMenuOpen((o) => !o)}
            aria-expanded={importMenuOpen}
            className="h-8 px-2.5 sm:px-3 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[12.5px] font-medium text-slate-100 flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
          >
            <ImagePlus className="w-3.5 h-3.5 text-[#7DB8FF]" />
            <span>Import</span>
            <ChevronDown className="w-3 h-3 text-slate-400" />
          </button>

          {importMenuOpen && (
            <div className="glass-floating absolute right-0 top-full mt-1.5 w-52 rounded-xl p-1.5 z-50 text-[12.5px]">
              <button
                type="button"
                data-testid="import-image-btn"
                onClick={() => {
                  setImportMenuOpen(false);
                  onImportImage();
                }}
                className="w-full px-2.5 py-2 rounded-lg flex items-center justify-between text-slate-200 hover:bg-white/[0.09] hover:text-white transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <ImagePlus className="w-3.5 h-3.5 text-[#7DB8FF]" />
                  <span>Import Image…</span>
                </span>
                <span className="text-[10.5px] font-mono-code text-slate-400">Ctrl+O</span>
              </button>
              <button
                type="button"
                data-testid="import-video-btn"
                onClick={() => {
                  setImportMenuOpen(false);
                  onImportVideo();
                }}
                className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 text-slate-200 hover:bg-white/[0.09] hover:text-white transition-colors cursor-pointer"
              >
                <Film className="w-3.5 h-3.5 text-slate-300" />
                <span>Import Video…</span>
              </button>
              <div className="my-1 h-px bg-white/[0.08]" />
              <button
                type="button"
                onClick={() => {
                  setImportMenuOpen(false);
                  onNewProject();
                }}
                className="w-full px-2.5 py-2 rounded-lg flex items-center gap-2 text-slate-300 hover:bg-white/[0.09] hover:text-white transition-colors cursor-pointer"
              >
                <FolderPlus className="w-3.5 h-3.5 text-slate-400" />
                <span>New Blank Project</span>
              </button>
            </div>
          )}
        </div>

        {/* Save Project */}
        <button
          type="button"
          data-testid="save-project-btn"
          disabled={!hasMedia}
          onClick={onSaveProject}
          title={hasMedia ? 'Save project to local library (Ctrl+S)' : 'Import media to save project'}
          className="h-8 px-2.5 sm:px-3 rounded-lg bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.09] disabled:opacity-35 disabled:pointer-events-none text-[12.5px] font-medium text-slate-200 hover:text-white flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
        >
          <Save className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">Save</span>
        </button>

        {/* Primary Export CTA */}
        <button
          type="button"
          data-testid="open-export-btn"
          disabled={!hasMedia}
          onClick={onOpenExport}
          title={hasMedia ? 'Export artwork (Ctrl+E)' : 'Import an image or video first'}
          className="h-8 px-3 sm:px-3.5 rounded-lg bg-[#6EA8FE] hover:bg-[#82B5FF] disabled:bg-white/[0.06] disabled:text-slate-500 disabled:border-white/[0.06] border border-[#96C2FF]/40 text-[#070B13] text-[12.5px] font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-all cursor-pointer disabled:cursor-not-allowed shadow-[0_2px_12px_rgba(110,168,254,0.24)] disabled:shadow-none"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export</span>
        </button>
      </div>
    </header>
  );
};
