import { buildExportAudioBuffer } from './asmrAudio';
import { clamp } from './colorUtils';
import { drawDemoMotionFrame } from './defaults';
import { createRenderScratch, renderStudioFrame } from './renderPipeline';
import type {
  ExportConfig,
  MediaInfo,
  StudioState,
  VideoAudioMode,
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
  videoFile?: File | null;
  videoUrl?: string | null;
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
  hasAudio: boolean;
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

function isAudioEncoderSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as unknown as { AudioEncoder?: unknown }).AudioEncoder === 'function' &&
    typeof (window as unknown as { AudioData?: unknown }).AudioData === 'function'
  );
}

function encodeVintSize(size: number): Uint8Array {
  if (size < 0x7f) return new Uint8Array([0x80 | size]);
  if (size < 0x3fff) return new Uint8Array([0x40 | (size >> 8), size & 0xff]);
  if (size < 0x1fffff) return new Uint8Array([0x20 | (size >> 16), (size >> 8) & 0xff, size & 0xff]);
  if (size < 0x0fffffff) {
    return new Uint8Array([
      0x10 | (size >>> 24),
      (size >>> 16) & 0xff,
      (size >>> 8) & 0xff,
      size & 0xff,
    ]);
  }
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

function buildOpusHead(channels: number, sampleRate: number): Uint8Array {
  const head = new Uint8Array(19);
  const sig = 'OpusHead';
  for (let i = 0; i < 8; i++) head[i] = sig.charCodeAt(i);
  head[8] = 1;
  head[9] = channels;
  head[10] = 312 & 0xff;
  head[11] = (312 >> 8) & 0xff;
  head[12] = sampleRate & 0xff;
  head[13] = (sampleRate >> 8) & 0xff;
  head[14] = (sampleRate >> 16) & 0xff;
  head[15] = (sampleRate >> 24) & 0xff;
  head[16] = 0;
  head[17] = 0;
  head[18] = 0;
  return head;
}

interface MuxedChunk {
  track: 1 | 2;
  data: Uint8Array;
  timestampMs: number;
  isKey: boolean;
}

class PureWebMMuxer {
  private readonly width: number;
  private readonly height: number;
  private readonly fps: number;
  private readonly codecId: 'V_VP9' | 'V_VP8';
  private readonly hasAudio: boolean;
  private readonly audioSampleRate: number;
  private readonly audioChannels: number;
  private readonly chunks: MuxedChunk[] = [];

  constructor(
    width: number,
    height: number,
    fps: number,
    codecId: 'V_VP9' | 'V_VP8',
    audio?: { sampleRate: number; channels: number }
  ) {
    this.width = width;
    this.height = height;
    this.fps = fps;
    this.codecId = codecId;
    this.hasAudio = Boolean(audio);
    this.audioSampleRate = audio?.sampleRate ?? 48000;
    this.audioChannels = audio?.channels ?? 2;
  }

  addVideoChunk(data: Uint8Array, timestampUs: number, isKey: boolean): void {
    this.chunks.push({
      track: 1,
      data,
      timestampMs: Math.max(0, Math.round(timestampUs / 1000)),
      isKey,
    });
  }

  addAudioChunk(data: Uint8Array, timestampUs: number): void {
    this.chunks.push({
      track: 2,
      data,
      timestampMs: Math.max(0, Math.round(timestampUs / 1000)),
      isKey: true,
    });
  }

  finalize(durationSec: number): Blob {
    this.chunks.sort((a, b) => {
      if (a.timestampMs !== b.timestampMs) return a.timestampMs - b.timestampMs;
      return a.track - b.track;
    });

    const ebmlHeader = ebmlElement(
      0x1a45dfa3,
      concatBytes([
        ebmlUint(0x4286, 1),
        ebmlUint(0x42f7, 1),
        ebmlUint(0x42f2, 4),
        ebmlUint(0x42f3, 8),
        ebmlAscii(0x4282, 'webm'),
        ebmlUint(0x4287, 4),
        ebmlUint(0x4285, 2),
      ])
    );

    const lastTsMs =
      this.chunks.length > 0 ? this.chunks[this.chunks.length - 1].timestampMs : 0;
    const frameMs = Math.round(1000 / Math.max(1, this.fps));
    const totalDurationMs = Math.max(Math.round(durationSec * 1000), lastTsMs + frameMs);

    const info = ebmlElement(
      0x1549a966,
      concatBytes([
        ebmlUint(0x2ad7b1, 1_000_000),
        ebmlAscii(0x4d80, 'ASCIOM'),
        ebmlAscii(0x5741, 'ASCIOM Studio'),
        ebmlFloat64(0x4489, totalDurationMs),
      ])
    );

    const defaultDurationNs = Math.round(1_000_000_000 / Math.max(1, this.fps));
    const videoMeta = ebmlElement(
      0xe0,
      concatBytes([ebmlUint(0xb0, this.width), ebmlUint(0xba, this.height)])
    );

    const videoTrackEntry = ebmlElement(
      0xae,
      concatBytes([
        ebmlUint(0xd7, 1),
        ebmlUint(0x73c5, 1),
        ebmlUint(0x83, 1),
        ebmlAscii(0x86, this.codecId),
        ebmlUint(0x23e383, defaultDurationNs),
        videoMeta,
      ])
    );

    const trackEntries: Uint8Array[] = [videoTrackEntry];
    if (this.hasAudio) {
      const audioMeta = ebmlElement(
        0xe1,
        concatBytes([
          ebmlFloat64(0xb5, this.audioSampleRate),
          ebmlUint(0x9f, this.audioChannels),
        ])
      );
      const audioTrackEntry = ebmlElement(
        0xae,
        concatBytes([
          ebmlUint(0xd7, 2),
          ebmlUint(0x73c5, 2),
          ebmlUint(0x83, 2),
          ebmlAscii(0x86, 'A_OPUS'),
          ebmlElement(0x63a2, buildOpusHead(this.audioChannels, this.audioSampleRate)),
          ebmlUint(0x56aa, 6_500_000),
          ebmlUint(0x56bb, 80_000_000),
          audioMeta,
        ])
      );
      trackEntries.push(audioTrackEntry);
    }

    const tracks = ebmlElement(0x1654ae6b, concatBytes(trackEntries));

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
      const startNew =
        clusterParts.length === 0 ||
        (ch.track === 1 && ch.isKey && rel > 0) ||
        rel >= 30000 ||
        rel < 0;
      if (startNew) {
        flushCluster();
        clusterStartMs = ch.timestampMs;
      }

      const relTs = clamp(ch.timestampMs - clusterStartMs, -32768, 32767);
      const header = new Uint8Array(4);
      header[0] = 0x80 | ch.track;
      header[1] = (relTs >> 8) & 0xff;
      header[2] = relTs & 0xff;
      header[3] = ch.isKey ? 0x80 : 0x00;

      const block = ebmlElement(0xa3, concatBytes([header, ch.data]));
      clusterParts.push(block);
    }
    flushCluster();

    let segmentDataSize = info.byteLength + tracks.byteLength;
    for (let i = 0; i < clusterBlobs.length; i++) {
      segmentDataSize += (clusterBlobs[i] as Uint8Array).byteLength;
    }

    const segmentHeader = concatBytes([
      ebmlIdBytes(0x18538067),
      encodeVintSize(segmentDataSize),
    ]);

    return new Blob(
      [
        ebmlHeader as unknown as BlobPart,
        segmentHeader as unknown as BlobPart,
        info as unknown as BlobPart,
        tracks as unknown as BlobPart,
        ...clusterBlobs,
      ],
      { type: 'video/webm' }
    );
  }
}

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

async function encodeOpusAudioToMuxer(
  audioBuffer: AudioBuffer,
  muxer: PureWebMMuxer,
  signal?: AbortSignal
): Promise<boolean> {
  if (!isAudioEncoderSupported()) return false;

  const sampleRate = audioBuffer.sampleRate;
  const channels = Math.min(2, audioBuffer.numberOfChannels);
  const support = await AudioEncoder.isConfigSupported({
    codec: 'opus',
    sampleRate,
    numberOfChannels: channels,
    bitrate: 128_000,
  }).catch(() => ({ supported: false }));

  if (!support.supported) return false;

  let encError: Error | null = null;
  const encoder = new AudioEncoder({
    output: (chunk) => {
      const bytes = new Uint8Array(chunk.byteLength);
      chunk.copyTo(bytes);
      muxer.addAudioChunk(bytes, chunk.timestamp);
    },
    error: (err) => {
      encError = err instanceof Error ? err : new Error(String(err));
    },
  });

  encoder.configure({
    codec: 'opus',
    sampleRate,
    numberOfChannels: channels,
    bitrate: 128_000,
  });

  const ch0 = audioBuffer.getChannelData(0);
  const ch1 = channels > 1 ? audioBuffer.getChannelData(1) : ch0;
  const totalFrames = audioBuffer.length;
  const chunkFrames = Math.round(sampleRate * 0.02);

  try {
    for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
      checkAborted(signal);
      if (encError) throw encError;
      const len = Math.min(chunkFrames, totalFrames - offset);
      const planar = new Float32Array(len * channels);
      planar.set(ch0.subarray(offset, offset + len), 0);
      if (channels > 1) {
        planar.set(ch1.subarray(offset, offset + len), len);
      }

      const audioData = new AudioData({
        format: 'f32-planar',
        sampleRate,
        numberOfFrames: len,
        numberOfChannels: channels,
        timestamp: Math.round((offset / sampleRate) * 1_000_000),
        data: planar,
      });
      try {
        encoder.encode(audioData);
      } finally {
        audioData.close();
      }
      if (encoder.encodeQueueSize > 20) {
        await yieldToUI(4);
      }
    }
    await encoder.flush();
    if (encError) throw encError;
    return true;
  } finally {
    try {
      if (encoder.state !== 'closed') encoder.close();
    } catch {
      // ignore
    }
  }
}

async function exportWithWebCodecs(
  params: ExportVideoParams,
  dims: VideoOutputDimensions,
  range: VideoExportRange,
  fps: number,
  bitrate: number,
  audioBuffer: AudioBuffer | null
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

  const canMuxAudio = Boolean(audioBuffer) && isAudioEncoderSupported();
  const muxer = new PureWebMMuxer(
    dims.width,
    dims.height,
    fps,
    selectedCodec.muxId,
    canMuxAudio && audioBuffer
      ? { sampleRate: audioBuffer.sampleRate, channels: Math.min(2, audioBuffer.numberOfChannels) }
      : undefined
  );

  let encoderError: Error | null = null;

  const encoder = new VideoEncoder({
    output: (chunk) => {
      const buf = new Uint8Array(chunk.byteLength);
      chunk.copyTo(buf);
      muxer.addVideoChunk(buf, chunk.timestamp, chunk.type === 'key');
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
  const motionSpeed = state.stillMotion?.speed ?? 1;

  const isRealVid = media.type === 'video' && !isDemoVideo && videoEl !== null;
  const prevTime = isRealVid && videoEl ? videoEl.currentTime : 0;
  const wasPaused = isRealVid && videoEl ? videoEl.paused : true;
  if (isRealVid && videoEl && !wasPaused) {
    videoEl.pause();
  }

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
        animatedPhase: (i / fps) * motionSpeed * 4,
      });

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

      const pct = Math.min(90, Math.round(((i + 1) / totalFrames) * 89));
      onProgress?.(
        pct,
        `Rendering HD frame ${i + 1} / ${totalFrames} (${dims.width}×${dims.height} @ ${fps}fps)…`
      );

      if (i % 2 === 0) {
        await yieldToUI(0);
      }
    }

    onProgress?.(93, 'Flushing video encoder…');
    await encoder.flush();
    if (encoderError) throw encoderError;

    let audioMuxed = false;
    if (canMuxAudio && audioBuffer) {
      onProgress?.(95, 'Encoding crunchy ASMR audio track…');
      audioMuxed = await encodeOpusAudioToMuxer(audioBuffer, muxer, signal).catch(() => false);
    }

    onProgress?.(98, 'Finalizing WebM container…');
    const blob = muxer.finalize(range.duration);
    return {
      blob,
      ext: 'webm',
      width: dims.width,
      height: dims.height,
      fps,
      duration: range.duration,
      totalFrames,
      hasAudio: audioMuxed,
      method: 'webcodecs',
    };
  } finally {
    try {
      if (encoder.state !== 'closed') encoder.close();
    } catch {
      // ignore
    }
    if (isRealVid && videoEl) {
      try {
        videoEl.currentTime = prevTime;
      } catch {
        // ignore
      }
    }
  }
}

async function exportWithMediaRecorder(
  params: ExportVideoParams,
  dims: VideoOutputDimensions,
  range: VideoExportRange,
  fps: number,
  bitrate: number,
  audioBuffer: AudioBuffer | null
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

  const hasAudioTrack = Boolean(audioBuffer);
  const mimeCandidates = preferMp4
    ? hasAudioTrack
      ? ['video/mp4;codecs=avc1,mp4a.40.2', 'video/mp4;codecs=avc1', 'video/mp4']
      : ['video/mp4;codecs=avc1', 'video/mp4']
    : hasAudioTrack
      ? ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm']
      : ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];

  const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const actualExt: 'mp4' | 'webm' = chosenMime.includes('mp4') ? 'mp4' : 'webm';

  const canvasStream = hiOutCanvas.captureStream(fps);
  const videoTrack = canvasStream.getVideoTracks()[0] as
    | (MediaStreamTrack & { requestFrame?: () => void })
    | undefined;

  let audioCtx: AudioContext | null = null;
  let audioSource: AudioBufferSourceNode | null = null;
  const combinedTracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  if (audioBuffer) {
    try {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtxCtor) {
        audioCtx = new AudioCtxCtor({ sampleRate: audioBuffer.sampleRate });
        const dest = audioCtx.createMediaStreamDestination();
        audioSource = audioCtx.createBufferSource();
        audioSource.buffer = audioBuffer;
        audioSource.connect(dest);
        dest.stream.getAudioTracks().forEach((tr) => combinedTracks.push(tr));
      }
    } catch {
      audioCtx = null;
      audioSource = null;
    }
  }

  const combinedStream = new MediaStream(combinedTracks);
  const chunks: BlobPart[] = [];
  const recorder = chosenMime
    ? new MediaRecorder(combinedStream, { mimeType: chosenMime, videoBitsPerSecond: bitrate })
    : new MediaRecorder(combinedStream, { videoBitsPerSecond: bitrate });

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
  const motionSpeed = state.stillMotion?.speed ?? 1;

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

  if (audioCtx && audioSource) {
    await audioCtx.resume().catch(() => {});
    audioSource.start(0);
  }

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
        animatedPhase: (frameIndex / fps) * motionSpeed * 4,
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
    try {
      audioSource?.stop();
    } catch {
      // ignore
    }
    await audioCtx?.close().catch(() => {});
    combinedStream.getTracks().forEach((tr) => tr.stop());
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
  try {
    audioSource?.stop();
  } catch {
    // ignore
  }
  await audioCtx?.close().catch(() => {});
  combinedStream.getTracks().forEach((tr) => tr.stop());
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
    hasAudio: Boolean(audioSource),
    method: 'mediarecorder',
  };
}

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

  const audioMode: VideoAudioMode =
    params.cfg.audioMode ?? (params.cfg.keepAudio ? 'asmr' : 'mute');
  let audioBuffer: AudioBuffer | null = null;
  if (audioMode !== 'mute') {
    params.onProgress?.(4, audioMode === 'asmr' ? 'Synthesizing crunchy ASMR audio…' : 'Preparing original audio…');
    audioBuffer = await buildExportAudioBuffer({
      videoFile: params.videoFile ?? null,
      videoUrl: params.videoUrl ?? null,
      startTime: range.startTime,
      duration: range.duration,
      audioMode,
      asmrIntensity: params.cfg.asmrIntensity ?? 0.65,
      stillMotionMode: params.state.stillMotion?.mode ?? 'none',
    }).catch(() => null);
  }

  const shouldUseWebCodecs = isWebCodecsSupported() && !params.preferMp4;
  if (shouldUseWebCodecs) {
    try {
      return await exportWithWebCodecs(params, dims, range, fps, bitrate, audioBuffer);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        throw err;
      }
    }
  }

  try {
    return await exportWithMediaRecorder(params, dims, range, fps, bitrate, audioBuffer);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    if (params.preferMp4) {
      if (isWebCodecsSupported()) {
        return await exportWithWebCodecs(params, dims, range, fps, bitrate, audioBuffer);
      }
      return await exportWithMediaRecorder(
        { ...params, preferMp4: false },
        dims,
        range,
        fps,
        bitrate,
        audioBuffer
      );
    }
    throw err;
  }
}
