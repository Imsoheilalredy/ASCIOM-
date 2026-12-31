import React, { useEffect, useState } from 'react';
import { Save, X } from 'lucide-react';
import { ENGINE_CATALOG } from '../engine/defaults';
import type { EngineId } from '../engine/types';

export interface PresetModalProps {
  open: boolean;
  activeEngine: EngineId;
  onClose: () => void;
  onSave: (name: string) => void;
}

export const PresetModal: React.FC<PresetModalProps> = ({
  open,
  activeEngine,
  onClose,
  onSave,
}) => {
  const [name, setName] = useState('');
  const engName = ENGINE_CATALOG.find((e) => e.id === activeEngine)?.name ?? 'Studio';

  useEffect(() => {
    if (open) {
      setName(`${engName} Preset`);
    }
  }, [open, engName]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    onSave(trimmed);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="save-preset-title"
        className="glass-floating w-full max-w-sm rounded-2xl overflow-hidden"
      >
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <h3 id="save-preset-title" className="text-[14px] font-semibold text-white">
            Save Custom Preset
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-7 h-7 rounded-lg flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="preset-name-input" className="block text-[12px] font-medium text-slate-300">
              Preset Name
            </label>
            <input
              id="preset-name-input"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Studio Editorial Contrast"
              className="w-full h-9 px-3 rounded-lg bg-white/[0.05] border border-white/[0.12] focus:border-[#5EA2FF]/70 focus:outline-none text-[13px] text-white placeholder:text-slate-500"
            />
            <p className="text-[11.5px] text-slate-400">
              Saves current <span className="text-slate-200">{engName}</span> parameters to your local studio library.
            </p>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="h-8 px-3.5 rounded-lg text-[12.5px] font-medium text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="h-8 px-4 rounded-lg bg-[#5EA2FF] hover:bg-[#74B1FF] disabled:opacity-40 text-[#060A12] text-[12.5px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              Save Preset
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
