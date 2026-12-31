import type { EngineId, StudioState } from '../engine/types';

export interface SavedProject {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  engine: EngineId;
  mediaName: string;
  mediaType: 'image' | 'video';
  naturalWidth: number;
  naturalHeight: number;
  canvasWidth: number;
  canvasHeight: number;
  thumbnailDataUrl: string;
  sourceImageDataUrl: string | null;
  state: StudioState;
}

export function sanitizeProjectName(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, ' ');
  return trimmed.slice(0, 80) || 'Untitled Study';
}

export function buildDuplicateProjectName(existingName: string, allNames: string[]): string {
  const base = existingName.replace(/\s+\(Copy(?:\s+\d+)?\)$/i, '').trim() || 'Untitled Study';
  const nameSet = new Set(allNames.map((n) => n.toLowerCase()));
  const firstCandidate = `${base} (Copy)`;
  if (!nameSet.has(firstCandidate.toLowerCase())) {
    return firstCandidate;
  }
  let idx = 2;
  while (nameSet.has(`${base} (Copy ${idx})`.toLowerCase())) {
    idx += 1;
  }
  return `${base} (Copy ${idx})`;
}

export function sortProjectsByRecent(projects: SavedProject[]): SavedProject[] {
  return [...projects].sort((a, b) => b.updatedAt - a.updatedAt);
}

export function filterProjects(projects: SavedProject[], query: string): SavedProject[] {
  const sorted = sortProjectsByRecent(projects);
  const q = query.trim().toLowerCase();
  if (!q) return sorted;
  return sorted.filter(
    (p) =>
      p.name.toLowerCase().includes(q) ||
      p.engine.toLowerCase().includes(q) ||
      p.mediaName.toLowerCase().includes(q)
  );
}

export function formatRelativeTimestamp(timestampMs: number, nowMs = Date.now()): string {
  const diffSec = Math.max(0, Math.floor((nowMs - timestampMs) / 1000));
  if (diffSec < 45) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  const d = new Date(timestampMs);
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

export function serializeProjectBackup(project: SavedProject): string {
  return JSON.stringify(
    {
      format: 'asciom-project-v2',
      exportedAt: Date.now(),
      project,
    },
    null,
    2
  );
}

export function parseProjectBackup(rawJson: string): SavedProject | null {
  try {
    const parsed = JSON.parse(rawJson);
    const candidate = parsed?.project ?? parsed;
    if (
      !candidate ||
      typeof candidate.name !== 'string' ||
      typeof candidate.engine !== 'string' ||
      !candidate.state ||
      typeof candidate.state !== 'object'
    ) {
      return null;
    }
    const now = Date.now();
    return {
      id: typeof candidate.id === 'string' && candidate.id ? candidate.id : `proj_${now}`,
      name: sanitizeProjectName(candidate.name),
      createdAt: typeof candidate.createdAt === 'number' ? candidate.createdAt : now,
      updatedAt: now,
      engine: candidate.engine as EngineId,
      mediaName: typeof candidate.mediaName === 'string' ? candidate.mediaName : 'Imported Study',
      mediaType: candidate.mediaType === 'video' ? 'video' : 'image',
      naturalWidth: Number(candidate.naturalWidth) || 800,
      naturalHeight: Number(candidate.naturalHeight) || 600,
      canvasWidth: Number(candidate.canvasWidth) || 800,
      canvasHeight: Number(candidate.canvasHeight) || 600,
      thumbnailDataUrl: typeof candidate.thumbnailDataUrl === 'string' ? candidate.thumbnailDataUrl : '',
      sourceImageDataUrl:
        typeof candidate.sourceImageDataUrl === 'string' ? candidate.sourceImageDataUrl : null,
      state: candidate.state as StudioState,
    };
  } catch {
    return null;
  }
}
