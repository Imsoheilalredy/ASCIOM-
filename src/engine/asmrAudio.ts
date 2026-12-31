import { clamp } from './colorUtils';
import type { StillMotionMode, VideoAudioMode } from './types';

export interface BuildExportAudioParams {
  videoFile: File | null;
  videoUrl: string | null;
  startTime: number;
  duration: number;
  audioMode: VideoAudioMode;
  asmrIntensity: number;
  stillMotionMode?: StillMotionMode;
}

const TARGET_SAMPLE_RATE = 48000;
const TARGET_CHANNELS = 2;

function createWarmCrunchCurve(drive: number): Float32Array<ArrayBuffer> {
  const n = 2048;
  const curve = new Float32Array(new ArrayBuffer(n * 4));
  const k = 1 + drive * 16;
  const norm = Math.tanh(k);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    // Asymmetric soft tube/tape saturation for warm lo-fi crunch
    const shaped = Math.tanh(x * k + 0.08 * drive * x * x) / norm;
    curve[i] = shaped;
  }
  return curve;
}

function createAsmrTextureBuffer(
  ctx: BaseAudioContext,
  durationSec: number,
  intensity: number,
  isAmbientBedOnly: boolean,
  stillMotionMode?: StillMotionMode
): AudioBuffer {
  const totalSamples = Math.max(1, Math.round(durationSec * TARGET_SAMPLE_RATE));
  const buf = ctx.createBuffer(TARGET_CHANNELS, totalSamples, TARGET_SAMPLE_RATE);

  let seed = 0x51a7c9;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  const hissGain = (isAmbientBedOnly ? 0.045 : 0.022) * (0.4 + intensity * 0.9);
  const crackleChance = (isAmbientBedOnly ? 0.0022 : 0.0014) * (0.35 + intensity * 1.15);
  const popChance = (isAmbientBedOnly ? 0.00022 : 0.00014) * (0.3 + intensity);

  for (let ch = 0; ch < TARGET_CHANNELS; ch++) {
    const data = buf.getChannelData(ch);
    let pink0 = 0;
    let pink1 = 0;
    let pink2 = 0;
    let crackleEnv = 0;
    let crackleSign = 1;
    let popEnv = 0;

    for (let i = 0; i < totalSamples; i++) {
      const white = nextRand() * 2 - 1;
      pink0 = 0.997 * pink0 + white * 0.029;
      pink1 = 0.985 * pink1 + white * 0.032;
      pink2 = 0.95 * pink2 + white * 0.048;
      const softWhisper = (pink0 + pink1 + pink2 + white * 0.14) * hissGain;

      if (nextRand() < crackleChance) {
        crackleEnv = (0.14 + nextRand() * 0.24) * (0.4 + intensity * 0.75);
        crackleSign = nextRand() > 0.5 ? 1 : -1;
      }
      crackleEnv *= 0.84;

      if (nextRand() < popChance) {
        popEnv = (0.28 + nextRand() * 0.35) * (0.4 + intensity * 0.7);
      }
      popEnv *= 0.965;
      const popVal = popEnv * Math.sin(i * 0.19 + ch * 1.2);

      let tactileClick = 0;
      if (isAmbientBedOnly && stillMotionMode && stillMotionMode !== 'none') {
        const clickRate =
          stillMotionMode === 'typewriter' ? 0.00035 : stillMotionMode === 'wave' ? 0.00018 : 0.00025;
        if (nextRand() < clickRate) {
          crackleEnv = Math.max(crackleEnv, 0.22 * (0.5 + intensity * 0.6));
        }
        tactileClick = Math.sin(i * 0.42) * crackleEnv * 0.35;
      }

      data[i] = clamp(softWhisper + crackleSign * crackleEnv + popVal + tactileClick, -0.92, 0.92);
    }
  }

  return buf;
}

function applyLoFiBitTextureInPlace(buffer: AudioBuffer, intensity: number): void {
  if (intensity <= 0.05) return;
  const mix = clamp(intensity * 0.32, 0, 0.38);
  const holdStep = intensity > 0.72 ? 3 : 2;
  const levels = Math.round(clamp(160 - intensity * 95, 48, 160));

  for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    let held = 0;
    for (let i = 0; i < data.length; i++) {
      const dry = data[i];
      if (i % holdStep === 0) {
        held = Math.round(dry * levels) / levels;
      }
      data[i] = dry * (1 - mix) + held * mix;
    }
  }
}

async function decodeSourceAudio(
  videoFile: File | null,
  videoUrl: string | null
): Promise<AudioBuffer | null> {
  try {
    let arrayBuf: ArrayBuffer | null = null;
    if (videoFile) {
      arrayBuf = await videoFile.arrayBuffer();
    } else if (videoUrl) {
      const resp = await fetch(videoUrl);
      if (resp.ok) arrayBuf = await resp.arrayBuffer();
    }
    if (!arrayBuf || arrayBuf.byteLength < 64) return null;

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtxCtor) return null;

    const tempCtx = new AudioCtxCtor({ sampleRate: TARGET_SAMPLE_RATE });
    try {
      const decoded = await tempCtx.decodeAudioData(arrayBuf.slice(0));
      return decoded;
    } catch {
      return null;
    } finally {
      await tempCtx.close().catch(() => {});
    }
  } catch {
    return null;
  }
}

export async function buildExportAudioBuffer(
  params: BuildExportAudioParams
): Promise<AudioBuffer | null> {
  const { videoFile, videoUrl, startTime, duration, audioMode, asmrIntensity, stillMotionMode } =
    params;

  if (audioMode === 'mute') return null;

  const OfflineCtor =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  if (!OfflineCtor) return null;

  const safeDur = clamp(duration, 0.2, 300);
  const totalFrames = Math.max(1, Math.round(safeDur * TARGET_SAMPLE_RATE));
  const intensity = clamp(asmrIntensity, 0, 1);

  const sourceAudio = await decodeSourceAudio(videoFile, videoUrl);

  if (!sourceAudio && audioMode === 'original') {
    return null;
  }

  const offline = new OfflineCtor(TARGET_CHANNELS, totalFrames, TARGET_SAMPLE_RATE);

  const compressor = offline.createDynamicsCompressor();
  compressor.threshold.value = -16;
  compressor.knee.value = 18;
  compressor.ratio.value = 4.5;
  compressor.attack.value = 0.004;
  compressor.release.value = 0.14;
  compressor.connect(offline.destination);

  if (sourceAudio) {
    const srcNode = offline.createBufferSource();
    srcNode.buffer = sourceAudio;
    const safeOffset = clamp(startTime, 0, Math.max(0, sourceAudio.duration - 0.05));
    const playDur = Math.min(safeDur, Math.max(0.05, sourceAudio.duration - safeOffset));

    if (audioMode === 'original') {
      srcNode.connect(compressor);
      srcNode.start(0, safeOffset, playDur);
    } else {
      const highpass = offline.createBiquadFilter();
      highpass.type = 'highpass';
      highpass.frequency.value = 95 + intensity * 65;

      const presence = offline.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 5200;
      presence.Q.value = 1.25;
      presence.gain.value = 3.5 + intensity * 5.5;

      const airShelf = offline.createBiquadFilter();
      airShelf.type = 'lowpass';
      airShelf.frequency.value = 14500 - intensity * 4200;

      const shaper = offline.createWaveShaper();
      shaper.curve = createWarmCrunchCurve(intensity);
      shaper.oversample = '2x';

      const dryGain = offline.createGain();
      dryGain.gain.value = 0.92;

      srcNode.connect(highpass);
      highpass.connect(presence);
      presence.connect(shaper);
      shaper.connect(airShelf);
      airShelf.connect(dryGain);
      dryGain.connect(compressor);
      srcNode.start(0, safeOffset, playDur);

      const textureBuf = createAsmrTextureBuffer(offline, safeDur, intensity, false, stillMotionMode);
      const textureNode = offline.createBufferSource();
      textureNode.buffer = textureBuf;
      const textureGain = offline.createGain();
      textureGain.gain.value = 0.55 + intensity * 0.45;
      textureNode.connect(textureGain);
      textureGain.connect(compressor);
      textureNode.start(0);
    }
  } else if (audioMode === 'asmr') {
    const textureBuf = createAsmrTextureBuffer(offline, safeDur, intensity, true, stillMotionMode);
    const textureNode = offline.createBufferSource();
    textureNode.buffer = textureBuf;

    const presence = offline.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 4600;
    presence.Q.value = 1.0;
    presence.gain.value = 4.0;

    textureNode.connect(presence);
    presence.connect(compressor);
    textureNode.start(0);
  }

  const rendered = await offline.startRendering();
  if (audioMode === 'asmr' && sourceAudio) {
    applyLoFiBitTextureInPlace(rendered, intensity);
  }

  const fadeSamples = Math.min(Math.round(TARGET_SAMPLE_RATE * 0.025), Math.floor(rendered.length / 4));
  if (fadeSamples > 0) {
    for (let ch = 0; ch < rendered.numberOfChannels; ch++) {
      const d = rendered.getChannelData(ch);
      for (let i = 0; i < fadeSamples; i++) {
        const g = i / fadeSamples;
        d[i] *= g;
        d[d.length - 1 - i] *= g;
      }
    }
  }

  return rendered;
}
