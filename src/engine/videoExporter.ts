import { clamp } from './colorUtils';
import { drawDemoMotionFrame } from './defaults';
import { createRenderScratch, renderStudioFrame } from './renderPipeline';
import type {
  ExportConfig,
  MediaInfo,
  StudioState,
  VideoQualityPreset,
  VideoResolutionPreset,
} from './types';

export interface VideoExportRange {
  startTime: number;
  duration: number;
  mode: 'full' | 'trim' | 'custom';
}

export interface VideoOutputDimensions {
  width: number;
  height: number;
  scaleFactor: number;
}

export interface ExportVideoParams {
  cfg: ExportConfig;
  media: MediaInfo;
  state: StudioState;
  srcCanvas: HTMLCanvasElement;
  maskCanvas: HTMLCanvasElement;
  hasCustomMask: boolean;
  videoEl: HTMLVideoElement | null;
  isDemoVideo: boolean;
  videoDuration: number;
  trimIn: number;
  trimOut: number;
  preferMp4: boolean;
  signal?: AbortSignal;
  onProgress?: (percent: number, message: string) => void;
}

export interface ExportVideoResult {
  blob: Blob;
  ext: 'webm' | 'mp4';
  width: number;
  height: number;
  fps: number;
  duration: number;
  totalFrames: number;
  method: 'webcodecs' | 'mediarecorder';
}

function makeEven(n: number): number {
  const rounded = Math.max(64, Math.round(n));
  return rounded % 2 === 0 ? rounded : rounded + 1;
}

export function resolveVideoOutputDimensions(
  media: MediaInfo,
  preset: VideoResolutionPreset = 'source'
): VideoOutputDimensions {
  const baseW = Math.max(64, media.canvasWidth || 800);
  const baseH = Math.max(64, media.canvasHeight || 450);
  const natW = Math.max(64, media.naturalWidth || baseW);
  const natH = Math.max(64, media.naturalHeight || baseH);
  const aspect = baseW / baseH;

  let targetW = baseW;
  let targetH = baseH;

  if (preset === 'preview') {
    targetW = baseW;
    targetH = baseH;
  } else if (preset === 'source') {
    // Cap at 1920px long edge so mobile GPUs/encoders remain stable while preserving crisp HD
    const maxEdge = 1920;
    const longEdge = Math.max(natW, natH);
    const ratio = longEdge > maxEdge ? maxEdge / longEdge : 1;
    targetW = natW * ratio;
    targetH = natH * ratio;
  } else {
    const maxEdge = preset === '1080p' ? 1920 : 1280;
    const shortCap = preset === '1080p' ? 1080 : 720;
    if (aspect >= 1) {
      targetW = Math.min(maxEdge, Math.round(shortCap * aspect));
      targetH = targetW / aspect;
    } else {
      targetH = Math.min(maxEdge, Math.round(shortCap / aspect));
      targetW = targetH * aspect;
    }
  }

  const width = makeEven(targetW);
  const height = makeEven(targetH);
  const scaleFactor = width / baseW;
  return { width, height, scaleFactor };
}

export function resolveVideoExportRange(
  cfg: ExportConfig,
  mediaType: 'image' | 'video',
  videoDuration: number,
  trimIn: number,
  trimOut: number
): VideoExportRange {
  const mode = cfg.videoRangeMode ?? (mediaType === 'video' ? 'full' : 'custom');
  const hasRealDuration = mediaType === 'video' && Number.isFinite(videoDuration) && videoDuration > 0.1;

  if (!hasRealDuration) {
    return {
      startTime: 0,
      duration: clamp(cfg.duration || 5, 0.5, 300),
      mode: 'custom',
    };
  }

  if (mode === 'full') {
    return {
      startTime: 0,
      duration: Math.max(0.2, videoDuration),
      mode: 'full',
    };
  }

  if (mode === 'trim') {
    const safeIn = clamp(trimIn, 0, Math.max(0, videoDuration - 0.1));
    const safeOut = clamp(trimOut > safeIn ? trimOut : videoDuration, safeIn + 0.1, videoDuration);
    return {
      startTime: safeIn,
      duration: Math.max(0.2, safeOut - safeIn),
      mode: 'trim',
    };
  }

  const safeIn = clamp(trimIn, 0, Math.max(0, videoDuration - 0.1));
  const maxAvail = Math.max(0.2, videoDuration - safeIn);
  return {
    startTime: safeIn,
    duration: clamp(cfg.duration || maxAvail, 0.5, maxAvail),
    mode: 'custom',
  };
}

export function resolveVideoBitrate(
  width: number,
  height: number,
  fps: number,
  quality: VideoQualityPreset = 'high'
): number {
  const pixels = width * height;
  const refFactor = clamp((pixels / (1280 * 720)) * (fps / 30), 0.65, 2.6);
  const baseBps =
    quality === 'ultra' ? 20_000_000 : quality === 'standard' ? 7_500_000 : 13_000_000;
  return Math.round(clamp(baseBps * refFactor, 5_000_000, 32_000_000));
}

export function isWebCodecsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { VideoEncoder?: unknown }).VideoEncoder === 'function' &&
    typeof (window as unknown as { VideoFrame?: unknown }).VideoFrame === 'function'
  );
}

/* ============================================================================
 * Pure-TypeScript EBML / WebM Muxer (Zero External Dependencies)
 * Produces spec-compliant WebM with exact Duration, FPS, and Keyframe Clusters
 * ========================================================================== */

function encodeVintSize(size: number): Uint8Array {
  if (size < 0x7f) {
    return new Uint8Array([0x80 | size]);
  }
  if (size < 0x3fff) {
    return new Uint8Array([0x40 | (size >> 8), size & 0xff]);
  }
  if (size < 0x1fffff) {
    return new Uint8Array([0x20 | (size >> 16), (size >> 8) & 0xff, size & 0xff]);
  }
  if (size < 0x0fffffff) {
    return new Uint8Array([
      0x10 | (size >>> 24),
      (size >>> 16) & 0xff,
      (size >>> 8) & 0xff,
      size & 0xff,
    ]);
  }
  // 8-byte VINT for very large segments (>268 MB)
  const hi = Math.floor(size / 0x100000000);
  const lo = size >>> 0;
  return new Uint8Array([
    0x01,
    (hi >>> 16) & 0xff,
    (hi >>> 8) & 0xff,
    hi & 0xff,
    (lo >>> 24) & 0xff,
    (lo >>> 16) & 0xff,
    (lo >>> 8) & 0xff,
    lo & 0xff,
  ]);
}

function ebmlIdBytes(id: number): Uint8Array {
  if (id <= 0xff) return new Uint8Array([id]);
  if (id <= 0xffff) return new Uint8Array([(id >>> 8) & 0xff, id & 0xff]);
  if (id <= 0xffffff) return new Uint8Array([(id >>> 16) & 0xff, (id >>> 8) & 0xff, id & 0xff]);
  return new Uint8Array([
    (id >>> 24) & 0xff,
    (id >>> 16) & 0xff,
    (id >>> 8) & 0xff,
    id & 0xff,
  ]);
}

function concatBytes(parts: Uint8Array[]): Uint8Array {
  let total = 0;
  for (let i = 0; i < parts.length; i++) total += parts[i].byteLength;
  const out = new Uint8Array(total);
  let offset = 0;
  for (let i = 0; i < parts.length; i++) {
    out.set(parts[i], offset);
    offset += parts[i].byteLength;
  }
  return out;
}

function ebmlElement(id: number, data: Uint8Array): Uint8Array {
  return concatBytes([ebmlIdBytes(id), encodeVintSize(data.byteLength), data]);
}

function ebmlUint(id: number, value: number): Uint8Array {
  const bytes: number[] = [];
  let v = Math.max(0, Math.floor(value));
  if (v === 0) {
    bytes.push(0);
  } else {
    while (v > 0) {
      bytes.unshift(v % 256);
      v = Math.floor(v / 256);
    }
  }
  return ebmlElement(id, new Uint8Array(bytes));
}

function ebmlFloat64(id: number, value: number): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, value, false);
  return ebmlElement(id, new Uint8Array(buf));
}

function ebmlAscii(id: number, text: string): Uint8Array {
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) {
    bytes[i] = text.charCodeAt(i) & 0x7f;
  }
  return ebmlElement(id, bytes);
}

interface MuxedChunk {
  data: Uint8Array;
  timestampMs: number;
  isKey: boolean;
}

class PureWebMMuxer {
  private readonly width: number;
  private readonly height: number;
  private readonly fps: number;
  private readonly codecId: 'V_VP9' | 'V_VP8';
  private readonly chunks: MuxedChunk[] = [];

  constructor(width: number, height: number, fps: number, codecId: 'V_VP9' | 'V_VP8') {
    this.width = width;
    this.height = height;
    this.fps = fps;
    this.codecId = codecId;
  }

  addChunk(data: Uint8Array, timestampUs: number, isKey: boolean): void {
    this.chunks.push({
      data,
      timestampMs: Math.max(0, Math.round(timestampUs / 1000)),
      isKey,
    });
  }

  finalize(durationSec: number): Blob {
    const ebmlHeader = ebmlElement(
      0x1a45dfa3,
      concatBytes([
        ebmlUint(0x4286, 1), // EBMLVersion
        ebmlUint(0x42f7, 1), // EBMLReadVersion
        ebmlUint(0x42f2, 4), // EBMLMaxIDLength
        ebmlUint(0x42f3, 8), // EBMLMaxSizeLength
        ebmlAscii(0x4282, 'webm'), // DocType
        ebmlUint(0x4287, 4), // DocTypeVersion
        ebmlUint(0x4285, 2), // DocTypeReadVersion
      ])
    );

    const lastTsMs =
      this.chunks.length > 0 ? this.chunks[this.chunks.length - 1].timestampMs : 0;
    const frameMs = Math.round(1000 / Math.max(1, this.fps));
    const totalDurationMs = Math.max(Math.round(durationSec * 1000), lastTsMs + frameMs);

    const info = ebmlElement(
      0x1549a966,
      concatBytes([
        ebmlUint(0x2ad7b1, 1_000_000), // TimestampScale = 1ms
        ebmlAscii(0x4d80, 'ASCIOM'), // MuxingApp
        ebmlAscii(0x5741, 'ASCIOM Studio'), // WritingApp
        ebmlFloat64(0x4489, totalDurationMs), // Duration in ms
      ])
    );

    const defaultDurationNs = Math.round(1_000_000_000 / Math.max(1, this.fps));
    const videoMeta = ebmlElement(
      0xe0,
      concatBytes([
        ebmlUint(0xb0, this.width), // PixelWidth
        ebmlUint(0xba, this.height), // PixelHeight
      ])
    );

    const trackEntry = ebmlElement(
      0xae,
      concatBytes([
        ebmlUint(0xd7, 1), // TrackNumber
        ebmlUint(0x73c5, 1), // TrackUID
        ebmlUint(0x83, 1), // TrackType: video
        ebmlAscii(0x86, this.codecId), // CodecID
        ebmlUint(0x23e383, defaultDurationNs), // DefaultDuration
        videoMeta,
      ])
    );

    const tracks = ebmlElement(0x1654ae6b, trackEntry);

    // Group chunks into Clusters (new cluster on keyframe or >= 30s relative offset)
    const clusterBlobs: BlobPart[] = [];
    let clusterParts: Uint8Array[] = [];
    let clusterStartMs = 0;

    const flushCluster = () => {
      if (clusterParts.length === 0) return;
      const clusterBody = concatBytes([ebmlUint(0xe7, clusterStartMs), ...clusterParts]);
      clusterBlobs.push(ebmlElement(0x1f43b675, clusterBody) as unknown as BlobPart);
      clusterParts = [];
    };

    for (let i = 0; i < this.chunks.length; i++) {
      const ch = this.chunks[i];
      const rel = ch.timestampMs - clusterStartMs;
      if (clusterParts.length === 0 || (ch.isKey && rel > 0) || rel >= 30000 || rel < 0) {
        flushCluster();
        clusterStartMs = ch.timestampMs;
      }

      const relTs = clamp(ch.timestampMs - clusterStartMs, -32768, 32767);
      const header = new Uint8Array(4);
      header[0] = 0x81; // Track 1 VINT
      header[1] = (relTs >> 8) & 0xff;
      header[2] = relTs & 0xff;
      header[3] = ch.isKey ? 0x80 : 0x00;

      const block = ebmlElement(0xa3, concatBytes([header, ch.data]));
      clusterParts.push(block);
    }
    flushCluster();

    // Compute exact Segment size
    let segmentDataSize = info.byteLength + tracks.byteLength;
    for (let i = 0; i < clusterBlobs.length; i++) {
      segmentDataSize += (clusterBlobs[i] as Uint8Array).byteLength;
    }

    const segmentHeader = concatBytes([
      ebmlIdBytes(0x18538067),
      encodeVintSize(segmentDataSize),
    ]);

    return new Blob([ebmlHeader as unknown as BlobPart, segmentHeader as unknown as BlobPart, info as unknown as BlobPart, tracks as unknown as BlobPart, ...clusterBlobs], {
      type: 'video/webm',
    });
  }
}

/* ============================================================================
 * Deterministic Video Seeking & Frame Rendering Helpers
 * ========================================================================== */

async function seekVideoExact(video: HTMLVideoElement, targetTime: number): Promise<void> {
  const safeMax = Number.isFinite(video.duration) && video.duration > 0.05 ? video.duration - 0.02 : 0;
  const clamped = clamp(targetTime, 0, safeMax);

  if (Math.abs(video.currentTime - clamped) < 0.001 && video.readyState >= 2) {
    return;
  }

  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      video.removeEventListener('seeked', finish);
      resolve();
    };
    const timeoutId = window.setTimeout(finish, 900);
    video.addEventListener('seeked', finish, { once: true });
    try {
      video.currentTime = clamped;
    } catch {
      finish();
    }
  });
}

function yieldToUI(ms = 0): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function checkAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw new DOMException('Video export cancelled by user.', 'AbortError');
  }
}

/* ============================================================================
 * Path A: Offline Frame-by-Frame WebCodecs Encoder (Zero Frame Drops, Crisp HD)
 * ========================================================================== */

async function exportWithWebCodecs(
  params: ExportVideoParams,
  dims: VideoOutputDimensions,
  range: VideoExportRange,
  fps: number,
  bitrate: number
): Promise<ExportVideoResult> {
  const {
    media,
    state,
    srcCanvas,
    maskCanvas,
    hasCustomMask,
    videoEl,
    isDemoVideo,
    signal,
    onProgress,
  } = params;

  const codecCandidates: { codec: string; muxId: 'V_VP9' | 'V_VP8' }[] = [
    { codec: 'vp09.00.41.08', muxId: 'V_VP9' },
    { codec: 'vp09.00.31.08', muxId: 'V_VP9' },
    { codec: 'vp8', muxId: 'V_VP8' },
  ];

  let selectedCodec: { codec: string; muxId: 'V_VP9' | 'V_VP8' } | null = null;
  for (const cand of codecCandidates) {
    try {
      const support = await VideoEncoder.isConfigSupported({
        codec: cand.codec,
        width: dims.width,
        height: dims.height,
        bitrate,
        framerate: fps,
      });
      if (support.supported) {
        selectedCodec = cand;
        break;
      }
    } catch {
      // try next codec
    }
  }

  if (!selectedCodec) {
    throw new Error('NO_WEBCODECS_SUPPORT');
  }

  const muxer = new PureWebMMuxer(dims.width, dims.height, fps, selectedCodec.muxId);
  let encoderError: Error | null = null;

  const encoder = new VideoEncoder({
    output: (chunk) => {
      const buf = new Uint8Array(chunk.byteLength);
      chunk.copyTo(buf);
      muxer.addChunk(buf, chunk.timestamp, chunk.type === 'key');
    },
    error: (err) => {
      encoderError = err instanceof Error ? err : new Error(String(err));
    },
  });

  encoder.configure({
    codec: selectedCodec.codec,
    width: dims.width,
    height: dims.height,
    bitrate,
    framerate: fps,
    bitrateMode: 'variable',
  });

  // Dedicated high-resolution source & output offscreen canvases
  const hiSrcCanvas = document.createElement('canvas');
  hiSrcCanvas.width = dims.width;
  hiSrcCanvas.height = dims.height;
  const hiSrcCtx = hiSrcCanvas.getContext('2d', { willReadFrequently: true })!;

  const hiOutCanvas = document.createElement('canvas');
  hiOutCanvas.width = dims.width;
  hiOutCanvas.height = dims.height;
  const hiScratch = createRenderScratch();

  const totalFrames = Math.max(2, Math.round(range.duration * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);
  const keyFrameInterval = Math.max(15, Math.round(fps * 2));

  const isRealVid = media.type === 'video' && !isDemoVideo && videoEl !== null;
  const prevTime = isRealVid && videoEl ? videoEl.currentTime : 0;
  const wasPaused = isRealVid && videoEl ? videoEl.paused : true;
  if (isRealVid && videoEl && !wasPaused) {
    videoEl.pause();
  }

  // If exporting a still image as motion video, pre-copy source once
  if (!isRealVid && !isDemoVideo) {
    hiSrcCtx.clearRect(0, 0, dims.width, dims.height);
    hiSrcCtx.drawImage(srcCanvas, 0, 0, dims.width, dims.height);
  }

  try {
    for (let i = 0; i < totalFrames; i++) {
      checkAborted(signal);
      if (encoderError) throw encoderError;

      const t = range.startTime + i / fps;

      if (isDemoVideo) {
        drawDemoMotionFrame(hiSrcCtx, dims.width, dims.height, t);
      } else if (isRealVid && videoEl) {
        await seekVideoExact(videoEl, t);
        hiSrcCtx.clearRect(0, 0, dims.width, dims.height);
        hiSrcCtx.drawImage(videoEl, 0, 0, dims.width, dims.height);
      }

      renderStudioFrame({
        srcCanvas: hiSrcCanvas,
        outCanvas: hiOutCanvas,
        maskCanvas,
        hasCustomMask,
        state,
        scratch: hiScratch,
        collectVector: false,
        forceTransparent: false,
        scaleFactor: dims.scaleFactor,
        animatedPhase: (i / fps) * 6,
      });

      // Backpressure to prevent mobile RAM spikes on long videos
      while (encoder.encodeQueueSize > 5) {
        checkAborted(signal);
        await yieldToUI(8);
      }

      const timestampUs = Math.round((i * 1_000_000) / fps);
      const frame = new VideoFrame(hiOutCanvas, {
        timestamp: timestampUs,
        duration: frameDurationUs,
      });
      try {
        encoder.encode(frame, { keyFrame: i % keyFrameInterval === 0 });
      } finally {
        frame.close();
      }

      const pct = Math.min(95, Math.round(((i + 1) / totalFrames) * 94));
      onProgress?.(
        pct,
        `Rendering HD frame ${i + 1} / ${totalFrames} (${dims.width}×${dims.height} @ ${fps}fps)…`
      );

      // Keep mobile browser UI responsive
      if (i % 2 === 0) {
        await yieldToUI(0);
      }
    }

    onProgress?.(97, 'Finalizing WebM container…');
    await encoder.flush();
    if (encoderError) throw encoderError;

    const blob = muxer.finalize(range.duration);
    return {
      blob,
      ext: 'webm',
      width: dims.width,
      height: dims.height,
      fps,
      duration: range.duration,
      totalFrames,
      method: 'webcodecs',
    };
  } finally {
    try {
      if (encoder.state !== 'closed') encoder.close();
    } catch {
      // ignore close errors
    }
    if (isRealVid && videoEl) {
      try {
        videoEl.currentTime = prevTime;
      } catch {
        // ignore restore errors
      }
    }
  }
}

/* ============================================================================
 * Path B: High-Resolution, High-Bitrate MediaRecorder Fallback
 * Used for native MP4 recording or browsers without WebCodecs
 * ========================================================================== */

async function exportWithMediaRecorder(
  params: ExportVideoParams,
  dims: VideoOutputDimensions,
  range: VideoExportRange,
  fps: number,
  bitrate: number
): Promise<ExportVideoResult> {
  const {
    media,
    state,
    srcCanvas,
    maskCanvas,
    hasCustomMask,
    videoEl,
    isDemoVideo,
    preferMp4,
    signal,
    onProgress,
  } = params;

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Video recording is not supported in this browser.');
  }

  const hiSrcCanvas = document.createElement('canvas');
  hiSrcCanvas.width = dims.width;
  hiSrcCanvas.height = dims.height;
  const hiSrcCtx = hiSrcCanvas.getContext('2d', { willReadFrequently: true })!;

  const hiOutCanvas = document.createElement('canvas');
  hiOutCanvas.width = dims.width;
  hiOutCanvas.height = dims.height;
  const hiScratch = createRenderScratch();

  if (!hiOutCanvas.captureStream) {
    throw new Error('Canvas stream capture is not supported in this browser.');
  }

  // Avoid hardcoding low H.264 level (e.g. avc1.42E01E caps at SD 720x480 and fails on HD/Original)
  const mimeCandidates = preferMp4
    ? ['video/mp4;codecs=avc1', 'video/mp4']
    : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
  const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const actualExt: 'mp4' | 'webm' = chosenMime.includes('mp4') ? 'mp4' : 'webm';

  const stream = hiOutCanvas.captureStream(fps);
  const videoTrack = stream.getVideoTracks()[0] as
    | (MediaStreamTrack & { requestFrame?: () => void })
    | undefined;
  const chunks: BlobPart[] = [];
  const recorder = chosenMime
    ? new MediaRecorder(stream, { mimeType: chosenMime, videoBitsPerSecond: bitrate })
    : new MediaRecorder(stream, { videoBitsPerSecond: bitrate });

  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const donePromise = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: chosenMime || 'video/webm' }));
    };
    recorder.onerror = () => {
      reject(new Error('MediaRecorder encountered an encoding error.'));
    };
  });

  const isRealVid = media.type === 'video' && !isDemoVideo && videoEl !== null;
  const prevTime = isRealVid && videoEl ? videoEl.currentTime : 0;
  const wasPaused = isRealVid && videoEl ? videoEl.paused : true;

  if (!isRealVid && !isDemoVideo) {
    hiSrcCtx.clearRect(0, 0, dims.width, dims.height);
    hiSrcCtx.drawImage(srcCanvas, 0, 0, dims.width, dims.height);
  }

  if (isRealVid && videoEl) {
    videoEl.pause();
    await seekVideoExact(videoEl, range.startTime);
  }

  const totalFrames = Math.max(2, Math.round(range.duration * fps));
  const frameMs = 1000 / fps;
  recorder.start(250);

  const startedAt = performance.now();
  let frameIndex = 0;

  try {
    if (isRealVid && videoEl) {
      await videoEl.play().catch(() => {});
    }

    while (frameIndex < totalFrames) {
      checkAborted(signal);
      const targetElapsed = frameIndex * frameMs;
      const nowElapsed = performance.now() - startedAt;
      if (targetElapsed > nowElapsed + 2) {
        await yieldToUI(Math.min(targetElapsed - nowElapsed, frameMs));
      }

      const t = range.startTime + frameIndex / fps;
      if (isDemoVideo) {
        drawDemoMotionFrame(hiSrcCtx, dims.width, dims.height, t);
      } else if (isRealVid && videoEl && videoEl.readyState >= 2) {
        hiSrcCtx.clearRect(0, 0, dims.width, dims.height);
        hiSrcCtx.drawImage(videoEl, 0, 0, dims.width, dims.height);
      }

      renderStudioFrame({
        srcCanvas: hiSrcCanvas,
        outCanvas: hiOutCanvas,
        maskCanvas,
        hasCustomMask,
        state,
        scratch: hiScratch,
        collectVector: false,
        forceTransparent: false,
        scaleFactor: dims.scaleFactor,
        animatedPhase: (frameIndex / fps) * 6,
      });

      videoTrack?.requestFrame?.();
      frameIndex++;

      const pct = Math.min(96, Math.round((frameIndex / totalFrames) * 95));
      onProgress?.(
        pct,
        `Recording ${actualExt.toUpperCase()} (${(frameIndex / fps).toFixed(1)}s / ${range.duration.toFixed(1)}s)…`
      );
    }
    if (recorder.state === 'recording') {
      try {
        recorder.requestData();
      } catch {
        // ignore
      }
      recorder.stop();
    }
  } catch (err) {
    if (recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        // ignore
      }
    }
    stream.getTracks().forEach((tr) => tr.stop());
    if (isRealVid && videoEl) {
      if (wasPaused) videoEl.pause();
      try {
        videoEl.currentTime = prevTime;
      } catch {
        // ignore
      }
    }
    throw err;
  }

  const blob = await donePromise;
  stream.getTracks().forEach((tr) => tr.stop());
  if (isRealVid && videoEl) {
    if (wasPaused) videoEl.pause();
    try {
      videoEl.currentTime = prevTime;
    } catch {
      // ignore
    }
  }

  if (!blob || blob.size < 128) {
    throw new Error('EMPTY_MEDIARECORDER_BLOB');
  }

  return {
    blob,
    ext: actualExt,
    width: dims.width,
    height: dims.height,
    fps,
    duration: range.duration,
    totalFrames,
    method: 'mediarecorder',
  };
}

/* ============================================================================
 * Public Entry Point
 * ========================================================================== */

export async function exportStudioVideo(params: ExportVideoParams): Promise<ExportVideoResult> {
  const fps = clamp(Math.round(params.cfg.fps || 30), 10, 60);
  const dims = resolveVideoOutputDimensions(params.media, params.cfg.videoResolution ?? 'source');
  const range = resolveVideoExportRange(
    params.cfg,
    params.media.type,
    params.videoDuration,
    params.trimIn,
    params.trimOut
  );
  const bitrate = resolveVideoBitrate(
    dims.width,
    dims.height,
    fps,
    params.cfg.videoQuality ?? 'high'
  );

  // Prefer deterministic offline WebCodecs rendering for WebM (and when MP4 is unsupported)
  const shouldUseWebCodecs = isWebCodecsSupported() && !params.preferMp4;
  if (shouldUseWebCodecs) {
    try {
      return await exportWithWebCodecs(params, dims, range, fps, bitrate);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
      // Fall back cleanly to high-res MediaRecorder if WebCodecs fails on this device
    }
  }

  try {
    return await exportWithMediaRecorder(params, dims, range, fps, bitrate);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    // If native MP4 MediaRecorder failed or produced an empty file on this device,
    // automatically fall back to offline HD WebM so the download always succeeds.
    if (params.preferMp4) {
      if (isWebCodecsSupported()) {
        return await exportWithWebCodecs(params, dims, range, fps, bitrate);
      }
      return await exportWithMediaRecorder(
        { ...params, preferMp4: false },
        dims,
        range,
        fps,
        bitrate
      );
    }
    throw err;
  }
}
