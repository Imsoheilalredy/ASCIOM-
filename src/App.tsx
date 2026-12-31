import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Info, Sliders, Sparkles, X } from 'lucide-react';
import { SAMPLE_PORTRAIT_DATA_URI } from './assets/asciomAssets';
import { BottomBar } from './components/BottomBar';
import { CentralPreview } from './components/CentralPreview';
import { ExportModal } from './components/ExportModal';
import { LeftEnginePanel } from './components/LeftEnginePanel';
import { PresetModal } from './components/PresetModal';
import { RightSettingsPanel } from './components/RightSettingsPanel';
import { TopBar } from './components/TopBar';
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
  ENGINE_CATALOG,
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
import type {
  CustomPreset,
  EngineId,
  ExportConfig,
  GridMetrics,
  MediaInfo,
  StudioState,
  ViewMode,
} from './engine/types';

const CUSTOM_PRESETS_STORAGE_KEY = 'asciom_studio_custom_presets_v1';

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
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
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

  const [metrics, setMetrics] = useState<GridMetrics>({ cols: 0, rows: 0, renderMs: 0 });
  const [statusText, setStatusText] = useState<string>('Ready — Import an image or video to begin');
  const [zoom, setZoom] = useState<number>(1);
  const [isFitZoom, setIsFitZoom] = useState<boolean>(true);
  const [pan, setPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingFile, setIsDraggingFile] = useState<boolean>(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);
  const [mobileTab, setMobileTab] = useState<'engines' | 'settings'>('settings');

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
  const hasCustomMaskRef = useRef<boolean>(false);
  const lastAsciiTextRef = useRef<string>('');
  const dragCounterRef = useRef<number>(0);
  const toastTimerRef = useRef<number | null>(null);

  // Mask drawing pointer state
  const maskDrawRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    points: { x: number; y: number }[];
  }>({
    active: false,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    points: [],
  });

  const showToast = useCallback((kind: ToastNotice['kind'], message: string) => {
    setToast({ id: Date.now(), kind, message });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4400);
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
    if (!hasCustomMaskRef.current) return;

    const mctx = maskCanvas.getContext('2d', { willReadFrequently: true });
    if (!mctx) return;
    const mImg = mctx.getImageData(0, 0, maskCanvas.width, maskCanvas.height);
    const out = octx.createImageData(overlay.width, overlay.height);
    const md = mImg.data;
    const od = out.data;
    for (let i = 0; i < md.length; i += 4) {
      if (md[i] > 128) {
        od[i] = 94;
        od[i + 1] = 162;
        od[i + 2] = 255;
        od[i + 3] = 52;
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

      const engName =
        ENGINE_CATALOG.find((e) => e.id === curState.activeEngine)?.name ?? 'ASCIOM';
      setStatusText(`${engName} • ${res.renderMs}ms`);

      if (curState.activeEngine === 'compose' && curState.compose.showMaskOverlay) {
        drawMaskOverlay();
      }
    },
    [drawMaskOverlay, ensureOffscreenCanvases]
  );

  // Trigger on-demand render whenever state or media changes (zero idle RAF loop!)
  useEffect(() => {
    if (!media.loaded) return;
    const rafId = window.requestAnimationFrame(() => {
      renderFrameNow(demoTimeRef.current);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, [state, media, renderFrameNow]);

  // Continuous playback loop ONLY when video or demo motion is actively playing
  useEffect(() => {
    if (!isPlaying || !media.loaded) return;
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
  }, [isPlaying, media.loaded, trimIn, trimOut, ensureOffscreenCanvases, renderFrameNow]);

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
    showToast('info', 'Reset active engine to default settings');
  }, [updateState, showToast]);

  const handleResetAll = useCallback(() => {
    const defaults = createDefaultStudioState();
    setState(defaults);
    setHistory((h) => pushHistoryState(h, defaults));
    setSelectedPresetId('');
    setZoom(1);
    setIsFitZoom(true);
    setPan({ x: 0, y: 0 });
    showToast('info', 'Workspace settings reset to defaults');
  }, [showToast]);

  const stopPlayback = useCallback(() => {
    setIsPlaying(false);
    if (videoElRef.current && !videoElRef.current.paused) {
      videoElRef.current.pause();
    }
  }, []);

  const resetMaskForDimensions = useCallback((w: number, h: number) => {
    ensureOffscreenCanvases();
    const maskCanvas = maskCanvasRef.current!;
    maskCanvas.width = w;
    maskCanvas.height = h;
    const mctx = maskCanvas.getContext('2d')!;
    mctx.fillStyle = '#ffffff';
    mctx.fillRect(0, 0, w, h);
    hasCustomMaskRef.current = false;
    if (overlayCanvasRef.current) {
      overlayCanvasRef.current.width = w;
      overlayCanvasRef.current.height = h;
      const octx = overlayCanvasRef.current.getContext('2d');
      octx?.clearRect(0, 0, w, h);
    }
  }, [ensureOffscreenCanvases]);

  // Load Image from Data URL or Object URL
  const loadImageFromSource = useCallback(
    (srcUrl: string, displayName: string, fileSizeBytes?: number, revokeAfter = false) => {
      stopPlayback();
      setIsDemoVideo(false);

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
          fileSizeBytes,
        });
        setStatusText(`Loaded ${displayName}`);
        if (revokeAfter) URL.revokeObjectURL(srcUrl);
      };

      img.onerror = () => {
        if (revokeAfter) URL.revokeObjectURL(srcUrl);
        showToast(
          'error',
          `Could not decode "${displayName}". Please ensure the file is a valid PNG, JPG, WebP, GIF, or SVG image.`
        );
      };
      img.src = srcUrl;
    },
    [ensureOffscreenCanvases, resetMaskForDimensions, showToast, stopPlayback]
  );

  // Load real Video File
  const loadVideoFile = useCallback(
    (file: File) => {
      stopPlayback();
      setIsDemoVideo(false);

      if (videoObjectUrlRef.current) {
        URL.revokeObjectURL(videoObjectUrlRef.current);
      }
      const url = URL.createObjectURL(file);
      videoObjectUrlRef.current = url;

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
        updateState((prev) => ({ ...prev, activeEngine: 'video' }), true);
        showToast('success', `Loaded video "${file.name}" (${dur.toFixed(1)}s)`);
      };

      vid.onerror = () => {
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

      if (check.kind === 'video') {
        loadVideoFile(file);
        return;
      }

      // Image (including SVG)
      const isSvg = file.type === 'image/svg+xml' || file.name.toLowerCase().endsWith('.svg');
      if (isSvg) {
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === 'string') {
            const svgBlob = new Blob([reader.result], { type: 'image/svg+xml;charset=utf-8' });
            const url = URL.createObjectURL(svgBlob);
            loadImageFromSource(url, file.name, file.size, true);
          }
        };
        reader.onerror = () => showToast('error', `Failed to read SVG file "${file.name}".`);
        reader.readAsText(file);
      } else {
        const url = URL.createObjectURL(file);
        loadImageFromSource(url, file.name, file.size, true);
      }
    },
    [loadImageFromSource, loadVideoFile, showToast]
  );

  // Load Built-in Studio Samples
  const handleLoadSample = useCallback(
    (kind: 'portrait' | 'arch' | 'prism' | 'demo_video') => {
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
        updateState((prev) => ({ ...prev, activeEngine: 'video' }), true);
        setIsPlaying(true);
        showToast('info', 'Started Demo Motion Loop in ASCII Video engine');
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

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (inField) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        if (inField) return;
        e.preventDefault();
        handleRedo();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'o') {
        e.preventDefault();
        imageInputRef.current?.click();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        if (!mediaRef.current.loaded) return;
        e.preventDefault();
        setExportModalOpen(true);
      } else if (!inField && mediaRef.current.loaded) {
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
  }, [handleRedo, handleUndo]);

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

  // Composition Mask handlers
  const handleMaskPointerDown = useCallback(
    (x: number, y: number) => {
      ensureOffscreenCanvases();
      const maskCanvas = maskCanvasRef.current!;
      const srcCanvas = srcCanvasRef.current!;
      const mctx = maskCanvas.getContext('2d')!;
      const tool = stateRef.current.compose.tool;

      if (!hasCustomMaskRef.current && tool !== 'eraser') {
        mctx.fillStyle = '#000000';
        mctx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
        hasCustomMaskRef.current = true;
      } else if (tool === 'eraser') {
        hasCustomMaskRef.current = true;
      }

      if (tool === 'wand') {
        magicWandFillMask(srcCanvas, maskCanvas, x, y, stateRef.current.compose.wandTolerance);
        renderFrameNow();
        return;
      }

      maskDrawRef.current = {
        active: true,
        startX: x,
        startY: y,
        lastX: x,
        lastY: y,
        points: [{ x, y }],
      };

      if (tool === 'brush' || tool === 'eraser') {
        mctx.save();
        mctx.fillStyle = tool === 'eraser' ? '#000000' : '#ffffff';
        mctx.beginPath();
        mctx.arc(x, y, stateRef.current.compose.brushSize / 2, 0, Math.PI * 2);
        mctx.fill();
        mctx.restore();
        renderFrameNow();
      }
    },
    [ensureOffscreenCanvases, renderFrameNow]
  );

  const handleMaskPointerMove = useCallback(
    (x: number, y: number) => {
      if (!maskDrawRef.current.active) return;
      const maskCanvas = maskCanvasRef.current;
      const overlay = overlayCanvasRef.current;
      if (!maskCanvas || !overlay) return;

      const tool = stateRef.current.compose.tool;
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
        maskDrawRef.current.lastX = x;
        maskDrawRef.current.lastY = y;
        renderFrameNow();
      } else {
        maskDrawRef.current.lastX = x;
        maskDrawRef.current.lastY = y;
        maskDrawRef.current.points.push({ x, y });

        // Live shape preview on overlay canvas
        const octx = overlay.getContext('2d')!;
        drawMaskOverlay();
        octx.save();
        octx.strokeStyle = '#7DB8FF';
        octx.fillStyle = 'rgba(94,162,255,0.22)';
        octx.lineWidth = 2;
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
          const pts = maskDrawRef.current.points;
          octx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) octx.lineTo(pts[i].x, pts[i].y);
          octx.closePath();
        }
        octx.fill();
        octx.stroke();
        octx.restore();
      }
    },
    [drawMaskOverlay, renderFrameNow]
  );

  const handleMaskPointerUp = useCallback(
    (x: number, y: number) => {
      if (!maskDrawRef.current.active) return;
      maskDrawRef.current.active = false;
      const maskCanvas = maskCanvasRef.current;
      if (!maskCanvas) return;

      const tool = stateRef.current.compose.tool;
      if (tool !== 'brush' && tool !== 'eraser' && tool !== 'wand') {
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
        renderFrameNow();
      }
    },
    [renderFrameNow]
  );

  const handleAutoDetectSubject = useCallback(() => {
    if (!srcCanvasRef.current || !maskCanvasRef.current) return;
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
  }, [renderFrameNow, showToast]);

  const handleMaskAction = useCallback(
    (op: 'invert' | 'expand' | 'contract' | 'feather' | 'clear') => {
      if (!maskCanvasRef.current) return;
      modifyMaskCanvas(maskCanvasRef.current, op, stateRef.current.compose.feather);
      hasCustomMaskRef.current = op !== 'clear';
      renderFrameNow();
    },
    [renderFrameNow]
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

  // Preset Handlers
  const handleApplyPreset = useCallback(
    (presetId: string) => {
      const builtin = BUILTIN_PRESETS.find((p) => p.id === presetId);
      if (builtin) {
        setState((prev) => {
          const next = builtin.apply(prev);
          setHistory((h) => pushHistoryState(h, next));
          return next;
        });
        setSelectedPresetId(presetId);
        showToast('info', `Applied preset "${builtin.name}"`);
        return;
      }
      const custom = customPresets.find((p) => p.id === presetId);
      if (custom) {
        const cloned = JSON.parse(JSON.stringify(custom.state)) as StudioState;
        setState(cloned);
        setHistory((h) => pushHistoryState(h, cloned));
        setSelectedPresetId(presetId);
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

  // Copy ASCII plain text
  const handleCopyAscii = useCallback(() => {
    const text = lastAsciiTextRef.current;
    if (!text.trim()) {
      showToast('info', 'Current geometric mode has no plain-text ASCII glyphs; switch to an ASCII typography engine.');
      return;
    }
    navigator.clipboard
      ?.writeText(text)
      .then(() => showToast('success', 'Copied ASCII artwork text to clipboard'))
      .catch(() => showToast('error', 'Clipboard write permission was blocked by the browser.'));
  }, [showToast]);

  // Build genuine vector SVG string (zero raster <image> tags)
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

  const handleQuickExportSvg = useCallback(() => {
    if (!mediaRef.current.loaded) return;
    const cfg = stateRef.current.exportCfg;
    const svg = buildCurrentVectorSvg(cfg);
    const name = (cfg.filename.trim() || 'asciom_vector').replace(/[^a-zA-Z0-9_-]/g, '_');
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${name}.svg`);
    showToast('success', `Exported editable vector ${name}.svg`);
  }, [buildCurrentVectorSvg, showToast]);

  // Full Export Pipeline (PNG, JPEG, WebP, SVG, TXT, GIF, WebM, MP4)
  const handleRunExport = useCallback(async () => {
    if (!mediaRef.current.loaded || isExporting) return;
    const cfg = stateRef.current.exportCfg;
    const safeName = (cfg.filename.trim() || 'asciom_studio_export').replace(/[^a-zA-Z0-9_-]/g, '_');

    setIsExporting(true);
    setExportProgress(12);
    setExportMessage(`Preparing ${cfg.format.toUpperCase()} export…`);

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
            animatedPhase: f * 0.45,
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
        showToast('success', `Exported animated ${safeName}.gif (${totalFrames} frames)`);
        return;
      }

      if (cfg.format === 'webm' || cfg.format === 'mp4') {
        const outCanvas = outputCanvasRef.current;
        if (!outCanvas || typeof MediaRecorder === 'undefined' || !outCanvas.captureStream) {
          throw new Error('Video recording is not supported in this browser.');
        }

        const preferMp4 = cfg.format === 'mp4' && recorderSupport.mp4;
        const mimeCandidates = preferMp4
          ? ['video/mp4;codecs=avc1', 'video/mp4']
          : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
        const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
        const actualExt = chosenMime.includes('mp4') ? 'mp4' : 'webm';

        const fps = clamp(cfg.fps, 10, 30);
        const stream = outCanvas.captureStream(fps);
        const chunks: BlobPart[] = [];
        const recorder = chosenMime
          ? new MediaRecorder(stream, { mimeType: chosenMime, videoBitsPerSecond: 4_500_000 })
          : new MediaRecorder(stream);

        recorder.ondataavailable = (ev) => {
          if (ev.data && ev.data.size > 0) chunks.push(ev.data);
        };

        const donePromise = new Promise<Blob>((resolve) => {
          recorder.onstop = () => {
            resolve(new Blob(chunks, { type: chosenMime || 'video/webm' }));
          };
        });

        const totalMs = Math.max(1000, Math.round(cfg.duration * 1000));
        recorder.start(200);

        const startedAt = performance.now();
        let phase = 0;
        const vid = videoElRef.current;
        const wasPlaying = isPlayingRef.current;
        if (mediaRef.current.type === 'video' && !isDemoVideoRef.current && vid) {
          vid.currentTime = trimIn;
          await vid.play().catch(() => {});
        }

        while (performance.now() - startedAt < totalMs) {
          const elapsed = performance.now() - startedAt;
          phase += 0.25;
          if (isDemoVideoRef.current) {
            const sctx = srcCanvas.getContext('2d')!;
            drawDemoMotionFrame(sctx, srcCanvas.width, srcCanvas.height, elapsed / 1000);
          } else if (mediaRef.current.type === 'video' && vid && vid.readyState >= 2) {
            const sctx = srcCanvas.getContext('2d')!;
            sctx.drawImage(vid, 0, 0, srcCanvas.width, srcCanvas.height);
          }
          renderFrameNow(phase);
          setExportProgress(Math.min(96, Math.round((elapsed / totalMs) * 95)));
          setExportMessage(`Recording ${actualExt.toUpperCase()} (${(elapsed / 1000).toFixed(1)}s / ${cfg.duration.toFixed(1)}s)…`);
          await new Promise((r) => setTimeout(r, Math.round(1000 / fps)));
        }

        recorder.stop();
        if (vid && !wasPlaying) vid.pause();
        const videoBlob = await donePromise;
        downloadBlob(videoBlob, `${safeName}.${actualExt}`);
        setExportProgress(100);
        setExportMessage(`Downloaded ${safeName}.${actualExt}`);
        showToast('success', `Exported ${safeName}.${actualExt}`);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Export failed.';
      setExportMessage(msg);
      showToast('error', msg);
    } finally {
      setIsExporting(false);
    }
  }, [
    buildCurrentVectorSvg,
    ensureOffscreenCanvases,
    isExporting,
    recorderSupport.mp4,
    renderFrameNow,
    showToast,
    trimIn,
    trimOut,
  ]);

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

      {/* PERMANENT TOP BAR */}
      <TopBar
        hasMedia={media.loaded}
        canUndo={canUndo}
        canRedo={canRedo}
        viewMode={state.viewMode}
        checkerBg={state.checkerBg}
        onImportImage={() => imageInputRef.current?.click()}
        onImportVideo={() => videoInputRef.current?.click()}
        onLoadSample={handleLoadSample}
        onOpenExport={() => {
          setExportProgress(0);
          setExportMessage('');
          setExportModalOpen(true);
        }}
        onQuickExportSvg={handleQuickExportSvg}
        onCopyAscii={handleCopyAscii}
        onOpenSavePreset={() => setPresetModalOpen(true)}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onResetEngine={handleResetEngine}
        onResetAll={handleResetAll}
        onSetViewMode={(mode: ViewMode) =>
          updateState((prev) => ({ ...prev, viewMode: mode }), false)
        }
        onToggleChecker={() =>
          updateState((prev) => ({ ...prev, checkerBg: !prev.checkerBg }), false)
        }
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
        onToggleFullscreen={handleToggleFullscreen}
      />

      {/* FIXED 3-COLUMN DESKTOP WORKSPACE / RESPONSIVE MOBILE WORKSPACE */}
      <main className="flex-1 min-h-0 flex flex-col lg:flex-row gap-2.5 p-2.5 overflow-hidden">
        {/* DESKTOP LEFT PANEL — Fixed 248px width */}
        <LeftEnginePanel
          activeEngine={state.activeEngine}
          onSelectEngine={(eng: EngineId) => {
            if (eng !== 'video' && isPlaying) stopPlayback();
            updateState((prev) => ({ ...prev, activeEngine: eng }), true);
          }}
          className="hidden lg:flex w-[248px] shrink-0"
        />

        {/* PERMANENT CENTRAL PREVIEW */}
        <div className="h-[44vh] min-h-[250px] lg:h-auto lg:flex-1 min-w-0 min-h-0 flex">
          <CentralPreview
            media={media}
            state={state}
            zoom={zoom}
            isFitZoom={isFitZoom}
            pan={pan}
            isDraggingFile={isDraggingFile}
            isFullscreen={isFullscreen}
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
            onSetViewMode={(mode) =>
              updateState((prev) => ({ ...prev, viewMode: mode }), false)
            }
            onSetSplitRatio={(ratio) =>
              setState((prev) => ({ ...prev, splitRatio: ratio }))
            }
            onToggleChecker={() =>
              updateState((prev) => ({ ...prev, checkerBg: !prev.checkerBg }), false)
            }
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
          />
        </div>

        {/* DESKTOP RIGHT PANEL — Fixed 312px width */}
        <RightSettingsPanel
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
          onExtractPalette={handleExtractPalette}
          onAutoDetectSubject={handleAutoDetectSubject}
          onMaskAction={handleMaskAction}
          onImportVideo={() => videoInputRef.current?.click()}
          onLoadDemoMotion={() => handleLoadSample('demo_video')}
          className="hidden lg:flex w-[312px] shrink-0"
        />

        {/* TABLET & MOBILE TABBED PANEL DRAWER (< 1024px) */}
        <div className="lg:hidden flex-1 min-h-0 flex flex-col gap-2 overflow-hidden">
          <div className="glass-panel rounded-xl p-1 flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="mobile-tab-engines"
              onClick={() => setMobileTab('engines')}
              className={`flex-1 h-8 rounded-lg text-[12px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                mobileTab === 'engines'
                  ? 'bg-[#5EA2FF]/15 text-white border border-[#5EA2FF]/35'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Engines (9)</span>
            </button>
            <button
              type="button"
              data-testid="mobile-tab-settings"
              onClick={() => setMobileTab('settings')}
              className={`flex-1 h-8 rounded-lg text-[12px] font-medium flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                mobileTab === 'settings'
                  ? 'bg-[#5EA2FF]/15 text-white border border-[#5EA2FF]/35'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Sliders className="w-3.5 h-3.5" />
              <span>Settings</span>
            </button>
          </div>

          {mobileTab === 'engines' ? (
            <LeftEnginePanel
              activeEngine={state.activeEngine}
              onSelectEngine={(eng: EngineId) => {
                if (eng !== 'video' && isPlaying) stopPlayback();
                updateState((prev) => ({ ...prev, activeEngine: eng }), true);
                setMobileTab('settings');
              }}
              className="flex-1 min-h-0"
            />
          ) : (
            <RightSettingsPanel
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

      {/* PERMANENT BOTTOM BAR */}
      <BottomBar
        hasMedia={media.loaded}
        canUndo={canUndo}
        canRedo={canRedo}
        statusText={statusText}
        metrics={metrics}
        media={media}
        zoom={zoom}
        isFitZoom={isFitZoom}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onResetEngine={handleResetEngine}
        onZoomFit={() => {
          setZoom(1);
          setIsFitZoom(true);
          setPan({ x: 0, y: 0 });
        }}
        onCopyAscii={handleCopyAscii}
        onQuickExportSvg={handleQuickExportSvg}
        onOpenExport={() => {
          setExportProgress(0);
          setExportMessage('');
          setExportModalOpen(true);
        }}
      />

      {/* EXPORT MODAL */}
      <ExportModal
        open={exportModalOpen}
        config={state.exportCfg}
        media={media}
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
      />

      {/* SAVE PRESET MODAL */}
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
          className="fixed bottom-14 left-1/2 -translate-x-1/2 z-50 glass-floating rounded-xl px-3.5 py-2.5 flex items-center gap-2.5 text-[12.5px] max-w-[92vw]"
        >
          {toast.kind === 'error' ? (
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
          ) : toast.kind === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          ) : (
            <Info className="w-4 h-4 text-[#7DB8FF] shrink-0" />
          )}
          <span className="text-slate-100">{toast.message}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-slate-400 hover:text-white ml-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}
