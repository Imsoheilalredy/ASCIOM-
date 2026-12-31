import React, { useEffect } from 'react';
import {
  CheckCircle2,
  Download,
  FileCode2,
  FileImage,
  FileText,
  Film,
  Loader2,
  X,
} from 'lucide-react';
import {
  isWebCodecsSupported,
  resolveVideoBitrate,
  resolveVideoExportRange,
  resolveVideoOutputDimensions,
} from '../engine/videoExporter';
import type {
  ExportConfig,
  ExportFormat,
  MediaInfo,
  VideoAudioMode,
  VideoQualityPreset,
  VideoRangeMode,
  VideoResolutionPreset,
} from '../engine/types';

export interface ExportModalProps {
  open: boolean;
  config: ExportConfig;
  media: MediaInfo;
  videoDuration: number;
  trimIn: number;
  trimOut: number;
  isExporting: boolean;
  exportProgress: number;
  exportMessage: string;
  mp4Supported: boolean;
  webmSupported: boolean;
  onChangeConfig: (patch: Partial<ExportConfig>) => void;
  onClose: () => void;
  onRunExport: () => void;
  onCancelExport?: () => void;
}

const IMAGE_FORMATS: { id: ExportFormat; label: string; desc: string }[] = [
  { id: 'png', label: 'PNG', desc: 'Lossless raster, alpha support' },
  { id: 'jpeg', label: 'JPEG', desc: 'Compressed photo raster' },
  { id: 'webp', label: 'WebP', desc: 'Modern web raster' },
  { id: 'svg', label: 'SVG Vector', desc: 'Editable text & shapes' },
  { id: 'txt', label: 'TXT', desc: 'Raw plain-text ASCII' },
];

const MOTION_FORMATS: { id: ExportFormat; label: string; desc: string }[] = [
  { id: 'gif', label: 'GIF', desc: 'Animated sequence' },
  { id: 'webm', label: 'WebM', desc: 'Offline HD VP9' },
  { id: 'mp4', label: 'MP4', desc: 'Browser H.264 / MP4' },
];

const VIDEO_RESOLUTION_OPTIONS: { id: VideoResolutionPreset; label: string }[] = [
  { id: 'source', label: 'Original' },
  { id: '1080p', label: '1080p' },
  { id: '720p', label: '720p' },
  { id: 'preview', label: 'Preview' },
];

const VIDEO_QUALITY_OPTIONS: { id: VideoQualityPreset; label: string }[] = [
  { id: 'standard', label: 'Standard' },
  { id: 'high', label: 'High' },
  { id: 'ultra', label: 'Ultra' },
];

function formatDurationLabel(sec: number): string {
  if (!Number.isFinite(sec) || sec <= 0) return '0.0s';
  if (sec < 60) return `${sec.toFixed(1)}s`;
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1).padStart(4, '0');
  return `${m}:${s}`;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  config,
  media,
  videoDuration,
  trimIn,
  trimOut,
  isExporting,
  exportProgress,
  exportMessage,
  mp4Supported,
  webmSupported,
  onChangeConfig,
  onClose,
  onRunExport,
  onCancelExport,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !isExporting) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, isExporting, onClose]);

  if (!open) return null;

  const isRaster = config.format === 'png' || config.format === 'jpeg' || config.format === 'webp';
  const isSvg = config.format === 'svg';
  const isTxt = config.format === 'txt';
  const isGif = config.format === 'gif';
  const isVideo = config.format === 'webm' || config.format === 'mp4';
  const isMotion = isGif || isVideo;

  const hasVideoSource = media.type === 'video' && Number.isFinite(videoDuration) && videoDuration > 0.1;
  const videoResPreset: VideoResolutionPreset = config.videoResolution ?? 'source';
  const videoQualityPreset: VideoQualityPreset = config.videoQuality ?? 'high';
  const videoRangeMode: VideoRangeMode = config.videoRangeMode ?? (hasVideoSource ? 'full' : 'custom');
  const videoAudioMode: VideoAudioMode = config.audioMode ?? (config.keepAudio ? 'asmr' : 'mute');
  const asmrIntensity = config.asmrIntensity ?? 0.65;

  const videoDims = resolveVideoOutputDimensions(media, videoResPreset);
  const videoRange = resolveVideoExportRange(config, media.type, videoDuration, trimIn, trimOut);
  const effectiveFps = isGif
    ? Math.min(config.fps, 24)
    : Math.min(60, Math.max(10, config.fps || 30));
  const videoBitrateMbps = (
    resolveVideoBitrate(videoDims.width, videoDims.height, effectiveFps, videoQualityPreset) /
    1_000_000
  ).toFixed(1);
  const webCodecsReady = isWebCodecsSupported();

  const outW = isVideo ? videoDims.width : Math.round(media.canvasWidth * config.scale);
  const outH = isVideo ? videoDims.height : Math.round(media.canvasHeight * config.scale);

  const customMaxDuration = hasVideoSource
    ? Math.max(1, Number(videoDuration.toFixed(1)))
    : 120;
  const trimSpan = hasVideoSource
    ? Math.max(0.2, (trimOut > trimIn ? trimOut : videoDuration) - trimIn)
    : config.duration;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !isExporting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        data-testid="export-modal"
        className="glass-floating w-full max-w-[520px] rounded-2xl overflow-hidden flex flex-col max-h-[90vh]"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#6EA8FE]/15 border border-[#6EA8FE]/30 flex items-center justify-center text-[#87BAFF]">
              <Download className="w-4 h-4" />
            </div>
            <div>
              <h3 id="export-modal-title" className="text-[14.5px] font-semibold text-white leading-tight">
                Export Studio Artwork
              </h3>
              <p className="text-[11.5px] text-slate-400">
                High-resolution raster, genuine vector SVG, text, or zero-drop HD video
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={isExporting}
            onClick={onClose}
            aria-label="Close export modal"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] disabled:opacity-40 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5 overflow-y-auto">
          {/* Format Selection */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-slate-300">
                Still &amp; Vector Formats
              </span>
              <span className="text-[11px] font-mono-code text-slate-400">
                {isTxt ? 'Plain Text' : `${outW} × ${outH}px`}
              </span>
            </div>
            <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
              {IMAGE_FORMATS.map((fmt) => {
                const active = config.format === fmt.id;
                return (
                  <button
                    key={fmt.id}
                    type="button"
                    data-testid={`export-fmt-${fmt.id}`}
                    disabled={isExporting}
                    onClick={() => onChangeConfig({ format: fmt.id })}
                    className={`px-2 py-2.5 rounded-xl border text-center transition-all cursor-pointer ${
                      active
                        ? 'bg-[#6EA8FE]/16 border-[#6EA8FE]/50 text-white'
                        : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.07] hover:text-white'
                    }`}
                  >
                    <div className="flex justify-center mb-1 text-slate-300">
                      {fmt.id === 'svg' ? (
                        <FileCode2 className="w-4 h-4" />
                      ) : fmt.id === 'txt' ? (
                        <FileText className="w-4 h-4" />
                      ) : (
                        <FileImage className="w-4 h-4" />
                      )}
                    </div>
                    <div className="text-[12px] font-semibold leading-tight">{fmt.label}</div>
                  </button>
                );
              })}
            </div>

            <div className="pt-1">
              <div className="text-[12px] font-semibold text-slate-300 mb-2">
                Animation &amp; Video Formats
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {MOTION_FORMATS.map((fmt) => {
                  const active = config.format === fmt.id;
                  const unavailable =
                    (fmt.id === 'mp4' && !mp4Supported) ||
                    (fmt.id === 'webm' && !webmSupported && !webCodecsReady);
                  return (
                    <button
                      key={fmt.id}
                      type="button"
                      data-testid={`export-fmt-${fmt.id}`}
                      disabled={isExporting}
                      onClick={() => onChangeConfig({ format: fmt.id })}
                      className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer flex items-center gap-2 ${
                        active
                          ? 'bg-[#6EA8FE]/16 border-[#6EA8FE]/50 text-white'
                          : 'bg-white/[0.03] border-white/[0.08] text-slate-300 hover:bg-white/[0.07] hover:text-white'
                      }`}
                    >
                      <Film className="w-4 h-4 shrink-0 text-slate-300" />
                      <div className="min-w-0">
                        <div className="text-[12px] font-semibold leading-tight flex items-center gap-1">
                          {fmt.label}
                          {unavailable && (
                            <span className="text-[9.5px] font-normal text-amber-300/90">(fallback)</span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-slate-400 truncate">{fmt.desc}</div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Filename */}
          <div className="space-y-1.5">
            <label htmlFor="export-filename" className="block text-[12px] font-medium text-slate-300">
              File Name
            </label>
            <div className="flex items-center rounded-lg bg-white/[0.05] border border-white/[0.11] focus-within:border-[#5EA2FF]/65 overflow-hidden">
              <input
                id="export-filename"
                type="text"
                disabled={isExporting}
                value={config.filename}
                onChange={(e) => onChangeConfig({ filename: e.target.value })}
                className="flex-1 h-9 px-3 bg-transparent text-[13px] text-white focus:outline-none"
              />
              <span className="px-3 text-[12px] font-mono-code text-slate-400 border-l border-white/[0.08]">
                .{config.format === 'jpeg' ? 'jpg' : config.format}
              </span>
            </div>
          </div>

          {/* Contextual Export Parameters — Still & Vector */}
          {(isRaster || isSvg) && (
            <div className="glass-surface-subtle rounded-xl p-3.5 space-y-3.5">
              <div className="flex items-center justify-between gap-4">
                <span className="text-[12px] font-medium text-slate-300">Resolution Scale</span>
                <div className="flex items-center gap-1">
                  {[1, 1.5, 2, 3].map((sc) => (
                    <button
                      key={sc}
                      type="button"
                      disabled={isExporting}
                      onClick={() => onChangeConfig({ scale: sc })}
                      className={`h-7 px-2.5 rounded-lg text-[12px] font-mono-code transition-colors cursor-pointer ${
                        config.scale === sc
                          ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/50'
                          : 'bg-white/[0.04] text-slate-300 border border-white/[0.07] hover:bg-white/[0.09]'
                      }`}
                    >
                      {sc}×
                    </button>
                  ))}
                </div>
              </div>

              {(config.format === 'jpeg' || config.format === 'webp') && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-slate-300">Compression Quality</span>
                    <span className="font-mono-code text-slate-200">{config.quality}%</span>
                  </div>
                  <input
                    type="range"
                    min={40}
                    max={100}
                    step={1}
                    disabled={isExporting}
                    value={config.quality}
                    onChange={(e) => onChangeConfig({ quality: Number(e.target.value) })}
                    className="studio-slider"
                  />
                </div>
              )}

              {config.format !== 'jpeg' && (
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="text-[12px] text-slate-300">Transparent Background</span>
                  <input
                    type="checkbox"
                    disabled={isExporting}
                    checked={config.transparent}
                    onChange={(e) => onChangeConfig({ transparent: e.target.checked })}
                    className="accent-[#5EA2FF] w-4 h-4 rounded cursor-pointer"
                  />
                </label>
              )}

              {isSvg && (
                <>
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-[12px] text-slate-300">Include Vector Glow &amp; CRT Filters</span>
                    <input
                      type="checkbox"
                      disabled={isExporting}
                      checked={config.svgFilters}
                      onChange={(e) => onChangeConfig({ svgFilters: e.target.checked })}
                      className="accent-[#5EA2FF] w-4 h-4 rounded cursor-pointer"
                    />
                  </label>
                  <label className="flex items-center justify-between gap-3 cursor-pointer">
                    <span className="text-[12px] text-slate-300">Preserve Editable Layer Groups (&lt;g&gt;)</span>
                    <input
                      type="checkbox"
                      disabled={isExporting}
                      checked={config.svgGroups}
                      onChange={(e) => onChangeConfig({ svgGroups: e.target.checked })}
                      className="accent-[#5EA2FF] w-4 h-4 rounded cursor-pointer"
                    />
                  </label>
                  <p className="text-[11px] text-slate-400 leading-relaxed pt-0.5">
                    Exports genuine vector &lt;text&gt;, &lt;circle&gt;, &lt;rect&gt;, &lt;polygon&gt;, and &lt;path&gt; geometry with zero embedded raster images.
                  </p>
                </>
              )}
            </div>
          )}

          {/* Contextual Export Parameters — Motion & Video */}
          {isMotion && (
            <div className="glass-surface-subtle rounded-xl p-3.5 space-y-3.5">
              {/* Video Resolution */}
              {isVideo && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[12px] font-medium text-slate-300">Resolution</span>
                  <div className="flex items-center gap-1 flex-wrap justify-end">
                    {VIDEO_RESOLUTION_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isExporting}
                        onClick={() => onChangeConfig({ videoResolution: opt.id })}
                        className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer ${
                          videoResPreset === opt.id
                            ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/50'
                            : 'bg-white/[0.04] text-slate-300 border border-white/[0.07] hover:bg-white/[0.09]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Video Quality / Bitrate */}
              {isVideo && (
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <span className="text-[12px] font-medium text-slate-300">Video Quality</span>
                    <div className="text-[10.5px] font-mono-code text-slate-400">
                      ~{videoBitrateMbps} Mbps target
                    </div>
                  </div>
                  <div className="flex items-center gap-1">
                    {VIDEO_QUALITY_OPTIONS.map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isExporting}
                        onClick={() => onChangeConfig({ videoQuality: opt.id })}
                        className={`h-7 px-2.5 rounded-lg text-[11.5px] font-medium transition-colors cursor-pointer ${
                          videoQualityPreset === opt.id
                            ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/50'
                            : 'bg-white/[0.04] text-slate-300 border border-white/[0.07] hover:bg-white/[0.09]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Audio & Crunchy ASMR Mode */}
              {isVideo && (
                <div className="space-y-2 pt-0.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[12px] font-medium text-slate-300">Audio Track</span>
                    <div className="flex items-center gap-1">
                      {(
                        [
                          { id: 'asmr', label: 'ASMR Crunchy' },
                          { id: 'original', label: 'Original' },
                          { id: 'mute', label: 'Mute' },
                        ] as { id: VideoAudioMode; label: string }[]
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isExporting}
                          onClick={() =>
                            onChangeConfig({
                              audioMode: opt.id,
                              keepAudio: opt.id !== 'mute',
                            })
                          }
                          className={`h-7 px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                            videoAudioMode === opt.id
                              ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/50'
                              : 'bg-white/[0.04] text-slate-300 border border-white/[0.07] hover:bg-white/[0.09]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {videoAudioMode === 'asmr' && (
                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-slate-400">ASMR Lo-Fi Crunch &amp; Crackle</span>
                        <span className="font-mono-code text-slate-300">
                          {Math.round(asmrIntensity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.15}
                        max={1}
                        step={0.05}
                        disabled={isExporting}
                        value={asmrIntensity}
                        onChange={(e) => onChangeConfig({ asmrIntensity: Number(e.target.value) })}
                        className="studio-slider"
                      />
                    </div>
                  )}
                </div>
              )}

              {/* Frame Rate */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="text-slate-300">Frame Rate (FPS)</span>
                  <span className="font-mono-code text-slate-200">{effectiveFps} fps</span>
                </div>
                <input
                  type="range"
                  min={isGif ? 8 : 15}
                  max={isGif ? 24 : 60}
                  step={1}
                  disabled={isExporting}
                  value={effectiveFps}
                  onChange={(e) => onChangeConfig({ fps: Number(e.target.value) })}
                  className="studio-slider"
                />
              </div>

              {/* Duration / Range Mode */}
              {isVideo && hasVideoSource ? (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[12px] font-medium text-slate-300">Duration Range</span>
                    <span className="text-[11px] font-mono-code text-slate-200">
                      {formatDurationLabel(videoRange.duration)} ({Math.round(videoRange.duration * effectiveFps)} frames)
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'full', label: `Full (${formatDurationLabel(videoDuration)})` },
                        { id: 'trim', label: `Trim (${formatDurationLabel(trimSpan)})` },
                        { id: 'custom', label: 'Custom' },
                      ] as { id: VideoRangeMode; label: string }[]
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={isExporting}
                        onClick={() =>
                          onChangeConfig({
                            videoRangeMode: opt.id,
                            ...(opt.id === 'custom'
                              ? { duration: Math.min(customMaxDuration, Math.max(1, config.duration || customMaxDuration)) }
                              : {}),
                          })
                        }
                        className={`h-8 px-2 rounded-lg text-[11px] font-medium transition-colors cursor-pointer truncate ${
                          videoRangeMode === opt.id
                            ? 'bg-[#6EA8FE]/20 text-white border border-[#6EA8FE]/50'
                            : 'bg-white/[0.04] text-slate-300 border border-white/[0.07] hover:bg-white/[0.09]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {videoRangeMode === 'custom' && (
                    <div className="space-y-1.5 pt-1">
                      <div className="flex items-center justify-between text-[11.5px]">
                        <span className="text-slate-400">Custom Length (up to full video)</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="number"
                            min={0.5}
                            max={customMaxDuration}
                            step={0.5}
                            disabled={isExporting}
                            value={Number(Math.min(customMaxDuration, config.duration).toFixed(1))}
                            onChange={(e) => {
                              const v = Number(e.target.value);
                              if (Number.isFinite(v)) {
                                onChangeConfig({
                                  duration: Math.max(0.5, Math.min(customMaxDuration, v)),
                                });
                              }
                            }}
                            className="w-16 h-6 px-2 rounded bg-white/[0.06] border border-white/[0.12] text-right font-mono-code text-[11.5px] text-white focus:outline-none"
                          />
                          <span className="text-slate-400 font-mono-code">s</span>
                        </div>
                      </div>
                      <input
                        type="range"
                        min={0.5}
                        max={customMaxDuration}
                        step={0.5}
                        disabled={isExporting}
                        value={Math.min(customMaxDuration, Math.max(0.5, config.duration))}
                        onChange={(e) => onChangeConfig({ duration: Number(e.target.value) })}
                        className="studio-slider"
                      />
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-[12px]">
                    <span className="text-slate-300">Capture Duration</span>
                    <span className="font-mono-code text-slate-200">{config.duration.toFixed(1)}s</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={isGif ? 15 : 60}
                    step={0.5}
                    disabled={isExporting}
                    value={Math.min(isGif ? 15 : 60, config.duration)}
                    onChange={(e) => onChangeConfig({ duration: Number(e.target.value) })}
                    className="studio-slider"
                  />
                </div>
              )}

              {isVideo && config.format === 'webm' && webCodecsReady && (
                <p className="text-[11px] text-emerald-300/90 leading-relaxed">
                  Offline frame-by-frame HD encoder active — renders every frame deterministically with zero frame drops at full {effectiveFps}fps.
                </p>
              )}

              {config.format === 'mp4' && !mp4Supported && (
                <p className="text-[11.5px] text-amber-300/90 leading-relaxed">
                  Native MediaRecorder MP4 is not supported in this browser; exporting will automatically use Offline HD WebM so your video downloads cleanly without frame drops.
                </p>
              )}
            </div>
          )}

          {/* Export Progress Feedback */}
          {(isExporting || exportMessage) && (
            <div className="glass-surface-subtle rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-[12px] gap-2">
                <span className="flex items-center gap-2 text-slate-200 min-w-0">
                  {isExporting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-[#5EA2FF] shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  )}
                  <span className="truncate">{exportMessage || 'Encoding export…'}</span>
                </span>
                <span className="font-mono-code text-slate-300 shrink-0">{Math.round(exportProgress)}%</span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  className="h-full bg-[#5EA2FF] transition-all duration-150"
                  style={{ width: `${Math.min(100, Math.max(0, exportProgress))}%` }}
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 border-t border-white/[0.08] flex items-center justify-end gap-2 shrink-0 bg-white/[0.02]">
          {isExporting && onCancelExport ? (
            <button
              type="button"
              onClick={onCancelExport}
              className="h-8 px-3.5 rounded-lg text-[12.5px] font-medium text-rose-300 hover:text-white bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/30 transition-colors cursor-pointer"
            >
              Cancel Export
            </button>
          ) : (
            <button
              type="button"
              disabled={isExporting}
              onClick={onClose}
              className="h-8 px-3.5 rounded-lg text-[12.5px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] disabled:opacity-40 transition-colors cursor-pointer"
            >
              Close
            </button>
          )}
          <button
            type="button"
            data-testid="confirm-export-btn"
            disabled={isExporting}
            onClick={onRunExport}
            className="h-8 px-4 rounded-lg bg-[#6EA8FE] hover:bg-[#82B5FF] disabled:opacity-50 text-[#070B13] text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer shadow-[0_2px_12px_rgba(110,168,254,0.28)]"
          >
            {isExporting ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Exporting…</span>
              </>
            ) : (
              <>
                <Download className="w-3.5 h-3.5" />
                <span>Download .{config.format === 'jpeg' ? 'jpg' : config.format}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};
