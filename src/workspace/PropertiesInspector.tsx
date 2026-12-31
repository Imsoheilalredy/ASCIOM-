import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Compass,
  Eye,
  EyeOff,
  Film,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  Wand2,
} from 'lucide-react';
import { CHAR_LIBRARIES, FONT_OPTIONS } from '../engine/charLibraries';
import type {
  AdvancedTechnique,
  AsciiLayer,
  BaseRenderEngineId,
  CharLibraryKey,
  ChromaticColorMode,
  ComposeMode,
  CrtPhosphor,
  CustomCharMode,
  CustomPreset,
  HalftoneStyle,
  LuminousStyle,
  MaskTool,
  StillMotionMode,
  StudioState,
} from '../engine/types';
import { getEngineMetaById } from '../studio/engineFamilies';
import { EXPLORE_PRESETS } from '../studio/exploreCatalog';

export interface PropertiesInspectorProps {
  state: StudioState;
  customPresets: CustomPreset[];
  selectedPresetId: string;
  hasMedia: boolean;
  onUpdateState: (updater: (prev: StudioState) => StudioState, commitHistory?: boolean) => void;
  onCommitHistory: () => void;
  onResetEngine: () => void;
  onApplyPreset: (presetId: string) => void;
  onOpenSavePreset: () => void;
  onDeleteCustomPreset: (presetId: string) => void;
  onOpenExplore: () => void;
  onExtractPalette: () => void;
  onAutoDetectSubject: () => void;
  onMaskAction: (op: 'invert' | 'expand' | 'contract' | 'feather' | 'clear') => void;
  onImportVideo: () => void;
  onLoadDemoMotion: () => void;
  className?: string;
}

interface CustomCharsControlProps {
  value: string;
  mode: CustomCharMode;
  compact?: boolean;
  onChangeChars: (val: string) => void;
  onChangeMode: (mode: CustomCharMode) => void;
  onCommit: () => void;
}

const CustomCharsControl: React.FC<CustomCharsControlProps> = ({
  value,
  mode,
  compact = false,
  onChangeChars,
  onChangeMode,
  onCommit,
}) => (
  <div className="space-y-1.5 rounded-lg bg-white/[0.03] border border-white/[0.08] p-2">
    <div className="flex items-center justify-between gap-2">
      <label className="text-[11px] font-medium text-slate-300">
        {mode === 'phrase' ? 'Custom Text / Phrase' : 'Custom Ramp (Dark → Bright)'}
      </label>
      <div className="flex items-center gap-1">
        {(
          [
            { id: 'phrase', label: 'Text Flow' },
            { id: 'ramp', label: 'Ramp' },
          ] as { id: CustomCharMode; label: string }[]
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => onChangeMode(opt.id)}
            className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer ${
              mode === opt.id
                ? 'bg-[#6EA8FE]/25 text-white border border-[#6EA8FE]/55'
                : 'bg-white/[0.04] text-slate-400 border border-white/[0.08] hover:text-slate-200'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>
    </div>
    <input
      type="text"
      value={value}
      placeholder={mode === 'phrase' ? 'Type any word or sentence…' : ' .:-=+*#%@'}
      onChange={(e) => onChangeChars(e.target.value)}
      onBlur={onCommit}
      className={`w-full ${compact ? 'h-7 text-[11.5px]' : 'h-8 text-[12px]'} px-2.5 rounded-md bg-white/[0.05] border border-white/[0.12] font-mono-code text-white placeholder:text-slate-500 focus:border-[#6EA8FE]/65 focus:outline-none`}
    />
    <p className="text-[10px] text-slate-400 leading-snug">
      {mode === 'phrase'
        ? 'Repeats your exact words & symbols across the image.'
        : 'Maps your characters from dark tones to bright highlights.'}
    </p>
  </div>
);

const CHAR_LIB_ENTRIES = Object.entries(CHAR_LIBRARIES) as [CharLibraryKey, { label: string }][];

const LUMINOUS_PRESET_COLORS: Record<Exclude<LuminousStyle, 'neon' | 'custom'>, string> = {
  white_phosphor: '#eaf3ff',
  green_phosphor: '#34ff8c',
  blue_phosphor: '#6ea8fe',
  red_phosphor: '#ff4d5a',
  amber_phosphor: '#ffb230',
};

export const PropertiesInspector: React.FC<PropertiesInspectorProps> = ({
  state,
  customPresets,
  selectedPresetId,
  hasMedia,
  onUpdateState,
  onCommitHistory,
  onResetEngine,
  onApplyPreset,
  onOpenSavePreset,
  onDeleteCustomPreset,
  onOpenExplore,
  onExtractPalette,
  onAutoDetectSubject,
  onMaskAction,
  onImportVideo,
  onLoadDemoMotion,
  className = '',
}) => {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const { family, engine } = getEngineMetaById(state.activeEngine);
  const isCustomSelected = customPresets.some((p) => p.id === selectedPresetId);

  const enginePresets = EXPLORE_PRESETS.filter((p) => p.engine === state.activeEngine);
  const otherPresets = EXPLORE_PRESETS.filter((p) => p.engine !== state.activeEngine);

  const patchEngine = <K extends keyof StudioState>(
    key: K,
    patch: Partial<StudioState[K]>,
    commit = false
  ) => {
    onUpdateState(
      (prev) => ({
        ...prev,
        [key]: { ...(prev[key] as object), ...(patch as object) },
      }),
      commit
    );
  };

  const updateLayer = (layerId: number, patch: Partial<AsciiLayer>, commit = false) => {
    onUpdateState(
      (prev) => ({
        ...prev,
        layered: {
          ...prev.layered,
          layers: prev.layered.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)),
        },
      }),
      commit
    );
  };

  const addLayer = () => {
    onUpdateState((prev) => {
      const nextId = prev.layered.layers.reduce((m, l) => Math.max(m, l.id), 0) + 1;
      const newLayer: AsciiLayer = {
        id: nextId,
        name: `Layer ${nextId}`,
        visible: true,
        library: 'standard',
        opacity: 0.75,
        brightness: 0,
        density: 1.0,
        offsetX: 0,
        offsetY: 0,
        color: '#8cc0ff',
        blend: 'screen',
        minLuma: 0.2,
        maxLuma: 0.95,
      };
      return {
        ...prev,
        layered: { ...prev.layered, layers: [...prev.layered.layers, newLayer] },
      };
    }, true);
  };

  const removeLayer = (layerId: number) => {
    onUpdateState((prev) => {
      if (prev.layered.layers.length <= 1) return prev;
      return {
        ...prev,
        layered: {
          ...prev.layered,
          layers: prev.layered.layers.filter((l) => l.id !== layerId),
        },
      };
    }, true);
  };

  const showCrtChainToggle = ['classic', 'layered', 'chromatic', 'luminous', 'video'].includes(
    state.activeEngine
  );

  return (
    <aside
      aria-label="Properties Inspector"
      className={`glass-panel rounded-2xl flex flex-col min-h-0 overflow-hidden select-none ${className}`}
    >
      {/* Inspector Header */}
      <div className="px-4 py-3 border-b border-white/[0.07] shrink-0 flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] text-slate-400 leading-tight">{family.label}</div>
          <h2 className="text-[13.5px] font-semibold text-white truncate">{engine.name}</h2>
        </div>
        <button
          type="button"
          onClick={onResetEngine}
          title="Reset current engine parameters to defaults"
          className="h-7 px-2 rounded-lg text-[11.5px] text-slate-400 hover:text-white hover:bg-white/[0.07] flex items-center gap-1 transition-colors cursor-pointer shrink-0"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>Reset</span>
        </button>
      </div>

      {/* Scrollable Inspector Body: 1. Presets · 2. Essentials · 3. Advanced */}
      <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3.5 space-y-5">
        {/* SECTION 1: PRESETS */}
        <section aria-label="Presets" className="space-y-2.5">
          <div className="flex items-center justify-between">
            <h3 className="text-[12px] font-semibold text-slate-200">Presets</h3>
            <div className="flex items-center gap-1.5">
              {isCustomSelected && (
                <button
                  type="button"
                  onClick={() => onDeleteCustomPreset(selectedPresetId)}
                  title="Delete selected custom preset"
                  aria-label="Delete selected custom preset"
                  className="h-6 w-6 rounded-md flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-white/[0.07] transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              )}
              <button
                type="button"
                onClick={onOpenSavePreset}
                title="Save current parameters as a reusable preset"
                className="h-6 px-2 rounded-md text-[11px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Save className="w-3 h-3" />
                <span>Save</span>
              </button>
              <button
                type="button"
                onClick={onOpenExplore}
                title="Browse visual preset thumbnails in Explore"
                className="h-6 px-2 rounded-md text-[11px] font-medium text-[#7DB8FF] hover:bg-[#6EA8FE]/15 flex items-center gap-1 transition-colors cursor-pointer"
              >
                <Compass className="w-3 h-3" />
                <span>Gallery</span>
              </button>
            </div>
          </div>

          <select
            aria-label="Engine Presets"
            data-testid="inspector-preset-select"
            value={selectedPresetId}
            onChange={(e) => {
              if (e.target.value) onApplyPreset(e.target.value);
            }}
            className="w-full h-8 px-2.5 rounded-lg bg-white/[0.05] border border-white/[0.1] text-[12.5px] text-slate-100 focus:border-[#6EA8FE]/65 focus:outline-none cursor-pointer"
          >
            <option value="" className="bg-[#12151C]">
              Choose a preset…
            </option>
            {enginePresets.length > 0 && (
              <optgroup label={`${engine.name} Presets`} className="bg-[#12151C]">
                {enginePresets.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#12151C]">
                    {p.name}
                  </option>
                ))}
              </optgroup>
            )}
            {customPresets.length > 0 && (
              <optgroup label="Saved Custom Presets" className="bg-[#12151C]">
                {customPresets.map((p) => (
                  <option key={p.id} value={p.id} className="bg-[#12151C]">
                    {p.name}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Other Studio Presets" className="bg-[#12151C]">
              {otherPresets.map((p) => (
                <option key={p.id} value={p.id} className="bg-[#12151C]">
                  {p.name} ({p.engineLabel})
                </option>
              ))}
            </optgroup>
          </select>
        </section>

        <div className="h-px bg-white/[0.07]" />

        {/* === 1. CLASSIC ASCII === */}
        {state.activeEngine === 'classic' && (
          <div className="space-y-4">
            <InspectorTier title="Essentials">
              <SelectControl
                label="Character Set"
                tooltip="Glyph sequence ordered from dark to bright tones"
                testId="classic-library-select"
                value={state.classic.library}
                options={CHAR_LIB_ENTRIES.map(([k, v]) => ({ value: k, label: v.label }))}
                onChange={(v) => patchEngine('classic', { library: v as CharLibraryKey }, true)}
              />
              {state.classic.library === 'custom' && (
                <CustomCharsControl
                  value={state.classic.customChars}
                  mode={state.classic.customMode ?? 'phrase'}
                  onChangeChars={(val) => patchEngine('classic', { customChars: val }, false)}
                  onChangeMode={(mode) => patchEngine('classic', { customMode: mode }, true)}
                  onCommit={onCommitHistory}
                />
              )}
              <SliderControl
                label="Cell Size"
                tooltip="Height of each ASCII character cell in pixels"
                testId="classic-cellsize-slider"
                value={state.classic.cellSize}
                min={4}
                max={24}
                step={1}
                suffix="px"
                onChange={(v) => patchEngine('classic', { cellSize: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Contrast"
                tooltip="Expands or compresses tonal separation across glyphs"
                value={state.classic.contrast}
                min={-60}
                max={100}
                step={1}
                onChange={(v) => patchEngine('classic', { contrast: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Brightness"
                tooltip="Shifts overall image luminance before character mapping"
                value={state.classic.brightness}
                min={-60}
                max={60}
                step={1}
                onChange={(v) => patchEngine('classic', { brightness: v })}
                onCommit={onCommitHistory}
              />
              <div className="grid grid-cols-2 gap-2">
                <ColorControl
                  label="Glyph Ink"
                  value={state.classic.fgColor}
                  onChange={(v) => patchEngine('classic', { fgColor: v }, true)}
                />
                <ColorControl
                  label="Canvas"
                  value={state.classic.bgColor}
                  onChange={(v) => patchEngine('classic', { bgColor: v }, true)}
                />
              </div>
              <ToggleControl
                label="Invert Luminance"
                checked={state.classic.invert}
                onChange={(v) => patchEngine('classic', { invert: v }, true)}
              />
            </InspectorTier>

            <AdvancedTier open={advancedOpen} onToggle={() => setAdvancedOpen((o) => !o)}>
              <SelectControl
                label="Typeface"
                value={state.classic.fontFamily}
                options={FONT_OPTIONS.map((f) => ({ value: f.id, label: f.label }))}
                onChange={(v) => patchEngine('classic', { fontFamily: v }, true)}
              />
              <SliderControl
                label="Edge Boost"
                tooltip="Accentuates structural silhouettes using Sobel gradients"
                value={state.classic.edgeBoost}
                min={0}
                max={100}
                step={1}
                onChange={(v) => patchEngine('classic', { edgeBoost: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Binary Threshold"
                tooltip="Forces pure two-tone contrast above a luminance cutoff (0 disables)"
                value={state.classic.threshold}
                min={0}
                max={255}
                step={1}
                onChange={(v) => patchEngine('classic', { threshold: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Resolution Factor"
                value={state.classic.resolution}
                min={0.5}
                max={1.8}
                step={0.05}
                suffix="×"
                onChange={(v) => patchEngine('classic', { resolution: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Character Spacing"
                value={state.classic.charSpacing}
                min={-3}
                max={8}
                step={0.5}
                suffix="px"
                onChange={(v) => patchEngine('classic', { charSpacing: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Line Spacing"
                value={state.classic.lineSpacing}
                min={0.7}
                max={1.6}
                step={0.05}
                suffix="×"
                onChange={(v) => patchEngine('classic', { lineSpacing: v })}
                onCommit={onCommitHistory}
              />
              {state.classic.library === 'random' && (
                <SliderControl
                  label="Random Seed"
                  value={state.classic.randomSeed}
                  min={1}
                  max={200}
                  step={1}
                  onChange={(v) => patchEngine('classic', { randomSeed: v })}
                  onCommit={onCommitHistory}
                />
              )}
              <ToggleControl
                label="Calibrate Glyph Density"
                tooltip="Automatically sorts characters by measured visual ink weight"
                checked={state.classic.calibrateDensity}
                onChange={(v) => patchEngine('classic', { calibrateDensity: v }, true)}
              />
              <ToggleControl
                label="Reverse Character Ramp"
                checked={state.classic.reverseOrder}
                onChange={(v) => patchEngine('classic', { reverseOrder: v }, true)}
              />
              <ToggleControl
                label="Transparent Background"
                checked={state.classic.transparentBg}
                onChange={(v) => patchEngine('classic', { transparentBg: v }, true)}
              />
            </AdvancedTier>
          </div>
        )}

        {/* === 2. LAYERED ASCII === */}
        {state.activeEngine === 'layered' && (
          <div className="space-y-4">
            <InspectorTier title="Essentials">
              <SliderControl
                label="Cell Size"
                value={state.layered.cellSize}
                min={5}
                max={22}
                step={1}
                suffix="px"
                onChange={(v) => patchEngine('layered', { cellSize: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Contrast"
                value={state.layered.contrast}
                min={-40}
                max={90}
                step={1}
                onChange={(v) => patchEngine('layered', { contrast: v })}
                onCommit={onCommitHistory}
              />
              <ToggleControl
                label="Sample Source Color"
                checked={state.layered.useSourceColor}
                onChange={(v) => patchEngine('layered', { useSourceColor: v }, true)}
              />

              {/* Layer Stack */}
              <div className="pt-1 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11.5px] font-medium text-slate-300">
                    Depth Planes ({state.layered.layers.length})
                  </span>
                  <button
                    type="button"
                    onClick={addLayer}
                    className="h-6 px-2 rounded-md bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-slate-200 flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Layer</span>
                  </button>
                </div>

                <div className="space-y-2">
                  {state.layered.layers.map((layer) => (
                    <div key={layer.id} className="glass-surface-subtle rounded-xl p-2.5 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <button
                            type="button"
                            onClick={() => updateLayer(layer.id, { visible: !layer.visible }, true)}
                            aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                            className="text-slate-300 hover:text-white cursor-pointer"
                          >
                            {layer.visible ? (
                              <Eye className="w-3.5 h-3.5 text-[#7DB8FF]" />
                            ) : (
                              <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                            )}
                          </button>
                          <span className="text-[12px] font-medium text-white truncate">
                            {layer.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {!state.layered.useSourceColor && (
                            <input
                              type="color"
                              aria-label={`${layer.name} color`}
                              value={layer.color}
                              onChange={(e) => updateLayer(layer.id, { color: e.target.value }, true)}
                              className="studio-color"
                            />
                          )}
                          {state.layered.layers.length > 1 && (
                            <button
                              type="button"
                              onClick={() => removeLayer(layer.id)}
                              aria-label={`Remove ${layer.name}`}
                              className="w-6 h-6 rounded-md flex items-center justify-center text-slate-400 hover:text-rose-400 hover:bg-white/[0.07] cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2">
                        <SelectControl
                          label="Glyphs"
                          compact
                          value={layer.library}
                          options={CHAR_LIB_ENTRIES.map(([k, v]) => ({ value: k, label: v.label }))}
                          onChange={(v) => updateLayer(layer.id, { library: v as CharLibraryKey }, true)}
                        />
                        <SelectControl
                          label="Blend"
                          compact
                          value={layer.blend}
                          options={[
                            { value: 'source-over', label: 'Normal' },
                            { value: 'screen', label: 'Screen' },
                            { value: 'lighter', label: 'Additive' },
                            { value: 'multiply', label: 'Multiply' },
                            { value: 'overlay', label: 'Overlay' },
                          ]}
                          onChange={(v) =>
                            updateLayer(layer.id, { blend: v as GlobalCompositeOperation }, true)
                          }
                        />
                      </div>

                      {layer.library === 'custom' && (
                        <CustomCharsControl
                          compact
                          value={layer.customChars ?? state.classic.customChars}
                          mode={layer.customMode ?? state.classic.customMode ?? 'phrase'}
                          onChangeChars={(val) => updateLayer(layer.id, { customChars: val }, false)}
                          onChangeMode={(mode) => updateLayer(layer.id, { customMode: mode }, true)}
                          onCommit={onCommitHistory}
                        />
                      )}

                      <SliderControl
                        label="Opacity"
                        value={layer.opacity}
                        min={0}
                        max={1}
                        step={0.05}
                        onChange={(v) => updateLayer(layer.id, { opacity: v })}
                        onCommit={onCommitHistory}
                      />

                      {advancedOpen && (
                        <>
                          <div className="grid grid-cols-2 gap-2">
                            <SliderControl
                              label="Min Luma"
                              value={layer.minLuma}
                              min={0}
                              max={0.9}
                              step={0.05}
                              onChange={(v) => updateLayer(layer.id, { minLuma: v })}
                              onCommit={onCommitHistory}
                            />
                            <SliderControl
                              label="Max Luma"
                              value={layer.maxLuma}
                              min={0.1}
                              max={1}
                              step={0.05}
                              onChange={(v) => updateLayer(layer.id, { maxLuma: v })}
                              onCommit={onCommitHistory}
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <SliderControl
                              label="Offset X"
                              value={layer.offsetX}
                              min={-12}
                              max={12}
                              step={1}
                              suffix="px"
                              onChange={(v) => updateLayer(layer.id, { offsetX: v })}
                              onCommit={onCommitHistory}
                            />
                            <SliderControl
                              label="Offset Y"
                              value={layer.offsetY}
                              min={-12}
                              max={12}
                              step={1}
                              suffix="px"
                              onChange={(v) => updateLayer(layer.id, { offsetY: v })}
                              onCommit={onCommitHistory}
                            />
                          </div>
                        </>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </InspectorTier>

            <AdvancedTier open={advancedOpen} onToggle={() => setAdvancedOpen((o) => !o)}>
              <ColorControl
                label="Canvas Background"
                value={state.layered.bgColor}
                onChange={(v) => patchEngine('layered', { bgColor: v }, true)}
              />
              <ToggleControl
                label="Transparent Background"
                checked={state.layered.transparentBg}
                onChange={(v) => patchEngine('layered', { transparentBg: v }, true)}
              />
              <p className="text-[11px] text-slate-400 leading-relaxed">
                Layer luminance bands and pixel offsets are now revealed inside each plane above.
              </p>
            </AdvancedTier>
          </div>
        )}

        {/* === 3. CHROMATIC ASCII === */}
        {state.activeEngine === 'chromatic' && (
          <div className="space-y-4">
            <InspectorTier title="Essentials">
              <SelectControl
                label="Color Mode"
                value={state.chromatic.colorMode}
                options={[
                  { value: 'rgb', label: 'Full Source RGB' },
                  { value: 'duotone', label: 'Duotone Ramp' },
                  { value: 'gradient', label: 'Multi-Stop Gradient' },
                  { value: 'limited', label: 'Extracted Limited Palette' },
                  { value: 'custom', label: 'Custom Palette' },
                  { value: 'channel_rgb', label: 'RGB Channel Split' },
                  { value: 'multicolor_layered', label: 'Multicolor Layered' },
                  { value: 'mono', label: 'Achromatic Mono' },
                ]}
                onChange={(v) => patchEngine('chromatic', { colorMode: v as ChromaticColorMode }, true)}
              />
              <SelectControl
                label="Character Set"
                value={state.chromatic.library}
                options={CHAR_LIB_ENTRIES.map(([k, v]) => ({ value: k, label: v.label }))}
                onChange={(v) => patchEngine('chromatic', { library: v as CharLibraryKey }, true)}
              />
              {state.chromatic.library === 'custom' && (
                <CustomCharsControl
                  value={state.chromatic.customChars ?? state.classic.customChars}
                  mode={state.chromatic.customMode ?? state.classic.customMode ?? 'phrase'}
                  onChangeChars={(val) => patchEngine('chromatic', { customChars: val }, false)}
                  onChangeMode={(mode) => patchEngine('chromatic', { customMode: mode }, true)}
                  onCommit={onCommitHistory}
                />
              )}
              <SliderControl
                label="Cell Size"
                value={state.chromatic.cellSize}
                min={4}
                max={22}
                step={1}
                suffix="px"
                onChange={(v) => patchEngine('chromatic', { cellSize: v })}
                onCommit={onCommitHistory}
              />

              {state.chromatic.colorMode === 'duotone' && (
                <div className="grid grid-cols-2 gap-2">
                  <ColorControl
                    label="Shadow"
                    value={state.chromatic.duoDark}
                    onChange={(v) => patchEngine('chromatic', { duoDark: v }, true)}
                  />
                  <ColorControl
                    label="Highlight"
                    value={state.chromatic.duoLight}
                    onChange={(v) => patchEngine('chromatic', { duoLight: v }, true)}
                  />
                </div>
              )}

              {state.chromatic.colorMode === 'gradient' && (
                <div className="space-y-1.5">
                  <span className="text-[11.5px] text-slate-300">Gradient Stops</span>
                  <div className="flex items-center gap-1.5">
                    {state.chromatic.gradStops.map((hex, idx) => (
                      <input
                        key={idx}
                        type="color"
                        aria-label={`Gradient stop ${idx + 1}`}
                        value={hex}
                        onChange={(e) => {
                          const next = [...state.chromatic.gradStops];
                          next[idx] = e.target.value;
                          patchEngine('chromatic', { gradStops: next }, true);
                        }}
                        className="studio-color flex-1"
                      />
                    ))}
                  </div>
                </div>
              )}

              {(state.chromatic.colorMode === 'limited' || state.chromatic.colorMode === 'custom') && (
                <div className="space-y-2.5">
                  {state.chromatic.colorMode === 'limited' && (
                    <SliderControl
                      label="Palette Swatches"
                      value={state.chromatic.paletteCount}
                      min={2}
                      max={6}
                      step={1}
                      onChange={(v) => patchEngine('chromatic', { paletteCount: v })}
                      onCommit={onCommitHistory}
                    />
                  )}
                  <div className="flex items-center gap-1.5">
                    {state.chromatic.customPalette.map((hex, idx) => (
                      <input
                        key={idx}
                        type="color"
                        aria-label={`Palette color ${idx + 1}`}
                        value={hex}
                        onChange={(e) => {
                          const next = [...state.chromatic.customPalette];
                          next[idx] = e.target.value;
                          patchEngine('chromatic', { customPalette: next }, true);
                        }}
                        className="studio-color flex-1"
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={!hasMedia}
                    onClick={onExtractPalette}
                    className="w-full h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] disabled:opacity-40 text-[12px] font-medium text-slate-200 flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#7DB8FF]" />
                    <span>Extract Palette from Image</span>
                  </button>
                </div>
              )}

              {state.chromatic.colorMode === 'channel_rgb' && (
                <SliderControl
                  label="RGB Offset Spread"
                  value={state.chromatic.channelSpread}
                  min={1}
                  max={14}
                  step={0.5}
                  suffix="px"
                  onChange={(v) => patchEngine('chromatic', { channelSpread: v })}
                  onCommit={onCommitHistory}
                />
              )}

              <SliderControl
                label="Saturation"
                value={state.chromatic.saturation}
                min={0}
                max={2.4}
                step={0.05}
                onChange={(v) => patchEngine('chromatic', { saturation: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Contrast"
                value={state.chromatic.contrast}
                min={-50}
                max={90}
                step={1}
                onChange={(v) => patchEngine('chromatic', { contrast: v })}
                onCommit={onCommitHistory}
              />
            </InspectorTier>

            <AdvancedTier open={advancedOpen} onToggle={() => setAdvancedOpen((o) => !o)}>
              <SliderControl
                label="Hue Shift"
                value={state.chromatic.hue}
                min={-180}
                max={180}
                step={1}
                suffix="°"
                onChange={(v) => patchEngine('chromatic', { hue: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Luminance Intensity"
                value={state.chromatic.intensity}
                min={0.5}
                max={1.8}
                step={0.05}
                onChange={(v) => patchEngine('chromatic', { intensity: v })}
                onCommit={onCommitHistory}
              />
              <SelectControl
                label="Typeface"
                value={state.chromatic.fontFamily}
                options={FONT_OPTIONS.map((f) => ({ value: f.id, label: f.label }))}
                onChange={(v) => patchEngine('chromatic', { fontFamily: v }, true)}
              />
              <ColorControl
                label="Canvas Background"
                value={state.chromatic.bgColor}
                onChange={(v) => patchEngine('chromatic', { bgColor: v }, true)}
              />
              <ToggleControl
                label="Transparent Background"
                checked={state.chromatic.transparentBg}
                onChange={(v) => patchEngine('chromatic', { transparentBg: v }, true)}
              />
            </AdvancedTier>
          </div>
        )}

        {/* === 4. LUMINOUS ASCII === */}
        {state.activeEngine === 'luminous' && (
          <div className="space-y-4">
            <InspectorTier title="Essentials">
              <SelectControl
                label="Phosphor Style"
                value={state.luminous.style}
                options={[
                  { value: 'blue_phosphor', label: 'Glacier Blue Phosphor' },
                  { value: 'white_phosphor', label: 'Studio White Phosphor' },
                  { value: 'green_phosphor', label: 'Emerald Phosphor' },
                  { value: 'amber_phosphor', label: 'Amber Phosphor' },
                  { value: 'red_phosphor', label: 'Crimson Phosphor' },
                  { value: 'neon', label: 'Source Color Neon' },
                  { value: 'custom', label: 'Custom Emission Color' },
                ]}
                onChange={(v) => {
                  const st = v as LuminousStyle;
                  const nextCol =
                    st !== 'neon' && st !== 'custom'
                      ? LUMINOUS_PRESET_COLORS[st]
                      : state.luminous.lightColor;
                  patchEngine('luminous', { style: st, lightColor: nextCol }, true);
                }}
              />
              {state.luminous.style !== 'neon' && (
                <ColorControl
                  label="Emission Color"
                  value={state.luminous.lightColor}
                  onChange={(v) => patchEngine('luminous', { style: 'custom', lightColor: v }, true)}
                />
              )}
              <SliderControl
                label="Cell Size"
                value={state.luminous.cellSize}
                min={5}
                max={22}
                step={1}
                suffix="px"
                onChange={(v) => patchEngine('luminous', { cellSize: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Glow Intensity"
                value={state.luminous.glowIntensity}
                min={0.2}
                max={2.4}
                step={0.05}
                onChange={(v) => patchEngine('luminous', { glowIntensity: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Glow Radius"
                value={state.luminous.glowRadius}
                min={2}
                max={28}
                step={1}
                suffix="px"
                onChange={(v) => patchEngine('luminous', { glowRadius: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Bloom Spread"
                value={state.luminous.bloom}
                min={0}
                max={1.4}
                step={0.05}
                onChange={(v) => patchEngine('luminous', { bloom: v })}
                onCommit={onCommitHistory}
              />
            </InspectorTier>

            <AdvancedTier open={advancedOpen} onToggle={() => setAdvancedOpen((o) => !o)}>
              <SelectControl
                label="Glow Mode"
                value={state.luminous.glowMode}
                options={[
                  { value: 'multilayer', label: 'Multi-Layer Optical' },
                  { value: 'soft', label: 'Soft Diffuse Halo' },
                  { value: 'hard', label: 'Tight Filament Core' },
                ]}
                onChange={(v) =>
                  patchEngine('luminous', { glowMode: v as 'multilayer' | 'soft' | 'hard' }, true)
                }
              />
              <SelectControl
                label="Character Set"
                value={state.luminous.library}
                options={CHAR_LIB_ENTRIES.map(([k, v]) => ({ value: k, label: v.label }))}
                onChange={(v) => patchEngine('luminous', { library: v as CharLibraryKey }, true)}
              />
              {state.luminous.library === 'custom' && (
                <CustomCharsControl
                  value={state.luminous.customChars ?? state.classic.customChars}
                  mode={state.luminous.customMode ?? state.classic.customMode ?? 'phrase'}
                  onChangeChars={(val) => patchEngine('luminous', { customChars: val }, false)}
                  onChangeMode={(mode) => patchEngine('luminous', { customMode: mode }, true)}
                  onCommit={onCommitHistory}
                />
              )}
              <SliderControl
                label="Filament Brightness"
                value={state.luminous.charBrightness}
                min={0.6}
                max={2.0}
                step={0.04}
                onChange={(v) => patchEngine('luminous', { charBrightness: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Contrast"
                value={state.luminous.contrast}
                min={-40}
                max={90}
                step={1}
                onChange={(v) => patchEngine('luminous', { contrast: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Glow Softness"
                value={state.luminous.glowSoftness}
                min={0.1}
                max={1.5}
                step={0.05}
                onChange={(v) => patchEngine('luminous', { glowSoftness: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Falloff Curve"
                tooltip="Higher values restrict glow strictly to bright specular highlights"
                value={state.luminous.falloff}
                min={0.5}
                max={2.6}
                step={0.05}
                onChange={(v) => patchEngine('luminous', { falloff: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Character Opacity"
                value={state.luminous.charOpacity}
                min={0.2}
                max={1}
                step={0.02}
                onChange={(v) => patchEngine('luminous', { charOpacity: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Background Darkness"
                value={state.luminous.bgDarkness}
                min={0.7}
                max={1}
                step={0.01}
                onChange={(v) => patchEngine('luminous', { bgDarkness: v })}
                onCommit={onCommitHistory}
              />
              <ToggleControl
                label="Transparent Background"
                checked={state.luminous.transparentBg}
                onChange={(v) => patchEngine('luminous', { transparentBg: v }, true)}
              />
            </AdvancedTier>
          </div>
        )}

        {/* === 5. CRT ASCII === */}
        {state.activeEngine === 'crt' && (
          <div className="space-y-4">
            <InspectorTier title="Essentials">
              <SelectControl
                label="Phosphor Tint"
                value={state.crt.phosphor}
                options={[
                  { value: 'amber', label: 'Amber P3' },
                  { value: 'green', label: 'Green P1' },
                  { value: 'blue', label: 'Glacier Blue P4' },
                  { value: 'white', label: 'Monochrome White' },
                  { value: 'red', label: 'Red Oscilloscope' },
                  { value: 'custom', label: 'Custom Phosphor' },
                ]}
                onChange={(v) => patchEngine('crt', { phosphor: v as CrtPhosphor }, true)}
              />
              {state.crt.phosphor === 'custom' && (
                <ColorControl
                  label="Custom Phosphor"
                  value={state.crt.customColor}
                  onChange={(v) => patchEngine('crt', { customColor: v }, true)}
                />
              )}
              <SelectControl
                label="Base ASCII Engine"
                value={state.crt.baseEngine}
                options={[
                  { value: 'classic', label: 'Classic ASCII' },
                  { value: 'layered', label: 'Layered ASCII' },
                  { value: 'chromatic', label: 'Chromatic ASCII' },
                  { value: 'luminous', label: 'Luminous ASCII' },
                ]}
                onChange={(v) =>
                  patchEngine('crt', { baseEngine: v as StudioState['crt']['baseEngine'] }, true)
                }
              />
              <SliderControl
                label="Scanline Intensity"
                value={state.crt.scanlines}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => patchEngine('crt', { scanlines: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Phosphor Glow"
                value={state.crt.glow}
                min={0}
                max={1.2}
                step={0.05}
                onChange={(v) => patchEngine('crt', { glow: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Screen Curvature"
                value={state.crt.curvature}
                min={0}
                max={0.5}
                step={0.02}
                onChange={(v) => patchEngine('crt', { curvature: v })}
                onCommit={onCommitHistory}
              />
            </InspectorTier>

            <AdvancedTier open={advancedOpen} onToggle={() => setAdvancedOpen((o) => !o)}>
              <SliderControl
                label="Scanline Pitch"
                value={state.crt.scanlinePitch}
                min={2}
                max={8}
                step={1}
                suffix="px"
                onChange={(v) => patchEngine('crt', { scanlinePitch: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Bloom Halation"
                value={state.crt.bloom}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => patchEngine('crt', { bloom: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="RGB Aberration"
                value={state.crt.aberration}
                min={0}
                max={6}
                step={0.2}
                suffix="px"
                onChange={(v) => patchEngine('crt', { aberration: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Edge Vignette"
                value={state.crt.vignette}
                min={0}
                max={1}
                step={0.04}
                onChange={(v) => patchEngine('crt', { vignette: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Analog Grain Noise"
                value={state.crt.noise}
                min={0}
                max={0.6}
                step={0.02}
                onChange={(v) => patchEngine('crt', { noise: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Sync Distortion"
                value={state.crt.distortion}
                min={0}
                max={0.6}
                step={0.02}
                onChange={(v) => patchEngine('crt', { distortion: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Phosphor Persistence"
                value={state.crt.persistence}
                min={0}
                max={0.9}
                step={0.05}
                onChange={(v) => patchEngine('crt', { persistence: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Signal Flicker"
                value={state.crt.flicker}
                min={0}
                max={0.6}
                step={0.02}
                onChange={(v) => patchEngine('crt', { flicker: v })}
                onCommit={onCommitHistory}
              />
            </AdvancedTier>
          </div>
        )}

        {/* === 6. ASCII COMPOSITION === */}
        {state.activeEngine === 'compose' && (
          <div className="space-y-4">
            <InspectorTier title="Essentials">
              <SelectControl
                label="Composition Mode"
                value={state.compose.mode}
                options={[
                  { value: 'selective_ascii', label: 'Selective ASCII Region' },
                  { value: 'image_ascii_hybrid', label: 'Image / ASCII Hybrid' },
                  { value: 'pixel_ascii_hybrid', label: 'Pixelated + ASCII Hybrid' },
                  { value: 'fragmentation', label: 'ASCII Fragmentation' },
                  { value: 'masking', label: 'Isolated Mask Cutout' },
                  { value: 'partial_reconstruct', label: 'Gradient Reconstruction' },
                  { value: 'layered_comp', label: 'Additive Light Blend' },
                  { value: 'stencil_comp', label: 'Stencil Cutout' },
                ]}
                onChange={(v) => patchEngine('compose', { mode: v as ComposeMode }, true)}
              />
              <SelectControl
                label="Inner Masked Engine"
                value={state.compose.innerEngine}
                options={[
                  { value: 'classic', label: 'Classic ASCII' },
                  { value: 'layered', label: 'Layered ASCII' },
                  { value: 'chromatic', label: 'Chromatic ASCII' },
                  { value: 'luminous', label: 'Luminous ASCII' },
                  { value: 'halftone', label: 'Dot & Halftone' },
                  { value: 'advanced', label: 'Advanced Techniques' },
                ]}
                onChange={(v) =>
                  patchEngine('compose', { innerEngine: v as BaseRenderEngineId }, true)
                }
              />
              <SelectControl
                label="Outer Region Style"
                value={state.compose.outerMode}
                options={[
                  { value: 'original', label: 'Original Image' },
                  { value: 'dimmed', label: 'Dimmed Original' },
                  { value: 'transparent', label: 'Transparent' },
                  { value: 'chromatic', label: 'Chromatic ASCII' },
                  { value: 'luminous', label: 'Luminous ASCII' },
                  { value: 'halftone', label: 'Dot & Halftone' },
                ]}
                onChange={(v) =>
                  patchEngine('compose', { outerMode: v as StudioState['compose']['outerMode'] }, true)
                }
              />

              <button
                type="button"
                disabled={!hasMedia}
                onClick={onAutoDetectSubject}
                className="w-full h-8 rounded-lg bg-[#6EA8FE]/15 hover:bg-[#6EA8FE]/25 border border-[#6EA8FE]/40 disabled:opacity-40 text-[12px] font-medium text-[#9AC6FF] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Auto-Detect Subject Mask</span>
              </button>

              <div className="space-y-1.5">
                <span className="text-[11.5px] text-slate-300">Paint Mask Tool</span>
                <div className="grid grid-cols-4 gap-1">
                  {(
                    [
                      ['brush', 'Brush'],
                      ['eraser', 'Erase'],
                      ['rect', 'Rect'],
                      ['circle', 'Circle'],
                      ['lasso', 'Lasso'],
                      ['polygon', 'Poly'],
                      ['wand', 'Wand'],
                    ] as [MaskTool, string][]
                  ).map(([toolId, label]) => (
                    <button
                      key={toolId}
                      type="button"
                      onClick={() => patchEngine('compose', { tool: toolId }, true)}
                      className={`h-7 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                        state.compose.tool === toolId
                          ? 'bg-[#6EA8FE]/20 border-[#6EA8FE]/50 text-white'
                          : 'bg-white/[0.04] border-white/[0.07] text-slate-300 hover:bg-white/[0.09]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {(state.compose.tool === 'brush' || state.compose.tool === 'eraser') && (
                <SliderControl
                  label="Brush Radius"
                  value={state.compose.brushSize}
                  min={6}
                  max={140}
                  step={2}
                  suffix="px"
                  onChange={(v) => patchEngine('compose', { brushSize: v })}
                  onCommit={onCommitHistory}
                />
              )}

              {state.compose.mode === 'image_ascii_hybrid' && (
                <SliderControl
                  label="Hybrid Blend Opacity"
                  value={state.compose.hybridOpacity}
                  min={0.1}
                  max={1}
                  step={0.05}
                  onChange={(v) => patchEngine('compose', { hybridOpacity: v })}
                  onCommit={onCommitHistory}
                />
              )}

              <ToggleControl
                label="Show Mask Overlay"
                checked={state.compose.showMaskOverlay}
                onChange={(v) => patchEngine('compose', { showMaskOverlay: v }, true)}
              />
            </InspectorTier>

            <AdvancedTier open={advancedOpen} onToggle={() => setAdvancedOpen((o) => !o)}>
              {state.compose.tool === 'wand' && (
                <SliderControl
                  label="Wand Tolerance"
                  value={state.compose.wandTolerance}
                  min={5}
                  max={100}
                  step={1}
                  onChange={(v) => patchEngine('compose', { wandTolerance: v })}
                  onCommit={onCommitHistory}
                />
              )}
              <SliderControl
                label="Subject Sensitivity"
                value={state.compose.subjectSensitivity}
                min={10}
                max={90}
                step={1}
                onChange={(v) => patchEngine('compose', { subjectSensitivity: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Center Subject Bias"
                value={state.compose.subjectCenterBias}
                min={0}
                max={1}
                step={0.05}
                onChange={(v) => patchEngine('compose', { subjectCenterBias: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Mask Feather"
                value={state.compose.feather}
                min={0}
                max={24}
                step={1}
                suffix="px"
                onChange={(v) => patchEngine('compose', { feather: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Fragment Block Scale"
                value={state.compose.fragmentScale}
                min={6}
                max={48}
                step={2}
                suffix="px"
                onChange={(v) => patchEngine('compose', { fragmentScale: v })}
                onCommit={onCommitHistory}
              />
              <div className="grid grid-cols-5 gap-1 pt-1">
                {(
                  [
                    ['invert', 'Invert'],
                    ['expand', 'Grow'],
                    ['contract', 'Shrink'],
                    ['feather', 'Blur'],
                    ['clear', 'Reset'],
                  ] as ['invert' | 'expand' | 'contract' | 'feather' | 'clear', string][]
                ).map(([op, label]) => (
                  <button
                    key={op}
                    type="button"
                    disabled={!hasMedia}
                    onClick={() => onMaskAction(op)}
                    className="h-7 rounded-lg bg-white/[0.04] hover:bg-white/[0.1] border border-white/[0.08] disabled:opacity-35 text-[11px] text-slate-300 hover:text-white cursor-pointer"
                  >
                    {label}
                  </button>
                ))}
              </div>
            </AdvancedTier>
          </div>
        )}

        {/* === 7. DOT & HALFTONE === */}
        {state.activeEngine === 'halftone' && (
          <div className="space-y-4">
            <InspectorTier title="Essentials">
              <SelectControl
                label="Halftone Style"
                value={state.halftone.style}
                options={[
                  { value: 'circular', label: 'Circular Halftone' },
                  { value: 'colored', label: 'Colored Print Screen' },
                  { value: 'large_dots', label: 'Large Graphic Dots' },
                  { value: 'small_dots', label: 'Fine Micro Dots' },
                  { value: 'dense_dots', label: 'Dense Dot Matrix' },
                  { value: 'sparse_dots', label: 'Sparse Minimal Dots' },
                  { value: 'line', label: 'Engraving Line Screen' },
                  { value: 'block', label: 'Proportional Blocks' },
                  { value: 'pixel', label: 'Pixel Mosaic' },
                  { value: 'glyph_dot', label: 'Glyph + Dot Hybrid' },
                  { value: 'pixel_char', label: 'Pixel Cell + Character' },
                ]}
                onChange={(v) => patchEngine('halftone', { style: v as HalftoneStyle }, true)}
              />
              <SelectControl
                label="Color Mode"
                value={state.halftone.colorMode}
                options={[
                  { value: 'source', label: 'Source Color' },
                  { value: 'mono', label: 'Monochrome Ink' },
                  { value: 'cmyk', label: 'CMYK Halftone Plates' },
                ]}
                onChange={(v) =>
                  patchEngine('halftone', { colorMode: v as StudioState['halftone']['colorMode'] }, true)
                }
              />
              <SliderControl
                label="Grid Spacing"
                value={state.halftone.gridSpacing}
                min={5}
                max={26}
                step={1}
                suffix="px"
                onChange={(v) => patchEngine('halftone', { gridSpacing: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Dot Scale"
                value={state.halftone.dotSize}
                min={0.4}
                max={1.8}
                step={0.05}
                suffix="×"
                onChange={(v) => patchEngine('halftone', { dotSize: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Contrast"
                value={state.halftone.contrast}
                min={-40}
                max={90}
                step={1}
                onChange={(v) => patchEngine('halftone', { contrast: v })}
                onCommit={onCommitHistory}
              />
            </InspectorTier>

            <AdvancedTier open={advancedOpen} onToggle={() => setAdvancedOpen((o) => !o)}>
              <SelectControl
                label="Primitive Shape"
                value={state.halftone.shape}
                options={[
                  { value: 'circle', label: 'Circle' },
                  { value: 'square', label: 'Square' },
                  { value: 'diamond', label: 'Diamond' },
                  { value: 'cross', label: 'Crosshair' },
                  { value: 'ring', label: 'Hollow Ring' },
                ]}
                onChange={(v) =>
                  patchEngine('halftone', { shape: v as StudioState['halftone']['shape'] }, true)
                }
              />
              <SelectControl
                label="Grid Lattice"
                value={state.halftone.pattern}
                options={[
                  { value: 'grid', label: 'Orthogonal Grid' },
                  { value: 'hex', label: 'Hexagonal Offset' },
                  { value: 'angled', label: 'Angled Print Screen' },
                ]}
                onChange={(v) =>
                  patchEngine('halftone', { pattern: v as StudioState['halftone']['pattern'] }, true)
                }
              />
              <SliderControl
                label="Screen Angle"
                value={state.halftone.rotation}
                min={0}
                max={90}
                step={1}
                suffix="°"
                onChange={(v) => patchEngine('halftone', { rotation: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Sampling Density"
                value={state.halftone.density}
                min={0.5}
                max={1.8}
                step={0.05}
                onChange={(v) => patchEngine('halftone', { density: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Resolution Multiplier"
                value={state.halftone.resolution}
                min={0.6}
                max={1.6}
                step={0.05}
                suffix="×"
                onChange={(v) => patchEngine('halftone', { resolution: v })}
                onCommit={onCommitHistory}
              />
              <div className="grid grid-cols-2 gap-2">
                {state.halftone.colorMode === 'mono' && (
                  <ColorControl
                    label="Dot Ink"
                    value={state.halftone.fgColor}
                    onChange={(v) => patchEngine('halftone', { fgColor: v }, true)}
                  />
                )}
                <ColorControl
                  label="Canvas"
                  value={state.halftone.bgColor}
                  onChange={(v) => patchEngine('halftone', { bgColor: v }, true)}
                />
              </div>
              <ToggleControl
                label="Transparent Background"
                checked={state.halftone.transparentBg}
                onChange={(v) => patchEngine('halftone', { transparentBg: v }, true)}
              />
            </AdvancedTier>
          </div>
        )}

        {/* === 8. ADVANCED TECHNIQUES === */}
        {state.activeEngine === 'advanced' && (
          <div className="space-y-4">
            <InspectorTier title="Essentials">
              <SelectControl
                label="Algorithm"
                value={state.advanced.technique}
                options={[
                  { value: 'directional', label: 'Directional Contour Strokes' },
                  { value: 'edge', label: 'Sobel Edge Extraction' },
                  { value: 'depth', label: 'Depth-of-Field Glyph Scale' },
                  { value: 'silhouette', label: 'High-Contrast Silhouette' },
                  { value: 'morph', label: 'Photo-to-ASCII Morph' },
                  { value: 'displacement', label: 'Wave Displacement Field' },
                  { value: 'mirror', label: 'Symmetrical Mirror ASCII' },
                  { value: 'stencil', label: 'Posterized Stencil Bands' },
                ]}
                onChange={(v) => patchEngine('advanced', { technique: v as AdvancedTechnique }, true)}
              />
              <SliderControl
                label="Cell Size"
                value={state.advanced.cellSize}
                min={5}
                max={22}
                step={1}
                suffix="px"
                onChange={(v) => patchEngine('advanced', { cellSize: v })}
                onCommit={onCommitHistory}
              />

              {(state.advanced.technique === 'edge' ||
                state.advanced.technique === 'directional' ||
                state.advanced.technique === 'silhouette') && (
                <SliderControl
                  label="Edge Threshold"
                  value={state.advanced.edgeThreshold}
                  min={5}
                  max={85}
                  step={1}
                  onChange={(v) => patchEngine('advanced', { edgeThreshold: v })}
                  onCommit={onCommitHistory}
                />
              )}

              {state.advanced.technique === 'depth' && (
                <SliderControl
                  label="Focal Depth Plane"
                  value={state.advanced.depthFocus}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(v) => patchEngine('advanced', { depthFocus: v })}
                  onCommit={onCommitHistory}
                />
              )}

              {state.advanced.technique === 'morph' && (
                <SliderControl
                  label="ASCII Morph Mix"
                  value={state.advanced.morphAmount}
                  min={0}
                  max={1}
                  step={0.05}
                  onChange={(v) => patchEngine('advanced', { morphAmount: v })}
                  onCommit={onCommitHistory}
                />
              )}

              {state.advanced.technique === 'displacement' && (
                <>
                  <SliderControl
                    label="Wave Amplitude"
                    value={state.advanced.displaceAmp}
                    min={2}
                    max={40}
                    step={1}
                    suffix="px"
                    onChange={(v) => patchEngine('advanced', { displaceAmp: v })}
                    onCommit={onCommitHistory}
                  />
                  <SliderControl
                    label="Wave Frequency"
                    value={state.advanced.displaceFreq}
                    min={0.01}
                    max={0.12}
                    step={0.005}
                    onChange={(v) => patchEngine('advanced', { displaceFreq: v })}
                    onCommit={onCommitHistory}
                  />
                </>
              )}

              {state.advanced.technique === 'mirror' && (
                <SelectControl
                  label="Symmetry Axis"
                  value={state.advanced.mirrorMode}
                  options={[
                    { value: 'horizontal', label: 'Horizontal Mirror' },
                    { value: 'vertical', label: 'Vertical Mirror' },
                    { value: 'quad', label: 'Quad Kaleidoscope' },
                  ]}
                  onChange={(v) =>
                    patchEngine(
                      'advanced',
                      { mirrorMode: v as StudioState['advanced']['mirrorMode'] },
                      true
                    )
                  }
                />
              )}

              {state.advanced.technique === 'stencil' && (
                <SliderControl
                  label="Stencil Poster Levels"
                  value={state.advanced.stencilLevels}
                  min={2}
                  max={8}
                  step={1}
                  onChange={(v) => patchEngine('advanced', { stencilLevels: v })}
                  onCommit={onCommitHistory}
                />
              )}

              <ToggleControl
                label="Sample Source Color"
                checked={state.advanced.useSourceColor}
                onChange={(v) => patchEngine('advanced', { useSourceColor: v }, true)}
              />
            </InspectorTier>

            <AdvancedTier open={advancedOpen} onToggle={() => setAdvancedOpen((o) => !o)}>
              <div className="grid grid-cols-2 gap-2">
                {!state.advanced.useSourceColor && (
                  <ColorControl
                    label="Glyph Ink"
                    value={state.advanced.fgColor}
                    onChange={(v) => patchEngine('advanced', { fgColor: v }, true)}
                  />
                )}
                <ColorControl
                  label="Canvas"
                  value={state.advanced.bgColor}
                  onChange={(v) => patchEngine('advanced', { bgColor: v }, true)}
                />
              </div>
              <ToggleControl
                label="Transparent Background"
                checked={state.advanced.transparentBg}
                onChange={(v) => patchEngine('advanced', { transparentBg: v }, true)}
              />
            </AdvancedTier>
          </div>
        )}

        {/* === 9. ASCII VIDEO === */}
        {state.activeEngine === 'video' && (
          <div className="space-y-4">
            <InspectorTier title="Essentials">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onImportVideo}
                  className="h-8 rounded-lg bg-[#6EA8FE]/15 hover:bg-[#6EA8FE]/25 border border-[#6EA8FE]/40 text-[12px] font-medium text-[#9AC6FF] flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>Import Video</span>
                </button>
                <button
                  type="button"
                  onClick={onLoadDemoMotion}
                  className="h-8 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] border border-white/[0.1] text-[12px] font-medium text-slate-200 flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Demo Loop</span>
                </button>
              </div>
              <SelectControl
                label="Target ASCII Engine"
                value={state.video.targetEngine}
                options={[
                  { value: 'classic', label: 'Classic ASCII' },
                  { value: 'layered', label: 'Layered ASCII' },
                  { value: 'chromatic', label: 'Chromatic ASCII' },
                  { value: 'luminous', label: 'Luminous ASCII' },
                  { value: 'crt', label: 'CRT ASCII' },
                  { value: 'halftone', label: 'Dot & Halftone' },
                  { value: 'advanced', label: 'Advanced Techniques' },
                ]}
                onChange={(v) =>
                  patchEngine('video', { targetEngine: v as BaseRenderEngineId | 'crt' }, true)
                }
              />
              <SliderControl
                label="Playback Target FPS"
                value={state.video.fps}
                min={8}
                max={30}
                step={1}
                suffix=" fps"
                onChange={(v) => patchEngine('video', { fps: v })}
                onCommit={onCommitHistory}
              />
              <SliderControl
                label="Temporal Coherence"
                tooltip="Stabilizes glyph flickering between consecutive video frames"
                value={state.video.temporalCoherence}
                min={0}
                max={0.95}
                step={0.05}
                onChange={(v) => patchEngine('video', { temporalCoherence: v })}
                onCommit={onCommitHistory}
              />
            </InspectorTier>

            <AdvancedTier open={advancedOpen} onToggle={() => setAdvancedOpen((o) => !o)}>
              <SliderControl
                label="Processing Resolution"
                value={state.video.resolutionScale}
                min={0.4}
                max={1.0}
                step={0.05}
                suffix="×"
                onChange={(v) => patchEngine('video', { resolutionScale: v })}
                onCommit={onCommitHistory}
              />
              <ToggleControl
                label="Motion-Aware Refresh"
                checked={state.video.motionAware}
                onChange={(v) => patchEngine('video', { motionAware: v }, true)}
              />
              {state.video.motionAware && (
                <SliderControl
                  label="Motion Threshold"
                  value={state.video.motionThreshold}
                  min={4}
                  max={60}
                  step={1}
                  onChange={(v) => patchEngine('video', { motionThreshold: v })}
                  onCommit={onCommitHistory}
                />
              )}
              <ToggleControl
                label="Preserve Audio Track"
                checked={state.video.preserveAudio}
                onChange={(v) => patchEngine('video', { preserveAudio: v }, true)}
              />
            </AdvancedTier>
          </div>
        )}

        {/* STILL IMAGE MOTION FX (Shimmer / Wave / Typewriter) */}
        {['classic', 'layered', 'chromatic', 'luminous', 'crt', 'compose'].includes(
          state.activeEngine
        ) && (() => {
          const sm = state.stillMotion ?? {
            mode: 'none' as StillMotionMode,
            speed: 1,
            intensity: 0.65,
            previewPlaying: true,
          };
          const updateStillMotion = (
            patch: Partial<typeof sm>,
            commit = false
          ) => {
            onUpdateState(
              (prev) => ({
                ...prev,
                stillMotion: {
                  mode: prev.stillMotion?.mode ?? 'none',
                  speed: prev.stillMotion?.speed ?? 1,
                  intensity: prev.stillMotion?.intensity ?? 0.65,
                  previewPlaying: prev.stillMotion?.previewPlaying ?? true,
                  ...patch,
                },
              }),
              commit
            );
          };

          return (
            <div className="pt-3 border-t border-white/[0.07] space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[12px] font-semibold text-slate-200 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-[#7DB8FF]" />
                  <span>Still Motion FX</span>
                </span>
                {sm.mode !== 'none' && (
                  <button
                    type="button"
                    onClick={() => updateStillMotion({ previewPlaying: !sm.previewPlaying }, false)}
                    className={`h-6 px-2 rounded-md text-[10.5px] font-medium border transition-colors cursor-pointer ${
                      sm.previewPlaying
                        ? 'bg-emerald-500/18 border-emerald-400/40 text-emerald-200'
                        : 'bg-white/[0.04] border-white/[0.1] text-slate-300 hover:text-white'
                    }`}
                  >
                    {sm.previewPlaying ? 'Live' : 'Paused'}
                  </button>
                )}
              </div>

              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: 'none', label: 'Off' },
                    { id: 'glyph_shimmer', label: 'Shimmer' },
                    { id: 'wave', label: 'Wave' },
                    { id: 'typewriter', label: 'Type' },
                  ] as { id: StillMotionMode; label: string }[]
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() =>
                      updateStillMotion(
                        { mode: opt.id, previewPlaying: opt.id !== 'none' ? true : sm.previewPlaying },
                        true
                      )
                    }
                    className={`h-7 rounded-lg text-[11px] font-medium border transition-colors cursor-pointer ${
                      sm.mode === opt.id
                        ? 'bg-[#6EA8FE]/22 border-[#6EA8FE]/55 text-white'
                        : 'bg-white/[0.03] border-white/[0.08] text-slate-400 hover:text-white hover:bg-white/[0.07]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {sm.mode !== 'none' && (
                <div className="space-y-2.5 pt-0.5">
                  <SliderControl
                    label="Motion Speed"
                    value={sm.speed}
                    min={0.25}
                    max={3.0}
                    step={0.05}
                    suffix="×"
                    onChange={(v) => updateStillMotion({ speed: v })}
                    onCommit={onCommitHistory}
                  />
                  {sm.mode !== 'typewriter' && (
                    <SliderControl
                      label="Motion Intensity"
                      value={sm.intensity}
                      min={0.1}
                      max={1.0}
                      step={0.05}
                      onChange={(v) => updateStillMotion({ intensity: v })}
                      onCommit={onCommitHistory}
                    />
                  )}
                  <p className="text-[10.5px] text-slate-400 leading-snug">
                    Animates still images live. Export as WebM, MP4, or GIF to save the animation.
                  </p>
                </div>
              )}
            </div>
          );
        })()}

        {/* OPTIONAL CRT POST-PROCESS CHAIN */}
        {showCrtChainToggle && (
          <div className="pt-3 border-t border-white/[0.07]">
            <ToggleControl
              label="Combine CRT Optical Pass"
              tooltip="Routes the active engine output through the CRT phosphor and scanline stage"
              checked={state.crtChainEnabled}
              onChange={(v) =>
                onUpdateState((prev) => ({ ...prev, crtChainEnabled: v }), true)
              }
            />
          </div>
        )}
      </div>
    </aside>
  );
};

/* --- Clean Editorial Inspector Primitives --- */

const InspectorTier: React.FC<{ title: string; children: React.ReactNode }> = ({
  title,
  children,
}) => (
  <section className="space-y-3">
    <h3 className="text-[12px] font-semibold text-slate-200">{title}</h3>
    <div className="space-y-3">{children}</div>
  </section>
);

const AdvancedTier: React.FC<{
  open: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}> = ({ open, onToggle, children }) => (
  <section className="pt-3 border-t border-white/[0.07]">
    <button
      type="button"
      data-testid="inspector-advanced-toggle"
      onClick={onToggle}
      aria-expanded={open}
      className="w-full py-1 flex items-center justify-between text-[12px] font-semibold text-slate-300 hover:text-white transition-colors cursor-pointer"
    >
      <span>Advanced</span>
      {open ? <ChevronDown className="w-3.5 h-3.5 text-slate-400" /> : <ChevronRight className="w-3.5 h-3.5 text-slate-400" />}
    </button>
    {open && <div className="pt-3 space-y-3">{children}</div>}
  </section>
);

interface SliderControlProps {
  label: string;
  tooltip?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  suffix?: string;
  testId?: string;
  onChange: (val: number) => void;
  onCommit: () => void;
}

const SliderControl: React.FC<SliderControlProps> = ({
  label,
  tooltip,
  value,
  min,
  max,
  step,
  suffix = '',
  testId,
  onChange,
  onCommit,
}) => {
  const formatted =
    step < 0.01
      ? value.toFixed(3)
      : step < 1
        ? value.toFixed(2).replace(/\.?0+$/, '')
        : String(Math.round(value));

  return (
    <div className="space-y-1.5" title={tooltip}>
      <div className="flex items-center justify-between gap-2 text-[12px]">
        <span className="text-slate-300 truncate">{label}</span>
        <span className="font-mono-code text-[11.5px] text-slate-200 shrink-0">
          {formatted}
          {suffix}
        </span>
      </div>
      <input
        type="range"
        aria-label={label}
        data-testid={testId}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerUp={onCommit}
        onKeyUp={onCommit}
        className="studio-slider"
      />
    </div>
  );
};

interface SelectControlProps {
  label: string;
  tooltip?: string;
  value: string;
  options: { value: string; label: string }[];
  compact?: boolean;
  testId?: string;
  onChange: (val: string) => void;
}

const SelectControl: React.FC<SelectControlProps> = ({
  label,
  tooltip,
  value,
  options,
  compact = false,
  testId,
  onChange,
}) => (
  <div className="space-y-1" title={tooltip}>
    <label className="block text-[11.5px] text-slate-300">{label}</label>
    <select
      aria-label={label}
      data-testid={testId}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className={`w-full rounded-lg bg-white/[0.05] border border-white/[0.1] text-slate-100 focus:border-[#6EA8FE]/65 focus:outline-none cursor-pointer ${
        compact ? 'h-7 px-2 text-[11.5px]' : 'h-8 px-2.5 text-[12.5px]'
      }`}
    >
      {options.map((o) => (
        <option key={o.value} value={o.value} className="bg-[#12151C]">
          {o.label}
        </option>
      ))}
    </select>
  </div>
);

interface ToggleControlProps {
  label: string;
  tooltip?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

const ToggleControl: React.FC<ToggleControlProps> = ({ label, tooltip, checked, onChange }) => (
  <label className="flex items-center justify-between gap-3 cursor-pointer" title={tooltip}>
    <span className="text-[12px] text-slate-300">{label}</span>
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-8 h-[18px] rounded-full transition-colors relative shrink-0 cursor-pointer ${
        checked ? 'bg-[#6EA8FE]' : 'bg-white/[0.14]'
      }`}
    >
      <span
        className={`block w-3.5 h-3.5 rounded-full bg-white shadow transition-transform absolute top-[2px] ${
          checked ? 'translate-x-[16px]' : 'translate-x-[2px]'
        }`}
      />
    </button>
  </label>
);

interface ColorControlProps {
  label: string;
  value: string;
  onChange: (hex: string) => void;
}

const ColorControl: React.FC<ColorControlProps> = ({ label, value, onChange }) => (
  <div className="px-2.5 py-2 rounded-lg bg-white/[0.035] border border-white/[0.08] space-y-1.5">
    <div className="text-[11px] font-medium text-slate-300 leading-none">{label}</div>
    <div className="flex items-center justify-between gap-2">
      <span className="text-[11px] font-mono-code text-slate-400 uppercase">{value}</span>
      <input
        type="color"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="studio-color shrink-0"
      />
    </div>
  </div>
);
