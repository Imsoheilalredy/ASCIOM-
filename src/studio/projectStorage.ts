import { sortProjectsByRecent, type SavedProject } from './projectLogic';

const DB_NAME = 'asciom_hybrid_studio_db';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const FALLBACK_STORAGE_KEY = 'asciom_hybrid_projects_fallback_v2';

function openProjectDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function readFallbackProjects(): SavedProject[] {
  try {
    const raw = localStorage.getItem(FALLBACK_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? sortProjectsByRecent(parsed) : [];
  } catch {
    return [];
  }
}

function writeFallbackProjects(projects: SavedProject[]): void {
  try {
    // Keep lightweight fallback if IndexedDB isn't available
    localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(projects.slice(0, 12)));
  } catch {
    try {
      // Strip source images only if localStorage quota overflows
      const compact = projects.slice(0, 8).map((p) => ({ ...p, sourceImageDataUrl: null }));
      localStorage.setItem(FALLBACK_STORAGE_KEY, JSON.stringify(compact));
    } catch {
      // ignore storage quota errors
    }
  }
}

export async function listSavedProjects(): Promise<SavedProject[]> {
  const db = await openProjectDb();
  if (!db) return readFallbackProjects();

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const list = Array.isArray(req.result) ? (req.result as SavedProject[]) : [];
        resolve(sortProjectsByRecent(list));
      };
      req.onerror = () => resolve(readFallbackProjects());
    } catch {
      resolve(readFallbackProjects());
    }
  });
}

export async function upsertSavedProject(project: SavedProject): Promise<void> {
  const db = await openProjectDb();
  if (!db) {
    const existing = readFallbackProjects().filter((p) => p.id !== project.id);
    writeFallbackProjects([project, ...existing]);
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(project);
      tx.oncomplete = () => resolve();
      tx.onerror = () => {
        const existing = readFallbackProjects().filter((p) => p.id !== project.id);
        writeFallbackProjects([project, ...existing]);
        resolve();
      };
    } catch {
      const existing = readFallbackProjects().filter((p) => p.id !== project.id);
      writeFallbackProjects([project, ...existing]);
      resolve();
    }
  });
}

export async function deleteSavedProject(projectId: string): Promise<void> {
  const db = await openProjectDb();
  if (!db) {
    const remaining = readFallbackProjects().filter((p) => p.id !== projectId);
    writeFallbackProjects(remaining);
    return;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(projectId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export function captureCanvasThumbnail(
  canvas: HTMLCanvasElement,
  maxWidth = 480,
  quality = 0.84
): string {
  const w = canvas.width;
  const h = canvas.height;
  if (w === 0 || h === 0) return '';
  const scale = Math.min(1, maxWidth / w);
  const tw = Math.max(32, Math.round(w * scale));
  const th = Math.max(32, Math.round(h * scale));
  const tmp = document.createElement('canvas');
  tmp.width = tw;
  tmp.height = th;
  const ctx = tmp.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(canvas, 0, 0, tw, th);
  return tmp.toDataURL('image/jpeg', quality);
}
