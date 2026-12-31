import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Compass,
  FolderOpen,
  Info,
  Layers,
  Sliders,
  Sparkles,
  X,
} from 'lucide-react';
import { SAMPLE_PORTRAIT_DATA_URI } from './assets/asciomAssets';
import { ExportModal } from './components/ExportModal';
import { PresetModal } from './components/PresetModal';
import {
  clamp,
  computeFitCanvasDimensions,
  createHistory,
  pushHistoryState,
  redoHistory,
  undoHistory,
  validateMediaFile,
  type HistoryManager,
} from './engine/colorUtils';
import {
  BUILTIN_PRESETS,
  createDefaultStudioState,
  drawDemoMotionFrame,
  generateProceduralSampleDataUrl,
} from './engine/defaults';
import { encodeAnimatedGIF } from './engine/gifEncoder';
import {
  createRenderScratch,
  detectSubjectToMask,
  extractDominantPalette,
  magicWandFillMask,
  modifyMaskCanvas,
  renderStudioFrame,
  type RenderContextScratch,
} from './engine/renderPipeline';
import { serializeVectorSVG } from './engine/svgSerializer';
import { exportStudioVideo } from './engine/videoExporter';
import type {
  CustomPreset,
  EngineId,
  ExportConfig,
  GridMetrics,
  MediaInfo,
  StudioState,
  ViewMode,
} from './engine/types';
import { ExploreGallery } from './explore/ExploreGallery';
import { ProjectLibrary } from './projects/ProjectLibrary';
import { getEngineMetaById } from './studio/engineFamilies';
import { EXPLORE_PRESETS, type ExplorePresetDef } from './studio/exploreCatalog';
import {
  buildDuplicateProjectName,
  parseProjectBackup,
  sanitizeProjectName,
  serializeProjectBackup,
  sortProjectsByRecent,
  type SavedProject,
} from './studio/projectLogic';
import {
  captureCanvasThumbnail,
  deleteSavedProject,
  listSavedProjects,
  upsertSavedProject,
} from './studio/projectStorage';
import { BottomStatusBar } from './workspace/BottomStatusBar';
import { EngineNavigator } from './workspace/EngineNavigator';
import { PreviewWorkspace, type StageBackdrop } from './workspace/PreviewWorkspace';
import { PropertiesInspector } from './workspace/PropertiesInspector';
import { WorkspaceToolbar, type WorkspaceEnv } from './workspace/WorkspaceToolbar';

const CUSTOM_PRESETS_STORAGE_KEY = 'asciom_studio_custom_presets_v1';
const BACKDROP_ORDER: StageBackdrop[] = ['void', 'graphite', 'paper', 'checker'];

interface ToastNotice {
  id: number;
  kind: 'info' | 'success' | 'error';
  message: string;
}

function loadSavedCustomPresets(): CustomPreset[] {
  try {
    const raw = localStorage.getItem(CUSTOM_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function downloadBlob(blob: Blob, filename: string) {
  if (!blob || blob.size === 0) {
    throw new Error(`Export produced an empty file (${filename}).`);
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  // Mobile Chrome DownloadManager reads blob URLs asynchronously; keep alive for 60s
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

function detectRecorderSupport(): { mp4: boolean; webm: boolean } {
  if (typeof window === 'undefined' || typeof MediaRecorder === 'undefined') {
    return { mp4: false, webm: false };
  }
  const mp4 =
    MediaRecorder.isTypeSupported('video/mp4;codecs=avc1') ||
    MediaRecorder.isTypeSupported('video/mp4');
  const webm =
    MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ||
    MediaRecorder.isTypeSupported('video/webm;codecs=vp8') ||
    MediaRecorder.isTypeSupported('video/webm');
  return { mp4, webm };
}

export default function App() {
  const initialStateRef = useRef<StudioState>(createDefaultStudioState());
  const [state, setState] = useState<StudioState>(() => initialStateRef.current);
  const stateRef = useRef<StudioState>(state);
  stateRef.current = state;

  const [history, setHistory] = useState<HistoryManager<StudioState>>(() =>
    createHistory(initialStateRef.current, 60)
  );

  // Connected Hybrid Studio environments
  const [activeEnv, setActiveEnv] = useState<WorkspaceEnv>('studio');
  const [drawerTab, setDrawerTab] = useState<'engines' | 'properties'>('properties');
  const [backdrop, setBackdrop] = useState<StageBackdrop>('void');

  // Local Project Management state
  const [savedProjects, setSavedProjects] = useState<SavedProject[]>([]);
  const [currentProjectId, setCurrentProjectId] = useState<string | null>(null);
  const [projectName, setProjectName] = useState<string>('Untitled Study');
  const [isProjectDirty, setIsProjectDirty] = useState<boolean>(false);

  const [media, setMedia] = useState<MediaInfo>({
    loaded: false,
    type: 'image',
    name: '',
    naturalWidth: 0,
    naturalHeight: 0,
    canvasWidth: 800,
    canvasHeight: 600,
  });
  const mediaRef = useRef<MediaInfo>(media);
  mediaRef.current = media;
  const [studioMediaVersion, setStudioMediaVersion] = useState<number>(0);

  const [metrics, setMetrics] = useState<GridMetrics>({ cols: 0, rows: 0, renderMs: 0 });
  const [statusText, setStatusText] = useState<string>('Ready');
  const [exportStatusText, setExportStatusText] = useState<string>('');
  const [isProcessing, setIsProcessing] = useState<boolean>(false);
  const [zoom, setZoom] = useState<number>(1);
  const [isFitZoom, setIsFitZoom] = useState<boolean>(true);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  // Video playback state
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const isPlayingRef = useRef<boolean>(false);
  isPlayingRef.current = isPlaying;
  const [videoCurrentTime, setVideoCurrentTime] = useState<number>(0);
  const [videoDuration, setVideoDuration] = useState<number>(0);
  const [trimIn, setTrimIn] = useState<number>(0);
  const [trimOut, setTrimOut] = useState<number>(0);
  const [isDemoVideo, setIsDemoVideo] = useState<boolean>(false);
  const isDemoVideoRef = useRef<boolean>(false);
  isDemoVideoRef.current = isDemoVideo;
  const demoTimeRef = useRef<number>(0);

  // Modals & Presets
  const [exportModalOpen, setExportModalOpen] = useState<boolean>(false);
  const [presetModalOpen, setPresetModalOpen] = useState<boolean>(false);
  const [customPresets, setCustomPresets] = useState<CustomPreset[]>(() => loadSavedCustomPresets());
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [isExporting, setIsExporting] = useState<boolean>(false);
  const [exportProgress, setExportProgress] = useState<number>(0);
  const [exportMessage, setExportMessage] = useState<string>('');
  const exportAbortRef = useRef<AbortController | null>(null);
  const [toast, setToast] = useState<ToastNotice | null>(null);

  const recorderSupport = useRef(detectRecorderSupport()).current;

  // Refs for canvases, media, and inputs
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const stageContainerRef = useRef<HTMLDivElement>(null);
  const outputCanvasRef = useRef<HTMLCanvasElement>(null);
  const originalCanvasRef = useRef<HTMLCanvasElement>(null);
  const overlayCanvasRef = useRef<HTMLCanvasElement>(null);

  const srcCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const maskCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchRef = useRef<RenderContextScratch | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const videoObjectUrlRef = useRef<string | null>(null);
  const videoFileRef = useRef<File | null>(null);
  const hasCustomMaskRef = useRef<boolean>(false);
  const lastAsciiTextRef = useRef<string>('');
  const dragCounterRef = useRef<number>(0);
  const toastTimerRef = useRef<number | null>(null);

  // Mask drawing pointer state & Undo/Redo history
  const maskDrawRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    points: { x: number; y: number }[];
    preStrokeSnapshot: { data: ImageData; hasCustomMask: boolean } | null;
  }>({
    active: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    points: [],
    preStrokeSnapshot: null,
  });
  const maskUndoStackRef = useRef<{ data: ImageData; hasCustomMask: boolean }[]>([]);
  const maskRedoStackRef = useRef<{ data: ImageData; hasCustomMask: boolean }[]>([]);
  const [canUndoMask, setCanUndoMask] = useState<boolean>(false);
  const [canRedoMask, setCanRedoMask] = useState<boolean>(false);
  const [isMaskDrawing, setIsMaskDrawing] = useState<boolean>(false);
  const polygonPointsRef = useRef<{ x: number; y: number }[]>([]);
  const [polygonPointCount, setPolygonPointCount] = useState<number>(0);
  const maskRenderRafRef = useRef<number | null>(null);

  const syncMaskHistoryFlags = useCallback(() => {
    setCanUndoMask(maskUndoStackRef.current.length > 0);
    setCanRedoMask(maskRedoStackRef.current.length > 0);
  }, []);

  const captureMaskSnapshot = useCallback((): { data: ImageData; hasCustomMask: boolean } | null => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas || maskCanvas.width === 0 || maskCanvas.height === 0) return null;
    const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (!mctx) return null;
    return {
      data: mctx.getImageData(0, 0, maskCanvas.width, maskCanvas.height),
      hasCustomMask: hasCustomMaskRef.current,
    };
  }, []);

  const pushMaskSnapshot = useCallback(
    (snap?: { data: ImageData; hasCustomMask: boolean } | null) => {
      const s = snap ?? captureMaskSnapshot();
      if (!s) return;
      maskUndoStackRef.current.push(s);
      if (maskUndoStackRef.current.length > 25) {
        maskUndoStackRef.current.shift();
      }
      maskRedoStackRef.current = [];
      syncMaskHistoryFlags();
    },
    [captureMaskSnapshot, syncMaskHistoryFlags]
  );

  // Load saved projects from IndexedDB on startup
  useEffect(() => {
    let active = true;
    listSavedProjects().then((list) => {
      if (active) setSavedProjects(list);
    });
    return () => {
      active = false;
    };
  }, []);

  const showToast = useCallback((kind: ToastNotice['kind'], message: string) => {
    setToast({ id: Date.now(), kind, message });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const ensureOffscreenCanvases = useCallback(() => {
    if (!srcCanvasRef.current) {
      srcCanvasRef.current = document.createElement('canvas');
      srcCanvasRef.current.width = 800;
      srcCanvasRef.current.height = 600;
    }
    if (!maskCanvasRef.current) {
      maskCanvasRef.current = document.createElement('canvas');
      maskCanvasRef.current.width = 800;
      maskCanvasRef.current.height = 600;
      const mctx = maskCanvasRef.current.getContext('2d');
      if (mctx) {
        mctx.fillStyle = '#ffffff';
        mctx.fillRect(0, 0, 800, 600);
      }
    }
    if (!scratchRef.current) {
      scratchRef.current = createRenderScratch();
    }
  }, []);

  const drawMaskOverlay = useCallback(() => {
    const overlay = overlayCanvasRef.current;
    const maskCanvas = maskCanvasRef.current;
    if (!overlay || !maskCanvas) return;
    const octx = overlay.getContext('2d');
    if (!octx) return;
    octx.clearRect(0, 0, overlay.width, overlay.height);
    if (!hasCustomMaskRef.current || !stateRef.current.compose.showMaskOverlay) return;

    const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (!mctx) return;
    const mImg = mctx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
    const out = octx.createImageData(overlay.width, overlay.height);
    const md = mImg.data;
    const od = out.data;
    for (let i = 0; i < md.length; i += 4) {
      if (md[i] > 128) {
        od[i] = 110;
        od[i + 1] = 168;
        od[i + 2] = 254;
        od[i + 3] = 54;
      }
    }
    octx.putImageData(out, 0, 0);
  }, []);

  const renderFrameNow = useCallback(
    (animatedPhase = 0) => {
      ensureOffscreenCanvases();
      const curMedia = mediaRef.current;
      const curState = stateRef.current;
      const outCanvas = outputCanvasRef.current;
      const origCanvas = originalCanvasRef.current;
      const srcCanvas = srcCanvasRef.current;
      const maskCanvas = maskCanvasRef.current;
      const scratch = scratchRef.current;

      if (!curMedia.loaded || !outCanvas || !origCanvas || !srcCanvas || !maskCanvas || !scratch) {
        return;
      }

      if (outCanvas.width !== curMedia.canvasWidth || outCanvas.height !== curMedia.canvasHeight) {
        outCanvas.width = curMedia.canvasWidth;
        outCanvas.height = curMedia.canvasHeight;
      }
      if (origCanvas.width !== curMedia.canvasWidth || origCanvas.height !== curMedia.canvasHeight) {
        origCanvas.width = curMedia.canvasWidth;
        origCanvas.height = curMedia.canvasHeight;
      }
      const overlay = overlayCanvasRef.current;
      if (overlay && (overlay.width !== curMedia.canvasWidth || overlay.height !== curMedia.canvasHeight)) {
        overlay.width = curMedia.canvasWidth;
        overlay.height = curMedia.canvasHeight;
      }

      const origCtx = origCanvas.getContext('2d');
      if (origCtx) {
        origCtx.clearRect(0, 0, origCanvas.width, origCanvas.height);
        origCtx.drawImage(srcCanvas, 0, 0, origCanvas.width, origCanvas.height);
      }

      const res = renderStudioFrame({
        srcCanvas,
        outCanvas,
        maskCanvas,
        hasCustomMask: hasCustomMaskRef.current,
        state: curState,
        scratch,
        collectVector: false,
        forceTransparent: false,
        scaleFactor: 1,
        animatedPhase,
      });

      lastAsciiTextRef.current = res.asciiText;
      setMetrics({ cols: res.cols, rows: res.rows, renderMs: res.renderMs });
      setStatusText(`Rendered in ${res.renderMs}ms`);

      if (curState.activeEngine === 'compose' && curState.compose.showMaskOverlay) {
        drawMaskOverlay();
      }
    },
    [drawMaskOverlay, ensureOffscreenCanvases]
  );

  // Live preview loop for Still Image Motion FX (Shimmer / Wave / Typewriter)
  const stillMotionMode = state.stillMotion?.mode ?? 'none';
  const stillMotionSpeed = state.stillMotion?.speed ?? 1;
  const stillMotionPlaying = state.stillMotion?.previewPlaying ?? true;

  useEffect(() => {
    if (
      !media.loaded ||
      media.type !== 'image' ||
      stillMotionMode === 'none' ||
      !stillMotionPlaying ||
      isExporting ||
      activeEnv !== 'studio'
    ) {
      return;
    }
    let rafId = 0;
    let lastTick = performance.now();
    let lastDraw = 0;
    if (demoTimeRef.current <= 0) {
      demoTimeRef.current = 0.05;
    }
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - lastTick) / 1000);
      lastTick = now;
      demoTimeRef.current += dt * stillMotionSpeed;
      if (now - lastDraw >= 45) {
        lastDraw = now;
        renderFrameNow(demoTimeRef.current * 4);
      }
      rafId = window.requestAnimationFrame(step);
    };
    rafId = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(rafId);
  }, [
    activeEnv,
    isExporting,
    media.loaded,
    media.type,
    renderFrameNow,
    stillMotionMode,
    stillMotionPlaying,
    stillMotionSpeed,
  ]);

  // On-demand render whenever state, media, or returning to Studio changes (zero idle RAF loop)
  useEffect(() => {
    if (!media.loaded || activeEnv !== 'studio') return;
    const rafId = window.requestAnimationFrame(() => {
      renderFrameNow(demoTimeRef.current);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [state, media, activeEnv, renderFrameNow]);

  // Continuous playback loop ONLY when video or demo motion is actively playing in Studio
  useEffect(() => {
    if (!isPlaying || !media.loaded || activeEnv !== 'studio') return;
    let rafId = 0;
    let lastDrawTs = 0;

    const tick = (ts: number) => {
      if (!isPlayingRef.current) return;
      const targetInterval = 1000 / clamp(stateRef.current.video.fps, 6, 30);
      if (ts - lastDrawTs >= targetInterval) {
        lastDrawTs = ts;
        ensureOffscreenCanvases();
        const srcCanvas = srcCanvasRef.current!;
        const sctx = srcCanvas.getContext('2d')!;

        if (isDemoVideoRef.current) {
          demoTimeRef.current = (demoTimeRef.current + targetInterval / 1000) % 6;
          drawDemoMotionFrame(sctx, srcCanvas.width, srcCanvas.height, demoTimeRef.current);
          setVideoCurrentTime(demoTimeRef.current);
          renderFrameNow(demoTimeRef.current * 4);
        } else if (videoElRef.current) {
          const vid = videoElRef.current;
          if (trimOut > trimIn && vid.currentTime >= trimOut) {
            vid.currentTime = trimIn;
          }
          if (vid.readyState >= 2) {
            sctx.clearRect(0, 0, srcCanvas.width, srcCanvas.height);
            sctx.drawImage(vid, 0, 0, srcCanvas.width, srcCanvas.height);
            setVideoCurrentTime(vid.currentTime);
            renderFrameNow(vid.currentTime * 4);
          }
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying, media.loaded, activeEnv, trimIn, trimOut, ensureOffscreenCanvases, renderFrameNow]);

  // State updater with clean history tracking
  const updateState = useCallback(
    (updater: (prev: StudioState) => StudioState, commitHistory = false) => {
      setState((prev) => {
        const next = updater(prev);
        if (commitHistory) {
          setHistory((h) => pushHistoryState(h, next));
        }
        return next;
      });
      setSelectedPresetId('');
      setIsProjectDirty(true);
    },
    []
  );

  const commitHistory = useCallback(() => {
    setHistory((h) => pushHistoryState(h, stateRef.current));
  }, []);

  const handleUndo = useCallback(() => {
    setHistory((prev) => {
      const { history: nextHistory, state: restored } = undoHistory(prev);
      if (restored) {
        setState(restored);
        setIsProjectDirty(true);
        setStatusText('Undid last change');
      }
      return nextHistory;
    });
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((prev) => {
      const { history: nextHistory, state: restored } = redoHistory(prev);
      if (restored) {
        setState(restored);
        setIsProjectDirty(true);
        setStatusText('Redid change');
      }
      return nextHistory;
    });
  }, []);

  const handleResetEngine = useCallback(() => {
    const defaults = createDefaultStudioState();
    const eng = stateRef.current.activeEngine;
    updateState(
      (prev) => ({
        ...prev,
        [eng]: defaults[eng],
        crtChainEnabled: false,
      }),
      true
    );
    showToast('info', `Reset ${getEngineMetaById(eng).engine.name} to defaults`);
  }, [updateState, showToast]);

  const stopPlayback = useCallback(() => {
    setIsPlaying(false);
    if (videoElRef.current && !videoElRef.current.paused) {
      videoElRef.current.pause();
    }
  }, []);

  const resetMaskForDimensions = useCallback(
    (w: number, h: number) => {
      ensureOffscreenCanvases();
      const maskCanvas = maskCanvasRef.current!;
      maskCanvas.width = w;
      maskCanvas.height = h;
      const mctx = maskCanvas.getContext('2d')!;
      mctx.fillStyle = '#ffffff';
      mctx.fillRect(0, 0, w, h);
      hasCustomMaskRef.current = false;
      maskUndoStackRef.current = [];
      maskRedoStackRef.current = [];
      polygonPointsRef.current = [];
      setPolygonPointCount(0);
      setIsMaskDrawing(false);
      syncMaskHistoryFlags();
      if (overlayCanvasRef.current) {
        overlayCanvasRef.current.width = w;
        overlayCanvasRef.current.height = h;
        const octx = overlayCanvasRef.current.getContext('2d');
        octx?.clearRect(0, 0, w, h);
      }
    },
    [ensureOffscreenCanvases, syncMaskHistoryFlags]
  );

  // Load Image from Data URL or Object URL
  const loadImageFromSource = useCallback(
    (
      srcUrl: string,
      displayName: string,
      options?: {
        fileSizeBytes?: number;
        revokeAfter?: boolean;
        preserveProjectIdentity?: boolean;
      }
    ) => {
      stopPlayback();
      videoFileRef.current = null;
      setIsDemoVideo(false);
      setIsProcessing(true);

      const img = new Image();
      img.onload = () => {
        ensureOffscreenCanvases();
        const natW = img.naturalWidth || img.width || 800;
        const natH = img.naturalHeight || img.height || 600;
        const fitted = computeFitCanvasDimensions(natW, natH, 1024);

        const srcCanvas = srcCanvasRef.current!;
        srcCanvas.width = fitted.width;
        srcCanvas.height = fitted.height;
        const sctx = srcCanvas.getContext('2d', { willReadFrequently: true })!;
        sctx.clearRect(0, 0, fitted.width, fitted.height);
        sctx.drawImage(img, 0, 0, fitted.width, fitted.height);

        resetMaskForDimensions(fitted.width, fitted.height);

        setZoom(1);
        setIsFitZoom(true);
        setPan({ x: 0, y: 0 });
        setMedia({
          loaded: true,
          type: 'image',
          name: displayName,
          naturalWidth: natW,
          naturalHeight: natH,
          canvasWidth: fitted.width,
          canvasHeight: fitted.height,
          fileSizeBytes: options?.fileSizeBytes,
        });
        setStudioMediaVersion((v) => v + 1);
        setIsProcessing(false);
        setStatusText(`Loaded ${displayName}`);

        if (!options?.preserveProjectIdentity) {
          setIsProjectDirty(true);
          if (!currentProjectId && projectName === 'Untitled Study') {
            const base = displayName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
            if (base) setProjectName(sanitizeProjectName(base));
          }
        }
        if (options?.revokeAfter) URL.revokeObjectURL(srcUrl);
      };

      img.onerror = () => {
        setIsProcessing(false);
        if (options?.revokeAfter) URL.revokeObjectURL(srcUrl);
        showToast(
          'error',
          `Could not decode "${displayName}". Please ensure the file is a valid PNG, JPG, WebP, GIF, or SVG image.`
        );
      };
      img.src = srcUrl;
    },
    [
      currentProjectId,
      ensureOffscreenCanvases,
      projectName,
      resetMaskForDimensions,
      showToast,
      stopPlayback,
    ]
  );

  // Load real Video File
  const loadVideoFile = useCallback(
    (file: File) => {
      stopPlayback();
      setIsDemoVideo(false);
      setIsProcessing(true);

      if (videoObjectUrlRef.current) {
        URL.revokeObjectURL(videoObjectUrlRef.current);
      }
      const url = URL.createObjectURL(file);
      videoObjectUrlRef.current = url;
      videoFileRef.current = file;

      const vid = document.createElement('video');
      vid.src = url;
      vid.muted = true;
      vid.loop = true;
      vid.playsInline = true;
      vid.preload = 'auto';

      vid.onloadeddata = () => {
        ensureOffscreenCanvases();
        const natW = vid.videoWidth || 800;
        const natH = vid.videoHeight || 450;
        const fitted = computeFitCanvasDimensions(natW, natH, 860);

        const srcCanvas = srcCanvasRef.current!;
        srcCanvas.width = fitted.width;
        srcCanvas.height = fitted.height;
        const sctx = srcCanvas.getContext('2d', { willReadFrequently: true })!;
        sctx.clearRect(0, 0, fitted.width, fitted.height);
        sctx.drawImage(vid, 0, 0, fitted.width, fitted.height);

        resetMaskForDimensions(fitted.width, fitted.height);
        videoElRef.current = vid;

        const dur = Number.isFinite(vid.duration) ? vid.duration : 0;
        setVideoDuration(dur);
        setVideoCurrentTime(0);
        setTrimIn(0);
        setTrimOut(dur);

        setZoom(1);
        setIsFitZoom(true);
        setPan({ x: 0, y: 0 });
        setMedia({
          loaded: true,
          type: 'video',
          name: file.name,
          naturalWidth: natW,
          naturalHeight: natH,
          canvasWidth: fitted.width,
          canvasHeight: fitted.height,
          fileSizeBytes: file.size,
        });
        setStudioMediaVersion((v) => v + 1);
        setIsProcessing(false);
        setActiveEnv('studio');
        updateState(
          (prev) => ({
            ...prev,
            activeEngine: 'video',
            exportCfg: {
              ...prev.exportCfg,
              videoRangeMode: 'full',
              duration: dur > 0.2 ? Number(dur.toFixed(1)) : prev.exportCfg.duration,
            },
          }),
          true
        );
        showToast('success', `Loaded video "${file.name}" (${dur.toFixed(1)}s)`);
      };

      vid.onerror = () => {
        setIsProcessing(false);
        showToast(
          'error',
          `Could not decode video "${file.name}". Try an MP4 (H.264) or WebM video file.`
        );
      };
    },
    [ensureOffscreenCanvases, resetMaskForDimensions, showToast, stopPlayback, updateState]
  );

  // Unified validated file import handler
  const handleFileImport = useCallback(
    (file: File, expectedKind?: 'image' | 'video') => {
      const check = validateMediaFile(file, expectedKind);
      if (!check.valid) {
        showToast('error', check.error || 'Unsupported media file.');
        return;
      }
      if (check.warning) {
        showToast('info', check.warning);
      }

      setActiveEnv('studio');

      if (check.kind === 'video') {
        loadVideoFile(file);
        return;
      }

      const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
      if (isSvg) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            const svgBlob = new Blob([reader.result], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(svgBlob);
            loadImageFromSource(url, file.name, { fileSizeBytes: file.size, revokeAfter: true });
          }
        };
        reader.onerror = () => showToast('error', `Failed to read SVG file "${file.name}".`);
        reader.readAsText(file);
      } else {
        const url = URL.createObjectURL(file);
        loadImageFromSource(url, file.name, { fileSizeBytes: file.size, revokeAfter: true });
      }
    },
    [loadImageFromSource, loadVideoFile, showToast]
  );

  // Load Built-in Studio Samples
  const handleLoadSample = useCallback(
    (kind: 'portrait' | 'arch' | 'prism' | 'demo_video') => {
      setActiveEnv('studio');

      if (kind === 'demo_video') {
        stopPlayback();
        ensureOffscreenCanvases();
        const w = 720;
        const h = 480;
        const srcCanvas = srcCanvasRef.current!;
        srcCanvas.width = w;
        srcCanvas.height = h;
        const sctx = srcCanvas.getContext('2d', { willReadFrequently: true })!;
        demoTimeRef.current = 0;
        drawDemoMotionFrame(sctx, w, h, 0);
        resetMaskForDimensions(w, h);

        setIsDemoVideo(true);
        setVideoDuration(6);
        setVideoCurrentTime(0);
        setTrimIn(0);
        setTrimOut(6);
        setZoom(1);
        setIsFitZoom(true);
        setPan({ x: 0, y: 0 });
        setMedia({
          loaded: true,
          type: 'video',
          name: 'Studio Motion Loop',
          naturalWidth: w,
          naturalHeight: h,
          canvasWidth: w,
          canvasHeight: h,
        });
        setStudioMediaVersion((v) => v + 1);
        updateState((prev) => ({ ...prev, activeEngine: 'video' }), true);
        setIsPlaying(true);
        showToast('info', 'Started Studio Motion Loop in ASCII Video');
        return;
      }

      if (kind === 'portrait') {
        loadImageFromSource(SAMPLE_PORTRAIT_DATA_URI, 'Studio Portrait.png');
      } else if (kind === 'arch') {
        loadImageFromSource(generateProceduralSampleDataUrl('arch'), 'Brutalist Architecture.png');
      } else {
        loadImageFromSource(generateProceduralSampleDataUrl('prism'), 'Chromatic Prism.png');
      }
    },
    [ensureOffscreenCanvases, loadImageFromSource, resetMaskForDimensions, showToast, stopPlayback, updateState]
  );

  // === PROJECT MANAGEMENT HANDLERS (IndexedDB-backed) ===
  const handleSaveProject = useCallback(async () => {
    if (!mediaRef.current.loaded) {
      showToast('info', 'Import an image or video in Studio before saving a project.');
      return;
    }
    ensureOffscreenCanvases();
    // Ensure output canvas has the latest rendered pixels
    renderFrameNow(demoTimeRef.current);

    const outCanvas = outputCanvasRef.current;
    const srcCanvas = srcCanvasRef.current;
    const thumbnailDataUrl = outCanvas ? captureCanvasThumbnail(outCanvas, 480, 0.86) : '';
    const sourceImageDataUrl = srcCanvas ? captureCanvasThumbnail(srcCanvas, 1024, 0.9) : null;

    const now = Date.now();
    const existing = currentProjectId
      ? savedProjects.find((p) => p.id === currentProjectId)
      : undefined;

    const project: SavedProject = {
      id: existing ? existing.id : `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
      name: sanitizeProjectName(projectName),
      createdAt: existing ? existing.createdAt : now,
      updatedAt: now,
      engine: stateRef.current.activeEngine,
      mediaName: mediaRef.current.name,
      mediaType: mediaRef.current.type,
      naturalWidth: mediaRef.current.naturalWidth,
      naturalHeight: mediaRef.current.naturalHeight,
      canvasWidth: mediaRef.current.canvasWidth,
      canvasHeight: mediaRef.current.canvasHeight,
      thumbnailDataUrl,
      sourceImageDataUrl,
      state: JSON.parse(JSON.stringify(stateRef.current)) as StudioState,
    };

    await upsertSavedProject(project);
    setSavedProjects((prev) =>
      sortProjectsByRecent([project, ...prev.filter((p) => p.id !== project.id)])
    );
    setCurrentProjectId(project.id);
    setProjectName(project.name);
    setIsProjectDirty(false);
    showToast('success', `Saved "${project.name}" to Projects`);
  }, [currentProjectId, ensureOffscreenCanvases, projectName, renderFrameNow, savedProjects, showToast]);

  const handleOpenProject = useCallback(
    (project: SavedProject) => {
      stopPlayback();
      const restored = JSON.parse(JSON.stringify(project.state)) as StudioState;
      setState(restored);
      setHistory(createHistory(restored, 60));
      setCurrentProjectId(project.id);
      setProjectName(project.name);
      setIsProjectDirty(false);
      setSelectedPresetId('');
      setActiveEnv('studio');

      const srcUrl = project.sourceImageDataUrl || SAMPLE_PORTRAIT_DATA_URI;
      loadImageFromSource(srcUrl, project.mediaName || `${project.name}.png`, {
        preserveProjectIdentity: true,
      });
      showToast('success', `Opened "${project.name}"`);
    },
    [loadImageFromSource, showToast, stopPlayback]
  );

  const handleNewBlankProject = useCallback(() => {
    stopPlayback();
    setIsDemoVideo(false);
    const fresh = createDefaultStudioState();
    setState(fresh);
    setHistory(createHistory(fresh, 60));
    setCurrentProjectId(null);
    setProjectName('Untitled Study');
    setIsProjectDirty(false);
    setSelectedPresetId('');
    setZoom(1);
    setIsFitZoom(true);
    setPan({ x: 0, y: 0 });
    setMedia({
      loaded: false,
      type: 'image',
      name: '',
      naturalWidth: 0,
      naturalHeight: 0,
      canvasWidth: 800,
      canvasHeight: 600,
    });
    setStatusText('Ready');
    setExportStatusText('');
    setActiveEnv('studio');
    showToast('info', 'Started a new blank Studio project');
  }, [showToast, stopPlayback]);

  const handleRenameCurrentProject = useCallback(
    async (rawName: string) => {
      const clean = sanitizeProjectName(rawName);
      setProjectName(clean);
      if (currentProjectId) {
        const existing = savedProjects.find((p) => p.id === currentProjectId);
        if (existing) {
          const updated: SavedProject = { ...existing, name: clean, updatedAt: Date.now() };
          await upsertSavedProject(updated);
          setSavedProjects((prev) =>
            sortProjectsByRecent([updated, ...prev.filter((p) => p.id !== updated.id)])
          );
        }
      }
    },
    [currentProjectId, savedProjects]
  );

  const handleRenameSavedProject = useCallback(
    async (projectId: string, rawName: string) => {
      const clean = sanitizeProjectName(rawName);
      const existing = savedProjects.find((p) => p.id === projectId);
      if (!existing) return;
      const updated: SavedProject = { ...existing, name: clean, updatedAt: Date.now() };
      await upsertSavedProject(updated);
      setSavedProjects((prev) =>
        sortProjectsByRecent([updated, ...prev.filter((p) => p.id !== projectId)])
      );
      if (currentProjectId === projectId) {
        setProjectName(clean);
      }
      showToast('info', `Renamed project to "${clean}"`);
    },
    [currentProjectId, savedProjects, showToast]
  );

  const handleDuplicateProject = useCallback(
    async (projectId: string) => {
      const orig = savedProjects.find((p) => p.id === projectId);
      if (!orig) return;
      const now = Date.now();
      const dupName = buildDuplicateProjectName(
        orig.name,
        savedProjects.map((p) => p.name)
      );
      const copy: SavedProject = {
        ...JSON.parse(JSON.stringify(orig)),
        id: `proj_${now}_${Math.random().toString(36).slice(2, 6)}`,
        name: dupName,
        createdAt: now,
        updatedAt: now,
      };
      await upsertSavedProject(copy);
      setSavedProjects((prev) => sortProjectsByRecent([copy, ...prev]));
      showToast('success', `Duplicated "${orig.name}"`);
    },
    [savedProjects, showToast]
  );

  const handleDeleteProject = useCallback(
    async (projectId: string) => {
      const target = savedProjects.find((p) => p.id === projectId);
      await deleteSavedProject(projectId);
      setSavedProjects((prev) => prev.filter((p) => p.id !== projectId));
      if (currentProjectId === projectId) {
        setCurrentProjectId(null);
        setIsProjectDirty(true);
      }
      if (target) {
        showToast('info', `Deleted "${target.name}"`);
      }
    },
    [currentProjectId, savedProjects, showToast]
  );

  const handleExportProjectJson = useCallback(
    (project: SavedProject) => {
      const json = serializeProjectBackup(project);
      const safe = project.name.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase() || 'asciom_project';
      downloadBlob(new Blob([json], { type: 'application/json;charset=utf-8' }), `${safe}.asciom.json`);
      showToast('success', `Downloaded backup for "${project.name}"`);
    },
    [showToast]
  );

  const handleImportProjectJson = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = async () => {
        if (typeof reader.result !== 'string') return;
        const parsed = parseProjectBackup(reader.result);
        if (!parsed) {
          showToast('error', 'That file is not a valid ASCIOM project backup (.json).');
          return;
        }
        const uniqueProject: SavedProject = {
          ...parsed,
          id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          updatedAt: Date.now(),
        };
        await upsertSavedProject(uniqueProject);
        setSavedProjects((prev) => sortProjectsByRecent([uniqueProject, ...prev]));
        showToast('success', `Imported project "${uniqueProject.name}"`);
      };
      reader.onerror = () => showToast('error', `Could not read "${file.name}".`);
      reader.readAsText(file);
    },
    [showToast]
  );

  // === EXPLORE & PRESET HANDLERS ===
  const handleApplyExplorePreset = useCallback(
    (preset: ExplorePresetDef) => {
      setState((prev) => {
        const next = preset.apply(prev);
        setHistory((h) => pushHistoryState(h, next));
        return next;
      });
      setSelectedPresetId(preset.id);
      setIsProjectDirty(true);
      setActiveEnv('studio');
      setDrawerTab('properties');

      if (!mediaRef.current.loaded) {
        handleLoadSample(preset.sampleSubject);
      }
      showToast('success', `Applied "${preset.name}" (${preset.engineLabel})`);
    },
    [handleLoadSample, showToast]
  );

  const handleApplyPreset = useCallback(
    (presetId: string) => {
      const explorePreset = EXPLORE_PRESETS.find((p) => p.id === presetId);
      if (explorePreset) {
        setState((prev) => {
          const next = explorePreset.apply(prev);
          setHistory((h) => pushHistoryState(h, next));
          return next;
        });
        setSelectedPresetId(presetId);
        setIsProjectDirty(true);
        showToast('info', `Applied preset "${explorePreset.name}"`);
        return;
      }
      const builtin = BUILTIN_PRESETS.find((p) => p.id === presetId);
      if (builtin) {
        setState((prev) => {
          const next = builtin.apply(prev);
          setHistory((h) => pushHistoryState(h, next));
          return next;
        });
        setSelectedPresetId(presetId);
        setIsProjectDirty(true);
        showToast('info', `Applied preset "${builtin.name}"`);
        return;
      }
      const custom = customPresets.find((p) => p.id === presetId);
      if (custom) {
        const cloned = JSON.parse(JSON.stringify(custom.state)) as StudioState;
        setState(cloned);
        setHistory((h) => pushHistoryState(h, cloned));
        setSelectedPresetId(presetId);
        setIsProjectDirty(true);
        showToast('info', `Applied saved preset "${custom.name}"`);
      }
    },
    [customPresets, showToast]
  );

  const handleSavePreset = useCallback(
    (name: string) => {
      const newPreset: CustomPreset = {
        id: `custom_${Date.now()}`,
        name,
        engine: stateRef.current.activeEngine,
        state: JSON.parse(JSON.stringify(stateRef.current)),
      };
      setCustomPresets((prev) => {
        const next = [...prev, newPreset];
        try {
          localStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore storage quota errors
        }
        return next;
      });
      setSelectedPresetId(newPreset.id);
      showToast('success', `Saved preset "${name}"`);
    },
    [showToast]
  );

  const handleDeleteCustomPreset = useCallback(
    (presetId: string) => {
      setCustomPresets((prev) => {
        const next = prev.filter((p) => p.id !== presetId);
        try {
          localStorage.setItem(CUSTOM_PRESETS_STORAGE_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      setSelectedPresetId('');
      showToast('info', 'Deleted custom preset');
    },
    [showToast]
  );

  // Clipboard paste support
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        if (item.type.startsWith('image/')) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleFileImport(file, 'image');
            showToast('success', 'Imported image from clipboard');
            return;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [handleFileImport, showToast]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (!inField && stateRef.current.activeEngine === 'compose' && polygonPointsRef.current.length > 0) {
        if (e.key === 'Enter') {
          e.preventDefault();
          handleFinishPolygon();
          return;
        }
        if (e.key === 'Escape') {
          e.preventDefault();
          handleCancelPolygon();
          return;
        }
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (inField) return;
        e.preventDefault();
        if (e.shiftKey) {
          if (stateRef.current.activeEngine === 'compose' && maskRedoStackRef.current.length > 0) {
            handleRedoMask();
          } else {
            handleRedo();
          }
        } else {
          if (stateRef.current.activeEngine === 'compose' && maskUndoStackRef.current.length > 0) {
            handleUndoMask();
          } else {
            handleUndo();
          }
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        if (inField) return;
        e.preventDefault();
        if (stateRef.current.activeEngine === 'compose' && maskRedoStackRef.current.length > 0) {
          handleRedoMask();
        } else {
          handleRedo();
        }
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        imageInputRef.current?.click();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSaveProject();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        if (!mediaRef.current.loaded) return;
        e.preventDefault();
        setExportModalOpen(true);
      } else if (!inField && mediaRef.current.loaded && activeEnv === 'studio') {
        if (e.key === '+' || e.key === '=') {
          e.preventDefault();
          setIsFitZoom(false);
          setZoom((z) => clamp(Number((z * 1.18).toFixed(2)), 0.25, 6));
        } else if (e.key === '-') {
          e.preventDefault();
          setIsFitZoom(false);
          setZoom((z) => clamp(Number((z / 1.18).toFixed(2)), 0.25, 6));
        } else if (e.key === '0') {
          e.preventDefault();
          setZoom(1);
          setIsFitZoom(true);
          setPan({ x: 0, y: 0 });
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeEnv, handleRedo, handleSaveProject, handleUndo]);

  // Fullscreen listener
  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Cleanup object URL on unmount
  useEffect(() => {
    return () => {
      if (videoObjectUrlRef.current) URL.revokeObjectURL(videoObjectUrlRef.current);
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    const el = stageContainerRef.current;
    if (!el) return;
    if (!document.fullscreenElement) {
      el.requestFullscreen?.().catch(() => {
        showToast('info', 'Fullscreen is restricted in this embedded frame.');
      });
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  }, [showToast]);

  // Video Transport handlers
  const handleTogglePlay = useCallback(() => {
    if (isDemoVideo) {
      setIsPlaying((p) => !p);
      return;
    }
    const vid = videoElRef.current;
    if (!vid) return;
    if (isPlaying) {
      vid.pause();
      setIsPlaying(false);
    } else {
      if (trimOut > trimIn && (vid.currentTime < trimIn || vid.currentTime >= trimOut)) {
        vid.currentTime = trimIn;
      }
      vid
        .play()
        .then(() => setIsPlaying(true))
        .catch(() => showToast('error', 'Unable to start video playback.'));
    }
  }, [isDemoVideo, isPlaying, showToast, trimIn, trimOut]);

  const handleSeekVideo = useCallback(
    (time: number) => {
      const clamped = clamp(time, 0, Math.max(0.01, videoDuration));
      setVideoCurrentTime(clamped);
      if (isDemoVideo) {
        demoTimeRef.current = clamped;
        ensureOffscreenCanvases();
        const sctx = srcCanvasRef.current!.getContext('2d')!;
        drawDemoMotionFrame(sctx, srcCanvasRef.current!.width, srcCanvasRef.current!.height, clamped);
        renderFrameNow(clamped * 4);
      } else if (videoElRef.current) {
        const vid = videoElRef.current;
        const onSeeked = () => {
          ensureOffscreenCanvases();
          const sctx = srcCanvasRef.current!.getContext('2d')!;
          sctx.clearRect(0, 0, srcCanvasRef.current!.width, srcCanvasRef.current!.height);
          sctx.drawImage(vid, 0, 0, srcCanvasRef.current!.width, srcCanvasRef.current!.height);
          renderFrameNow(vid.currentTime * 4);
        };
        vid.addEventListener('seeked', onSeeked, { once: true });
        vid.currentTime = clamped;
      }
    },
    [ensureOffscreenCanvases, isDemoVideo, renderFrameNow, videoDuration]
  );

  const handleStepFrame = useCallback(
    (dir: -1 | 1) => {
      stopPlayback();
      const dt = 1 / clamp(stateRef.current.video.fps, 6, 30);
      handleSeekVideo(videoCurrentTime + dir * dt);
    },
    [handleSeekVideo, stopPlayback, videoCurrentTime]
  );

  // Composition Mask helpers & handlers (Mobile Touch + Polygon + Undo/Redo)
  const scheduleMaskRender = useCallback(() => {
    if (maskRenderRafRef.current !== null) return;
    maskRenderRafRef.current = window.requestAnimationFrame(() => {
      maskRenderRafRef.current = null;
      renderFrameNow();
    });
  }, [renderFrameNow]);

  const drawPolygonPreview = useCallback(
    (pts: { x: number; y: number }[], hoverPt?: { x: number; y: number }) => {
      const overlay = overlayCanvasRef.current;
      if (!overlay) return;
      const octx = overlay.getContext('2d');
      if (!octx) return;
      drawMaskOverlay();
      if (pts.length === 0) return;

      octx.save();
      octx.strokeStyle = '#7DB8FF';
      octx.fillStyle = 'rgba(110,168,254,0.22)';
      octx.lineWidth = Math.max(2, overlay.width / 320);
      octx.setLineDash([6, 4]);
      octx.beginPath();
      octx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        octx.lineTo(pts[i].x, pts[i].y);
      }
      if (hoverPt) {
        octx.lineTo(hoverPt.x, hoverPt.y);
      }
      if (pts.length >= 3) {
        octx.closePath();
        octx.fill();
      }
      octx.stroke();
      octx.setLineDash([]);

      // Draw clickable vertices (highlight first vertex when ready to close)
      const r = Math.max(4, overlay.width / 150);
      for (let i = 0; i < pts.length; i++) {
        octx.beginPath();
        octx.arc(pts[i].x, pts[i].y, i === 0 && pts.length >= 3 ? r * 1.45 : r, 0, Math.PI * 2);
        octx.fillStyle = i === 0 && pts.length >= 3 ? '#34d399' : '#ffffff';
        octx.fill();
        octx.strokeStyle = '#0b1020';
        octx.lineWidth = 1.5;
        octx.stroke();
      }
      octx.restore();
    },
    [drawMaskOverlay]
  );

  const handleFinishPolygon = useCallback(() => {
    const pts = polygonPointsRef.current;
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas || pts.length < 3) {
      polygonPointsRef.current = [];
      setPolygonPointCount(0);
      drawMaskOverlay();
      return;
    }

    pushMaskSnapshot();
    const mctx = maskCanvas.getContext('2d')!;
    if (!hasCustomMaskRef.current) {
      mctx.fillStyle = '#000000';
      mctx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
      hasCustomMaskRef.current = true;
    }
    mctx.save();
    mctx.fillStyle = '#ffffff';
    mctx.beginPath();
    mctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) mctx.lineTo(pts[i].x, pts[i].y);
    mctx.closePath();
    mctx.fill();
    mctx.restore();

    if (stateRef.current.compose.feather > 0) {
      modifyMaskCanvas(maskCanvas, 'feather', stateRef.current.compose.feather);
    }

    polygonPointsRef.current = [];
    setPolygonPointCount(0);
    renderFrameNow();
  }, [drawMaskOverlay, pushMaskSnapshot, renderFrameNow]);

  const handleCancelPolygon = useCallback(() => {
    polygonPointsRef.current = [];
    setPolygonPointCount(0);
    drawMaskOverlay();
  }, [drawMaskOverlay]);

  // Clear draft polygon if user switches tool or leaves compose engine
  useEffect(() => {
    if (state.activeEngine !== 'compose' || state.compose.tool !== 'polygon') {
      if (polygonPointsRef.current.length > 0) {
        polygonPointsRef.current = [];
        setPolygonPointCount(0);
        drawMaskOverlay();
      }
    }
  }, [state.activeEngine, state.compose.tool, drawMaskOverlay]);

  const handleUndoMask = useCallback(() => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas || maskUndoStackRef.current.length === 0) return;
    if (polygonPointsRef.current.length > 0) {
      polygonPointsRef.current = [];
      setPolygonPointCount(0);
    }
    const currentSnap = captureMaskSnapshot();
    const prevSnap = maskUndoStackRef.current.pop()!;
    if (currentSnap) {
      maskRedoStackRef.current.push(currentSnap);
    }
    const mctx = maskCanvas.getContext('2d')!;
    mctx.putImageData(prevSnap.data, 0, 0);
    hasCustomMaskRef.current = prevSnap.hasCustomMask;
    syncMaskHistoryFlags();
    renderFrameNow();
  }, [captureMaskSnapshot, renderFrameNow, syncMaskHistoryFlags]);

  const handleRedoMask = useCallback(() => {
    const maskCanvas = maskCanvasRef.current;
    if (!maskCanvas || maskRedoStackRef.current.length === 0) return;
    if (polygonPointsRef.current.length > 0) {
      polygonPointsRef.current = [];
      setPolygonPointCount(0);
    }
    const currentSnap = captureMaskSnapshot();
    const nextSnap = maskRedoStackRef.current.pop()!;
    if (currentSnap) {
      maskUndoStackRef.current.push(currentSnap);
    }
    const mctx = maskCanvas.getContext('2d')!;
    mctx.putImageData(nextSnap.data, 0, 0);
    hasCustomMaskRef.current = nextSnap.hasCustomMask;
    syncMaskHistoryFlags();
    renderFrameNow();
  }, [captureMaskSnapshot, renderFrameNow, syncMaskHistoryFlags]);

  const handleMaskPointerDown = useCallback(
    (x: number, y: number) => {
      ensureOffscreenCanvases();
      const maskCanvas = maskCanvasRef.current!;
      const srcCanvas = srcCanvasRef.current!;
      const mctx = maskCanvas.getContext('2d')!;
      const tool = stateRef.current.compose.tool;

      // Point-by-point Polygon tool
      if (tool === 'polygon') {
        const pts = polygonPointsRef.current;
        const closeRadius = Math.max(16, maskCanvas.width / 36);
        if (pts.length >= 3) {
          const distToFirst = Math.hypot(x - pts[0].x, y - pts[0].y);
          if (distToFirst <= closeRadius) {
            handleFinishPolygon();
            return;
          }
        }
        pts.push({ x, y });
        setPolygonPointCount(pts.length);
        drawPolygonPreview(pts);
        return;
      }

      const preSnap = captureMaskSnapshot();

      if (tool === 'wand') {
        pushMaskSnapshot(preSnap);
        if (!hasCustomMaskRef.current) {
          mctx.fillStyle = '#000000';
          mctx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
          hasCustomMaskRef.current = true;
        }
        magicWandFillMask(srcCanvas, maskCanvas, x, y, stateRef.current.compose.wandTolerance);
        renderFrameNow();
        return;
      }

      if (!hasCustomMaskRef.current && tool !== 'eraser') {
        mctx.fillStyle = '#000000';
        mctx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
        hasCustomMaskRef.current = true;
      } else if (tool === 'eraser') {
        hasCustomMaskRef.current = true;
      }

      maskDrawRef.current = {
        active: true,
        startX: x,
        startY: y,
        lastX: x,
        lastY: y,
        points: [{ x, y }],
        preStrokeSnapshot: preSnap,
      };
      setIsMaskDrawing(true);

      if (tool === 'brush' || tool === 'eraser') {
        mctx.save();
        mctx.fillStyle = tool === 'eraser' ? '#000000' : '#ffffff';
        mctx.beginPath();
        mctx.arc(x, y, stateRef.current.compose.brushSize / 2, 0, Math.PI * 2);
        mctx.fill();
        mctx.restore();
        scheduleMaskRender();
      }
    },
    [
      captureMaskSnapshot,
      drawPolygonPreview,
      ensureOffscreenCanvases,
      handleFinishPolygon,
      pushMaskSnapshot,
      renderFrameNow,
      scheduleMaskRender,
    ]
  );

  const handleMaskPointerMove = useCallback(
    (x: number, y: number) => {
      const tool = stateRef.current.compose.tool;
      if (tool === 'polygon') {
        if (polygonPointsRef.current.length > 0) {
          drawPolygonPreview(polygonPointsRef.current, { x, y });
        }
        return;
      }
      if (!maskDrawRef.current.active) return;
      const maskCanvas = maskCanvasRef.current;
      const overlay = overlayCanvasRef.current;
      if (!maskCanvas || !overlay) return;

      if (tool === 'brush' || tool === 'eraser') {
        const mctx = maskCanvas.getContext('2d')!;
        mctx.save();
        mctx.strokeStyle = tool === 'eraser' ? '#000000' : '#ffffff';
        mctx.lineWidth = stateRef.current.compose.brushSize;
        mctx.lineCap = 'round';
        mctx.lineJoin = 'round';
        mctx.beginPath();
        mctx.moveTo(maskDrawRef.current.lastX, maskDrawRef.current.lastY);
        mctx.lineTo(x, y);
        mctx.stroke();
        mctx.restore();

        // Instant visual stroke feedback on overlay for smooth mobile painting
        const octx = overlay.getContext('2d');
        if (octx) {
          octx.save();
          octx.strokeStyle =
            tool === 'eraser' ? 'rgba(244,63,94,0.55)' : 'rgba(110,168,254,0.55)';
          octx.lineWidth = stateRef.current.compose.brushSize;
          octx.lineCap = 'round';
          octx.lineJoin = 'round';
          octx.beginPath();
          octx.moveTo(maskDrawRef.current.lastX, maskDrawRef.current.lastY);
          octx.lineTo(x, y);
          octx.stroke();
          octx.restore();
        }

        maskDrawRef.current.lastX = x;
        maskDrawRef.current.lastY = y;
        scheduleMaskRender();
      } else {
        maskDrawRef.current.lastX = x;
        maskDrawRef.current.lastY = y;
        const pts = maskDrawRef.current.points;
        const lastPt = pts[pts.length - 1];
        if (!lastPt || Math.hypot(x - lastPt.x, y - lastPt.y) >= 2.5) {
          pts.push({ x, y });
        }

        const octx = overlay.getContext('2d')!;
        drawMaskOverlay();
        octx.save();
        octx.strokeStyle = '#7DB8FF';
        octx.fillStyle = 'rgba(110,168,254,0.22)';
        octx.lineWidth = Math.max(2, overlay.width / 320);
        octx.setLineDash([6, 4]);
        octx.beginPath();
        if (tool === 'rect') {
          octx.rect(
            maskDrawRef.current.startX,
            maskDrawRef.current.startY,
            x - maskDrawRef.current.startX,
            y - maskDrawRef.current.startY
          );
        } else if (tool === 'circle') {
          const rx = Math.abs(x - maskDrawRef.current.startX) / 2;
          const ry = Math.abs(y - maskDrawRef.current.startY) / 2;
          const cx = (x + maskDrawRef.current.startX) / 2;
          const cy = (y + maskDrawRef.current.startY) / 2;
          octx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
        } else {
          octx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) octx.lineTo(pts[i].x, pts[i].y);
          octx.closePath();
        }
        octx.fill();
        octx.stroke();
        octx.restore();
      }
    },
    [drawMaskOverlay, drawPolygonPreview, scheduleMaskRender]
  );

  const handleMaskPointerUp = useCallback(
    (x: number, y: number) => {
      if (!maskDrawRef.current.active) return;
      maskDrawRef.current.active = false;
      setIsMaskDrawing(false);

      if (maskRenderRafRef.current !== null) {
        window.cancelAnimationFrame(maskRenderRafRef.current);
        maskRenderRafRef.current = null;
      }

      const preSnap = maskDrawRef.current.preStrokeSnapshot;
      maskDrawRef.current.preStrokeSnapshot = null;
      if (preSnap) {
        pushMaskSnapshot(preSnap);
      }

      const maskCanvas = maskCanvasRef.current;
      if (!maskCanvas) return;

      const tool = stateRef.current.compose.tool;
      if (tool !== 'brush' && tool !== 'eraser' && tool !== 'wand' && tool !== 'polygon') {
        const mctx = maskCanvas.getContext('2d')!;
        mctx.save();
        mctx.fillStyle = '#ffffff';
        mctx.beginPath();
        if (tool === 'rect') {
          mctx.rect(
            maskDrawRef.current.startX,
            maskDrawRef.current.startY,
            x - maskDrawRef.current.startX,
            y - maskDrawRef.current.startY
          );
        } else if (tool === 'circle') {
          const rx = Math.abs(x - maskDrawRef.current.startX) / 2;
          const ry = Math.abs(y - maskDrawRef.current.startY) / 2;
          const cx = (x + maskDrawRef.current.startX) / 2;
          const cy = (y + maskDrawRef.current.startY) / 2;
          mctx.ellipse(cx, cy, Math.max(1, rx), Math.max(1, ry), 0, 0, Math.PI * 2);
        } else {
          const pts = maskDrawRef.current.points;
          if (pts.length > 2) {
            mctx.moveTo(pts[0].x, pts[0].y);
            for (let i = 1; i < pts.length; i++) mctx.lineTo(pts[i].x, pts[i].y);
            mctx.closePath();
          }
        }
        mctx.fill();
        mctx.restore();
        if (stateRef.current.compose.feather > 0) {
          modifyMaskCanvas(maskCanvas, 'feather', stateRef.current.compose.feather);
        }
      }
      renderFrameNow();
    },
    [pushMaskSnapshot, renderFrameNow]
  );

  // Cleanly roll back an in-progress stroke if a 2nd finger starts Pinch-to-Zoom
  const handleMaskPointerCancel = useCallback(() => {
    if (!maskDrawRef.current.active) return;
    maskDrawRef.current.active = false;
    setIsMaskDrawing(false);

    if (maskRenderRafRef.current !== null) {
      window.cancelAnimationFrame(maskRenderRafRef.current);
      maskRenderRafRef.current = null;
    }

    const preSnap = maskDrawRef.current.preStrokeSnapshot;
    maskDrawRef.current.preStrokeSnapshot = null;
    const maskCanvas = maskCanvasRef.current;
    if (preSnap && maskCanvas) {
      const mctx = maskCanvas.getContext('2d')!;
      mctx.putImageData(preSnap.data, 0, 0);
      hasCustomMaskRef.current = preSnap.hasCustomMask;
    }
    renderFrameNow();
  }, [renderFrameNow]);

  const handleAutoDetectSubject = useCallback(() => {
    if (!srcCanvasRef.current || !maskCanvasRef.current) return;
    pushMaskSnapshot();
    const pct = detectSubjectToMask(
      srcCanvasRef.current,
      maskCanvasRef.current,
      stateRef.current.compose.subjectSensitivity,
      stateRef.current.compose.subjectCenterBias,
      stateRef.current.compose.feather
    );
    hasCustomMaskRef.current = true;
    renderFrameNow();
    showToast('success', `Detected subject mask (${pct}% foreground area)`);
  }, [pushMaskSnapshot, renderFrameNow, showToast]);

  const handleMaskAction = useCallback(
    (op: 'invert' | 'expand' | 'contract' | 'feather' | 'clear') => {
      if (!maskCanvasRef.current) return;
      pushMaskSnapshot();
      modifyMaskCanvas(maskCanvasRef.current, op, stateRef.current.compose.feather);
      hasCustomMaskRef.current = op !== 'clear';
      if (op === 'clear') {
        polygonPointsRef.current = [];
        setPolygonPointCount(0);
      }
      renderFrameNow();
    },
    [pushMaskSnapshot, renderFrameNow]
  );

  const handleExtractPalette = useCallback(() => {
    if (!srcCanvasRef.current) return;
    const pal = extractDominantPalette(srcCanvasRef.current, 6);
    updateState(
      (prev) => ({
        ...prev,
        chromatic: { ...prev.chromatic, customPalette: pal },
      }),
      true
    );
    showToast('success', 'Extracted 6 dominant colors from source image');
  }, [showToast, updateState]);

  const handleCopyAscii = useCallback(() => {
    const text = lastAsciiTextRef.current;
    if (!text.trim()) {
      showToast(
        'info',
        'Current geometric engine produces shapes rather than plain-text glyphs; switch to an ASCII typography engine.'
      );
      return;
    }
    navigator.clipboard
      ?.writeText(text)
      .then(() => showToast('success', 'Copied ASCII artwork text to clipboard'))
      .catch(() => showToast('error', 'Clipboard write permission was blocked by the browser.'));
  }, [showToast]);

  const buildCurrentVectorSvg = useCallback(
    (cfg: ExportConfig): string => {
      ensureOffscreenCanvases();
      const srcCanvas = srcCanvasRef.current!;
      const maskCanvas = maskCanvasRef.current!;
      const scratch = createRenderScratch();
      const w = mediaRef.current.canvasWidth;
      const h = mediaRef.current.canvasHeight;

      const tmpOut = document.createElement('canvas');
      tmpOut.width = w;
      tmpOut.height = h;

      const res = renderStudioFrame({
        srcCanvas,
        outCanvas: tmpOut,
        maskCanvas,
        hasCustomMask: hasCustomMaskRef.current,
        state: stateRef.current,
        scratch,
        collectVector: true,
        forceTransparent: cfg.transparent,
        scaleFactor: 1,
        animatedPhase: demoTimeRef.current * 4,
      });

      return serializeVectorSVG({
        width: w,
        height: h,
        exportScale: cfg.scale,
        transparent: cfg.transparent,
        includeFilters: cfg.svgFilters,
        preserveGroups: cfg.svgGroups,
        state: stateRef.current,
        vectorGroups: res.vectorGroups,
      });
    },
    [ensureOffscreenCanvases]
  );

  // Full Export Pipeline (PNG, JPEG, WebP, SVG, TXT, GIF, WebM, MP4)
  const handleRunExport = useCallback(async () => {
    if (!mediaRef.current.loaded || isExporting) return;
    const cfg = stateRef.current.exportCfg;
    const safeName = (cfg.filename.trim() || 'asciom_studio_export').replace(/[^a-zA-Z0-9_-]/g, '_');

    setIsExporting(true);
    setExportProgress(12);
    setExportMessage(`Preparing ${cfg.format.toUpperCase()} export…`);
    setExportStatusText(`Exporting ${cfg.format.toUpperCase()}…`);

    try {
      ensureOffscreenCanvases();
      const srcCanvas = srcCanvasRef.current!;
      const maskCanvas = maskCanvasRef.current!;

      if (cfg.format === 'txt') {
        const text = lastAsciiTextRef.current;
        if (!text.trim()) {
          throw new Error('Current mode produces geometric shapes rather than plain text.');
        }
        downloadBlob(new Blob([text], { type: 'text/plain;charset=utf-8' }), `${safeName}.txt`);
        setExportProgress(100);
        setExportMessage('Saved plain-text ASCII file.');
        setExportStatusText(`Exported ${safeName}.txt`);
        showToast('success', `Exported ${safeName}.txt`);
        return;
      }

      if (cfg.format === 'svg') {
        setExportProgress(45);
        setExportMessage('Serializing editable vector geometry…');
        const svg = buildCurrentVectorSvg(cfg);
        downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${safeName}.svg`);
        setExportProgress(100);
        setExportMessage('Saved editable vector SVG.');
        setExportStatusText(`Exported ${safeName}.svg`);
        showToast('success', `Exported vector ${safeName}.svg`);
        return;
      }

      if (cfg.format === 'png' || cfg.format === 'jpeg' || cfg.format === 'webp') {
        const scale = clamp(cfg.scale, 1, 3);
        const outW = Math.round(mediaRef.current.canvasWidth * scale);
        const outH = Math.round(mediaRef.current.canvasHeight * scale);
        setExportProgress(40);
        setExportMessage(`Rendering crisp ${outW}×${outH} artwork…`);

        const hiResCanvas = document.createElement('canvas');
        hiResCanvas.width = outW;
        hiResCanvas.height = outH;
        const hiScratch = createRenderScratch();

        renderStudioFrame({
          srcCanvas,
          outCanvas: hiResCanvas,
          maskCanvas,
          hasCustomMask: hasCustomMaskRef.current,
          state: stateRef.current,
          scratch: hiScratch,
          collectVector: false,
          forceTransparent: cfg.format !== 'jpeg' && cfg.transparent,
          scaleFactor: scale,
          animatedPhase: demoTimeRef.current * 4,
        });

        setExportProgress(80);
        const mime =
          cfg.format === 'jpeg'
            ? 'image/jpeg'
            : cfg.format === 'webp'
              ? 'image/webp'
              : 'image/png';
        const ext = cfg.format === 'jpeg' ? 'jpg' : cfg.format;

        const blob = await new Promise<Blob>((resolve, reject) => {
          hiResCanvas.toBlob(
            (b) => (b ? resolve(b) : reject(new Error('Canvas encoding returned empty image.'))),
            mime,
            clamp(cfg.quality / 100, 0.4, 1)
          );
        });
        downloadBlob(blob, `${safeName}.${ext}`);
        setExportProgress(100);
        setExportMessage(`Downloaded ${safeName}.${ext}`);
        setExportStatusText(`Exported ${safeName}.${ext}`);
        showToast('success', `Exported ${safeName}.${ext} (${outW}×${outH})`);
        return;
      }

      if (cfg.format === 'gif') {
        const gifFps = clamp(cfg.fps, 6, 20);
        const totalFrames = Math.max(4, Math.min(72, Math.round(cfg.duration * gifFps)));
        const maxGifW = 540;
        const ratio = Math.min(1, maxGifW / mediaRef.current.canvasWidth);
        const gw = Math.max(64, Math.round(mediaRef.current.canvasWidth * ratio));
        const gh = Math.max(64, Math.round(mediaRef.current.canvasHeight * ratio));

        const gifCanvas = document.createElement('canvas');
        gifCanvas.width = gw;
        gifCanvas.height = gh;
        const gifCtx = gifCanvas.getContext('2d', { willReadFrequently: true })!;
        const gifScratch = createRenderScratch();
        const frames: ImageData[] = [];

        const vid = videoElRef.current;
        const isRealVid = mediaRef.current.type === 'video' && !isDemoVideoRef.current && vid;
        const startT = isRealVid ? trimIn : 0;
        const spanT = isRealVid && trimOut > trimIn ? trimOut - trimIn : cfg.duration;

        for (let f = 0; f < totalFrames; f++) {
          const frac = f / Math.max(1, totalFrames - 1);
          const t = startT + frac * spanT;

          if (isDemoVideoRef.current) {
            const sctx = srcCanvas.getContext('2d')!;
            drawDemoMotionFrame(sctx, srcCanvas.width, srcCanvas.height, t);
          } else if (isRealVid && vid) {
            await new Promise<void>((resolve) => {
              const timer = window.setTimeout(resolve, 450);
              vid.addEventListener(
                'seeked',
                () => {
                  window.clearTimeout(timer);
                  resolve();
                },
                { once: true }
              );
              vid.currentTime = clamp(t, 0, Math.max(0.01, vid.duration - 0.02));
            });
            const sctx = srcCanvas.getContext('2d')!;
            sctx.clearRect(0, 0, srcCanvas.width, srcCanvas.height);
            sctx.drawImage(vid, 0, 0, srcCanvas.width, srcCanvas.height);
          }

          renderStudioFrame({
            srcCanvas,
            outCanvas: gifCanvas,
            maskCanvas,
            hasCustomMask: hasCustomMaskRef.current,
            state: stateRef.current,
            scratch: gifScratch,
            collectVector: false,
            forceTransparent: false,
            scaleFactor: ratio,
            animatedPhase: (f / gifFps) * (stateRef.current.stillMotion?.speed ?? 1) * 4,
          });
          frames.push(gifCtx.getImageData(0, 0, gw, gh));
          setExportProgress(10 + Math.round(((f + 1) / totalFrames) * 75));
          setExportMessage(`Rendering frame ${f + 1} / ${totalFrames}…`);
          await new Promise((r) => setTimeout(r, 0));
        }

        setExportMessage('Encoding animated GIF89a…');
        const delayCs = Math.max(4, Math.round(100 / gifFps));
        const gifBlob = encodeAnimatedGIF(frames, gw, gh, delayCs);
        downloadBlob(gifBlob, `${safeName}.gif`);
        setExportProgress(100);
        setExportMessage(`Downloaded ${safeName}.gif`);
        setExportStatusText(`Exported ${safeName}.gif`);
        showToast('success', `Exported animated ${safeName}.gif (${totalFrames} frames)`);
        return;
      }

      if (cfg.format === 'webm' || cfg.format === 'mp4') {
        const controller = new AbortController();
        exportAbortRef.current = controller;

        const preferMp4 = cfg.format === 'mp4' && recorderSupport.mp4;
        const result = await exportStudioVideo({
          cfg,
          media: mediaRef.current,
          state: stateRef.current,
          srcCanvas,
          maskCanvas,
          hasCustomMask: hasCustomMaskRef.current,
          videoEl: videoElRef.current,
          videoFile: videoFileRef.current,
          videoUrl: videoObjectUrlRef.current,
          isDemoVideo: isDemoVideoRef.current,
          videoDuration,
          trimIn,
          trimOut,
          preferMp4,
          signal: controller.signal,
          onProgress: (pct, msg) => {
            setExportProgress(pct);
            setExportMessage(msg);
          },
        });

        downloadBlob(result.blob, `${safeName}.${result.ext}`);
        setExportProgress(100);
        setExportMessage(
          `Downloaded ${safeName}.${result.ext} (${result.width}×${result.height}, ${result.fps}fps, ${result.duration.toFixed(1)}s)`
        );
        setExportStatusText(`Exported ${safeName}.${result.ext}`);
        showToast(
          'success',
          `Exported ${safeName}.${result.ext} (${result.width}×${result.height} @ ${result.fps}fps)`
        );
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setExportMessage('Export cancelled.');
        setExportStatusText('');
        showToast('info', 'Video export cancelled.');
      } else {
        const msg = err instanceof Error ? err.message : 'Export failed.';
        setExportMessage(msg);
        setExportStatusText('');
        showToast('error', msg);
      }
    } finally {
      exportAbortRef.current = null;
      setIsExporting(false);
    }
  }, [
    buildCurrentVectorSvg,
    ensureOffscreenCanvases,
    isExporting,
    recorderSupport.mp4,
    showToast,
    trimIn,
    trimOut,
    videoDuration,
  ]);

  const handleCancelExport = useCallback(() => {
    exportAbortRef.current?.abort();
  }, []);

  // Drag & Drop handlers on whole workspace
  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current += 1;
    if (e.dataTransfer.types.includes('Files')) {
      setIsDraggingFile(true);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'copy';
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current = Math.max(0, dragCounterRef.current - 1);
    if (dragCounterRef.current === 0) {
      setIsDraggingFile(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    dragCounterRef.current = 0;
    setIsDraggingFile(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      handleFileImport(file);
    }
  };

  const handleSelectEngine = (eng: EngineId) => {
    if (eng !== 'video' && isPlaying) stopPlayback();
    updateState((prev) => ({ ...prev, activeEngine: eng }), true);
  };

  const handleCycleBackdrop = () => {
    setBackdrop((prev) => {
      const idx = BACKDROP_ORDER.indexOf(prev);
      return BACKDROP_ORDER[(idx + 1) % BACKDROP_ORDER.length];
    });
  };

  const canUndo = history.index > 0;
  const canRedo = history.index < history.entries.length - 1;

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="studio-backdrop h-screen w-screen overflow-hidden flex flex-col text-slate-100"
    >
      {/* Hidden Real File Inputs */}
      <input
        ref={imageInputRef}
        data-testid="image-file-input"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml,image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileImport(f, 'image');
          e.target.value = '';
        }}
      />
      <input
        ref={videoInputRef}
        data-testid="video-file-input"
        type="file"
        accept="video/mp4,video/webm,video/quicktime,video/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleFileImport(f, 'video');
          e.target.value = '';
        }}
      />

      {/* PERMANENT HYBRID STUDIO TOP BAR */}
      <WorkspaceToolbar
        activeEnv={activeEnv}
        projectName={projectName}
        isProjectDirty={isProjectDirty}
        hasMedia={media.loaded}
        canUndo={canUndo}
        canRedo={canRedo}
        projectCount={savedProjects.length}
        onChangeEnv={(env) => {
          if (env !== 'studio' && isPlaying) stopPlayback();
          setActiveEnv(env);
        }}
        onRenameProject={handleRenameCurrentProject}
        onSaveProject={handleSaveProject}
        onNewProject={handleNewBlankProject}
        onImportImage={() => imageInputRef.current?.click()}
        onImportVideo={() => videoInputRef.current?.click()}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenExport={() => {
          setExportProgress(0);
          setExportMessage('');
          setExportModalOpen(true);
        }}
      />

      {/* ENVIRONMENT 1: STUDIO (Kept mounted so loaded media, canvases & zoom persist across tabs) */}
      <main
        data-testid="studio-environment"
        className={
          activeEnv === 'studio'
            ? 'flex-1 min-h-0 flex flex-col md:flex-row gap-2.5 p-2.5 overflow-hidden'
            : 'hidden'
        }
      >
        {/* DESKTOP LEFT PANEL — 5 Visual Families (236px) */}
        <EngineNavigator
          activeEngine={state.activeEngine}
          onSelectEngine={handleSelectEngine}
          onOpenExplore={() => setActiveEnv('explore')}
          className="hidden lg:flex w-[236px] shrink-0"
        />

        {/* CENTRAL PREVIEW WORKSPACE (Dominant on Desktop, Tablet, and Mobile) */}
        <div className="h-[44vh] min-h-[240px] md:h-auto md:flex-1 min-w-0 min-h-0 flex">
          <PreviewWorkspace
            media={media}
            state={state}
            backdrop={backdrop}
            zoom={zoom}
            isFitZoom={isFitZoom}
            pan={pan}
            isDraggingFile={isDraggingFile}
            isFullscreen={isFullscreen}
            isProcessing={isProcessing}
            isPlaying={isPlaying}
            videoCurrentTime={videoCurrentTime}
            videoDuration={videoDuration}
            trimIn={trimIn}
            trimOut={trimOut}
            isDemoVideo={isDemoVideo}
            stageContainerRef={stageContainerRef}
            outputCanvasRef={outputCanvasRef}
            originalCanvasRef={originalCanvasRef}
            overlayCanvasRef={overlayCanvasRef}
            onImportImage={() => imageInputRef.current?.click()}
            onImportVideo={() => videoInputRef.current?.click()}
            onLoadSample={handleLoadSample}
            onOpenExplore={() => setActiveEnv('explore')}
            onSetViewMode={(mode: ViewMode) =>
              updateState((prev) => ({ ...prev, viewMode: mode }), false)
            }
            onSetSplitRatio={(ratio) =>
              setState((prev) => ({ ...prev, splitRatio: ratio }))
            }
            onCycleBackdrop={handleCycleBackdrop}
            onZoomIn={() => {
              setIsFitZoom(false);
              setZoom((z) => clamp(Number((z * 1.18).toFixed(2)), 0.25, 6));
            }}
            onZoomOut={() => {
              setIsFitZoom(false);
              setZoom((z) => clamp(Number((z / 1.18).toFixed(2)), 0.25, 6));
            }}
            onZoomFit={() => {
              setZoom(1);
              setIsFitZoom(true);
              setPan({ x: 0, y: 0 });
            }}
            onWheelZoom={(deltaY) => {
              setIsFitZoom(false);
              setZoom((z) => clamp(Number((z * (deltaY < 0 ? 1.1 : 0.91)).toFixed(2)), 0.25, 6));
            }}
            onSetZoom={(nextZoom) => {
              setIsFitZoom(false);
              setZoom(clamp(Number(nextZoom.toFixed(3)), 0.25, 6));
            }}
            onSetPan={setPan}
            onToggleFullscreen={handleToggleFullscreen}
            onTogglePlay={handleTogglePlay}
            onSeekVideo={handleSeekVideo}
            onStepFrame={handleStepFrame}
            onChangeTrim={(i, o) => {
              setTrimIn(i);
              setTrimOut(o);
            }}
            onMaskPointerDown={handleMaskPointerDown}
            onMaskPointerMove={handleMaskPointerMove}
            onMaskPointerUp={handleMaskPointerUp}
            onMaskPointerCancel={handleMaskPointerCancel}
            canUndoMask={canUndoMask}
            canRedoMask={canRedoMask}
            onUndoMask={handleUndoMask}
            onRedoMask={handleRedoMask}
            isMaskDrawing={isMaskDrawing}
            polygonPointCount={polygonPointCount}
            onFinishPolygon={handleFinishPolygon}
            onCancelPolygon={handleCancelPolygon}
          />
        </div>

        {/* DESKTOP RIGHT PANEL — Contextual Properties Inspector (308px) */}
        <PropertiesInspector
          state={state}
          customPresets={customPresets}
          selectedPresetId={selectedPresetId}
          hasMedia={media.loaded}
          onUpdateState={updateState}
          onCommitHistory={commitHistory}
          onResetEngine={handleResetEngine}
          onApplyPreset={handleApplyPreset}
          onOpenSavePreset={() => setPresetModalOpen(true)}
          onDeleteCustomPreset={handleDeleteCustomPreset}
          onOpenExplore={() => setActiveEnv('explore')}
          onExtractPalette={handleExtractPalette}
          onAutoDetectSubject={handleAutoDetectSubject}
          onMaskAction={handleMaskAction}
          onImportVideo={() => videoInputRef.current?.click()}
          onLoadDemoMotion={() => handleLoadSample('demo_video')}
          className="hidden lg:flex w-[308px] shrink-0"
        />

        {/* TABLET (md: 296px right drawer) & MOBILE (< md: bottom sheet drawer) */}
        <div className="lg:hidden flex-1 md:flex-initial md:w-[296px] md:shrink-0 min-h-0 flex flex-col gap-2 overflow-hidden">
          <div className="glass-panel rounded-xl p-1 flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="drawer-tab-engines"
              onClick={() => setDrawerTab('engines')}
              className={`flex-1 h-9 md:h-8 rounded-lg text-[12px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                drawerTab === 'engines'
                  ? 'bg-[#6EA8FE]/18 text-white border border-[#6EA8FE]/40'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Engines</span>
            </button>
            <button
              type="button"
              data-testid="drawer-tab-properties"
              onClick={() => setDrawerTab('properties')}
              className={`flex-1 h-9 md:h-8 rounded-lg text-[12px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                drawerTab === 'properties'
                  ? 'bg-[#6EA8FE]/18 text-white border border-[#6EA8FE]/40'
                  : 'text-slate-400 hover:text-white border border-transparent'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Properties</span>
            </button>
          </div>

          {drawerTab === 'engines' ? (
            <EngineNavigator
              activeEngine={state.activeEngine}
              onSelectEngine={(eng) => {
                handleSelectEngine(eng);
                setDrawerTab('properties');
              }}
              onOpenExplore={() => setActiveEnv('explore')}
              className="flex-1 min-h-0"
            />
          ) : (
            <PropertiesInspector
              state={state}
              customPresets={customPresets}
              selectedPresetId={selectedPresetId}
              hasMedia={media.loaded}
              onUpdateState={updateState}
              onCommitHistory={commitHistory}
              onResetEngine={handleResetEngine}
              onApplyPreset={handleApplyPreset}
              onOpenSavePreset={() => setPresetModalOpen(true)}
              onDeleteCustomPreset={handleDeleteCustomPreset}
              onOpenExplore={() => setActiveEnv('explore')}
              onExtractPalette={handleExtractPalette}
              onAutoDetectSubject={handleAutoDetectSubject}
              onMaskAction={handleMaskAction}
              onImportVideo={() => videoInputRef.current?.click()}
              onLoadDemoMotion={() => handleLoadSample('demo_video')}
              className="flex-1 min-h-0"
            />
          )}
        </div>
      </main>

      {/* ENVIRONMENT 2: EXPLORE VISUAL DISCOVERY GALLERY */}
      {activeEnv === 'explore' && (
        <ExploreGallery
          hasStudioImage={media.loaded && media.type === 'image'}
          studioMediaVersion={studioMediaVersion}
          srcCanvasRef={srcCanvasRef}
          activePresetId={selectedPresetId}
          onApplyPreset={handleApplyExplorePreset}
        />
      )}

      {/* ENVIRONMENT 3: PROJECTS LIBRARY */}
      {activeEnv === 'projects' && (
        <ProjectLibrary
          projects={savedProjects}
          currentProjectId={currentProjectId}
          hasMedia={media.loaded}
          onOpenProject={handleOpenProject}
          onSaveCurrentProject={handleSaveProject}
          onNewBlankProject={handleNewBlankProject}
          onRenameProject={handleRenameSavedProject}
          onDuplicateProject={handleDuplicateProject}
          onDeleteProject={handleDeleteProject}
          onExportProjectJson={handleExportProjectJson}
          onImportProjectJson={handleImportProjectJson}
          onGoToStudio={() => setActiveEnv('studio')}
          onGoToExplore={() => setActiveEnv('explore')}
        />
      )}

      {/* DESKTOP & TABLET BOTTOM STATUS BAR */}
      {activeEnv === 'studio' && (
        <BottomStatusBar
          activeEngine={state.activeEngine}
          hasMedia={media.loaded}
          isProcessing={isProcessing}
          statusText={statusText}
          exportStatusText={exportStatusText}
          metrics={metrics}
          media={media}
          zoom={zoom}
          isFitZoom={isFitZoom}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onResetEngine={handleResetEngine}
          onZoomFit={() => {
            setZoom(1);
            setIsFitZoom(true);
            setPan({ x: 0, y: 0 });
          }}
          onCopyAscii={handleCopyAscii}
        />
      )}

      {/* MOBILE BOTTOM ENVIRONMENT BAR (< 768px) */}
      <nav
        aria-label="Mobile Navigation"
        className="md:hidden glass-bar h-[50px] shrink-0 border-t px-2 flex items-center justify-around z-40 select-none"
      >
        {(
          [
            { id: 'studio', label: 'Studio', icon: <Layers className="w-4 h-4" /> },
            { id: 'explore', label: 'Explore', icon: <Compass className="w-4 h-4" /> },
            {
              id: 'projects',
              label: savedProjects.length > 0 ? `Projects (${savedProjects.length})` : 'Projects',
              icon: <FolderOpen className="w-4 h-4" />,
            },
          ] as { id: WorkspaceEnv; label: string; icon: React.ReactNode }[]
        ).map((item) => {
          const active = activeEnv === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`mobile-nav-${item.id}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => {
                if (item.id !== 'studio' && isPlaying) stopPlayback();
                setActiveEnv(item.id);
              }}
              className={`flex-1 h-10 rounded-xl flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                active ? 'text-[#87BAFF]' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* EXPORT MODAL */}
      <ExportModal
        open={exportModalOpen}
        config={state.exportCfg}
        media={media}
        videoDuration={videoDuration}
        trimIn={trimIn}
        trimOut={trimOut}
        isExporting={isExporting}
        exportProgress={exportProgress}
        exportMessage={exportMessage}
        mp4Supported={recorderSupport.mp4}
        webmSupported={recorderSupport.webm}
        onChangeConfig={(patch) =>
          setState((prev) => ({
            ...prev,
            exportCfg: { ...prev.exportCfg, ...patch },
          }))
        }
        onClose={() => setExportModalOpen(false)}
        onRunExport={handleRunExport}
        onCancelExport={handleCancelExport}
      />

      {/* SAVE CUSTOM PRESET MODAL */}
      <PresetModal
        open={presetModalOpen}
        activeEngine={state.activeEngine}
        onClose={() => setPresetModalOpen(false)}
        onSave={handleSavePreset}
      />

      {/* NON-BLOCKING GLASS TOAST NOTIFICATION */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          data-testid="studio-toast"
          className="fixed top-14 md:top-auto md:bottom-12 left-1/2 -translate-x-1/2 z-50 glass-floating rounded-xl px-3.5 py-2 flex items-center gap-2 text-[12.5px] max-w-[92vw]"
        >
          {toast.kind === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : toast.kind === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-[#7DB8FF] shrink-0" />
          )}
          <span className="text-slate-100 truncate">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-white ml-0.5 shrink-0 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
