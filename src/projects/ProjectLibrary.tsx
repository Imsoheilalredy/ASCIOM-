import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  FolderOpen,
  FolderPlus,
  Pencil,
  Save,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { getEngineMetaById } from '../studio/engineFamilies';
import {
  filterProjects,
  formatRelativeTimestamp,
  sortProjectsByRecent,
  type SavedProject,
} from '../studio/projectLogic';

export interface ProjectLibraryProps {
  projects: SavedProject[];
  currentProjectId: string | null;
  hasMedia: boolean;
  onOpenProject: (project: SavedProject) => void;
  onSaveCurrentProject: () => void;
  onNewBlankProject: () => void;
  onRenameProject: (projectId: string, newName: string) => void;
  onDuplicateProject: (projectId: string) => void;
  onDeleteProject: (projectId: string) => void;
  onExportProjectJson: (project: SavedProject) => void;
  onImportProjectJson: (file: File) => void;
  onGoToStudio: () => void;
  onGoToExplore: () => void;
}

export const ProjectLibrary: React.FC<ProjectLibraryProps> = ({
  projects,
  currentProjectId,
  hasMedia,
  onOpenProject,
  onSaveCurrentProject,
  onNewBlankProject,
  onRenameProject,
  onDuplicateProject,
  onDeleteProject,
  onExportProjectJson,
  onImportProjectJson,
  onGoToStudio,
  onGoToExplore,
}) => {
  const [query, setQuery] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => filterProjects(projects, query), [projects, query]);
  const recentProjects = useMemo(() => sortProjectsByRecent(projects).slice(0, 3), [projects]);

  const startRename = (p: SavedProject) => {
    setEditingId(p.id);
    setDraftName(p.name);
    setConfirmDeleteId(null);
  };

  const commitRename = (projectId: string) => {
    const trimmed = draftName.trim();
    if (trimmed) {
      onRenameProject(projectId, trimmed);
    }
    setEditingId(null);
  };

  const renderCard = (project: SavedProject, compact = false) => {
    const { engine } = getEngineMetaById(project.engine);
    const isCurrent = project.id === currentProjectId;
    const isEditing = editingId === project.id;
    const isConfirmingDelete = confirmDeleteId === project.id;

    return (
      <article
        key={`${compact ? 'recent-' : ''}${project.id}`}
        data-testid={compact ? `recent-project-${project.id}` : `project-card-${project.id}`}
        className={`glass-panel rounded-2xl overflow-hidden flex flex-col transition-all hover:border-white/[0.18] ${
          isCurrent ? 'ring-1 ring-[#6EA8FE]/45' : ''
        }`}
      >
        <button
          type="button"
          onClick={() => onOpenProject(project)}
          className="relative aspect-[4/3] w-full bg-[#06070A] overflow-hidden block text-left cursor-pointer group"
        >
          {project.thumbnailDataUrl ? (
            <img
              src={project.thumbnailDataUrl}
              alt={project.name}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-slate-600">
              <FolderOpen className="w-7 h-7" />
            </div>
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-end p-2.5">
            <span className="glass-floating px-2.5 py-1 rounded-lg text-[11px] font-medium text-white">
              Open in Studio
            </span>
          </div>
        </button>

        <div className="p-4 flex-1 flex flex-col justify-between gap-3.5">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-2 text-[11.5px] text-slate-400">
              <span className="truncate">
                <span className="text-[#87BAFF] font-medium">{engine.name}</span>
                <span aria-hidden="true" className="mx-1.5 text-white/20">
                  ·
                </span>
                <span className="font-mono-code">
                  {project.naturalWidth}×{project.naturalHeight}
                </span>
              </span>
              <span className="shrink-0 text-slate-500">
                {formatRelativeTimestamp(project.updatedAt)}
              </span>
            </div>

            {isEditing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitRename(project.id);
                }}
                className="flex items-center gap-1.5 pt-0.5"
              >
                <input
                  type="text"
                  aria-label="Rename project"
                  autoFocus
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setEditingId(null);
                  }}
                  className="flex-1 min-w-0 h-8 px-2.5 rounded-lg bg-white/[0.07] border border-[#6EA8FE]/65 text-[13px] text-white focus:outline-none"
                />
                <button
                  type="submit"
                  aria-label="Save name"
                  className="h-8 w-8 rounded-lg bg-[#6EA8FE]/20 text-[#9AC6FF] flex items-center justify-center cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  aria-label="Cancel rename"
                  onClick={() => setEditingId(null)}
                  className="h-8 w-8 rounded-lg bg-white/[0.06] text-slate-300 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </form>
            ) : (
              <div className="flex items-baseline justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-white truncate">{project.name}</h3>
                {isCurrent && (
                  <span className="text-[11px] font-medium text-[#7DB8FF] shrink-0">Active</span>
                )}
              </div>
            )}
          </div>

          {/* Actions Row */}
          {isConfirmingDelete ? (
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/[0.07]">
              <span className="text-[12px] text-rose-300">Delete project?</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="h-7 px-2.5 rounded-lg bg-white/[0.06] hover:bg-white/[0.11] text-[11.5px] text-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  data-testid={`confirm-delete-project-${project.id}`}
                  onClick={() => {
                    setConfirmDeleteId(null);
                    onDeleteProject(project.id);
                  }}
                  className="h-7 px-2.5 rounded-lg bg-rose-500/85 hover:bg-rose-500 text-[11.5px] font-semibold text-white cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-1.5 pt-2 border-t border-white/[0.06]">
              <button
                type="button"
                data-testid={`open-project-${project.id}`}
                onClick={() => onOpenProject(project)}
                className="h-8 px-3.5 rounded-lg bg-white/[0.08] hover:bg-[#6EA8FE] border border-white/[0.1] hover:border-[#6EA8FE] text-slate-100 hover:text-[#070B13] text-[12px] font-medium transition-colors cursor-pointer"
              >
                Open
              </button>

              <div className="flex items-center gap-0.5">
                <button
                  type="button"
                  data-testid={`rename-project-${project.id}`}
                  onClick={() => startRename(project)}
                  title="Rename project"
                  aria-label={`Rename ${project.name}`}
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <Pencil className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid={`duplicate-project-${project.id}`}
                  onClick={() => onDuplicateProject(project.id)}
                  title="Duplicate project"
                  aria-label={`Duplicate ${project.name}`}
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid={`export-project-${project.id}`}
                  onClick={() => onExportProjectJson(project)}
                  title="Download JSON backup"
                  aria-label={`Download JSON backup for ${project.name}`}
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  data-testid={`delete-project-${project.id}`}
                  onClick={() => setConfirmDeleteId(project.id)}
                  title="Delete project"
                  aria-label={`Delete ${project.name}`}
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </article>
    );
  };

  return (
    <div
      data-testid="projects-environment"
      className="flex-1 min-h-0 overflow-y-auto px-4 sm:px-6 lg:px-8 py-6 pb-20 md:pb-8"
    >
      <input
        ref={importInputRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onImportProjectJson(file);
          e.target.value = '';
        }}
      />

      <div className="max-w-[1440px] mx-auto space-y-7">
        {/* Header & Primary Controls */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-[600px]">
            <h1 className="text-[22px] sm:text-[26px] font-semibold tracking-tight text-white">
              Projects
            </h1>
            <p className="text-[13.5px] text-slate-400 leading-relaxed">
              Your studies are saved locally with full engine parameters, thumbnails, and source media so you can resume any creative direction instantly.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {projects.length > 0 && (
              <div className="relative flex-1 sm:flex-initial sm:w-56">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  data-testid="projects-search-input"
                  aria-label="Search saved projects"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Filter projects…"
                  className="w-full h-9 pl-9 pr-3 rounded-xl bg-white/[0.04] border border-white/[0.09] text-[12.5px] text-white placeholder:text-slate-500 focus:border-[#6EA8FE]/65 focus:outline-none"
                />
              </div>
            )}

            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="h-9 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.09] text-[12.5px] font-medium text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-slate-400" />
              <span>Import Backup</span>
            </button>

            <button
              type="button"
              onClick={onNewBlankProject}
              className="h-9 px-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.11] border border-white/[0.09] text-[12.5px] font-medium text-slate-200 flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <FolderPlus className="w-3.5 h-3.5 text-slate-400" />
              <span>New Project</span>
            </button>

            <button
              type="button"
              data-testid="projects-save-current-btn"
              disabled={!hasMedia}
              onClick={onSaveCurrentProject}
              className="h-9 px-3.5 rounded-xl bg-[#6EA8FE] hover:bg-[#82B5FF] disabled:bg-white/[0.06] disabled:text-slate-500 text-[#070B13] text-[12.5px] font-semibold flex items-center gap-1.5 transition-all cursor-pointer disabled:cursor-not-allowed shadow-[0_3px_14px_rgba(110,168,254,0.24)] disabled:shadow-none"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Current</span>
            </button>
          </div>
        </div>

        {/* Empty State */}
        {projects.length === 0 ? (
          <div
            data-testid="projects-empty-state"
            className="glass-panel rounded-2xl p-8 sm:p-12 text-center max-w-[560px] mx-auto space-y-5"
          >
            <div className="w-12 h-12 rounded-2xl bg-white/[0.05] border border-white/[0.1] mx-auto flex items-center justify-center text-[#7DB8FF]">
              <FolderOpen className="w-6 h-6" />
            </div>
            <div className="space-y-2">
              <h2 className="text-[17px] font-semibold text-white">No saved projects yet</h2>
              <p className="text-[13px] text-slate-400 leading-relaxed">
                {hasMedia
                  ? 'Save your active Studio artwork to store its image, engine configuration, and preview thumbnail in your local library.'
                  : 'Import an image in Studio or pick a visual style in Explore, then click Save to build your creative project library.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              {hasMedia ? (
                <button
                  type="button"
                  onClick={onSaveCurrentProject}
                  className="h-10 px-5 rounded-xl bg-[#6EA8FE] hover:bg-[#82B5FF] text-[#070B13] text-[13px] font-semibold flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4" />
                  <span>Save Active Artwork</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onGoToStudio}
                  className="h-10 px-5 rounded-xl bg-[#6EA8FE] hover:bg-[#82B5FF] text-[#070B13] text-[13px] font-semibold cursor-pointer"
                >
                  Open Studio
                </button>
              )}
              <button
                type="button"
                onClick={onGoToExplore}
                className="h-10 px-4 rounded-xl bg-white/[0.06] hover:bg-white/[0.11] border border-white/[0.09] text-slate-200 text-[13px] font-medium flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-4 h-4 text-[#7DB8FF]" />
                <span>Explore Styles</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="space-y-8">
            {/* Recent Strip (only when not filtering and > 3 projects so we don't duplicate a small list) */}
            {!query.trim() && projects.length > 3 && (
              <section aria-label="Recent Projects" className="space-y-3.5">
                <div className="flex items-baseline justify-between">
                  <h2 className="text-[14px] font-semibold text-slate-200">Recent</h2>
                  <span className="text-[12px] text-slate-500">Last modified</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                  {recentProjects.map((p) => renderCard(p, true))}
                </div>
              </section>
            )}

            {/* Saved Library Grid */}
            <section aria-label="Saved Projects" className="space-y-3.5">
              <div className="flex items-baseline justify-between">
                <h2 className="text-[14px] font-semibold text-slate-200">
                  {query.trim() ? `Matching Projects (${filtered.length})` : `Saved Projects (${projects.length})`}
                </h2>
                <span className="text-[12px] text-slate-500">Stored locally in browser</span>
              </div>

              {filtered.length === 0 ? (
                <div className="glass-panel rounded-2xl p-8 text-center text-[13.5px] text-slate-400">
                  No saved projects match &ldquo;{query}&rdquo;.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                  {filtered.map((p) => renderCard(p, false))}
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
};
