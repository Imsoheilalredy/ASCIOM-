import React from 'react';
import {
  Blend,
  CircleDot,
  Clapperboard,
  Compass,
  Layers,
  Monitor,
  Palette,
  Sparkles,
  Type,
} from 'lucide-react';
import { ENGINE_CATALOG, ENGINE_CATEGORIES } from '../engine/defaults';
import type { EngineId } from '../engine/types';

export interface LeftEnginePanelProps {
  activeEngine: EngineId;
  onSelectEngine: (engine: EngineId) => void;
  className?: string;
}

const ENGINE_ICONS: Record<EngineId, React.ReactNode> = {
  classic: <Type className="w-4 h-4" />,
  layered: <Layers className="w-4 h-4" />,
  chromatic: <Palette className="w-4 h-4" />,
  luminous: <Sparkles className="w-4 h-4" />,
  compose: <Blend className="w-4 h-4" />,
  video: <Clapperboard className="w-4 h-4" />,
  crt: <Monitor className="w-4 h-4" />,
  halftone: <CircleDot className="w-4 h-4" />,
  advanced: <Compass className="w-4 h-4" />,
};

export const LeftEnginePanel: React.FC<LeftEnginePanelProps> = ({
  activeEngine,
  onSelectEngine,
  className = '',
}) => {
  const activeMeta = ENGINE_CATALOG.find((e) => e.id === activeEngine) ?? ENGINE_CATALOG[0];

  return (
    <aside
      aria-label="Rendering Engines"
      className={`glass-panel rounded-2xl flex flex-col min-h-0 overflow-hidden select-none ${className}`}
    >
      <div className="px-4 py-3 border-b border-white/[0.07] shrink-0 flex items-center justify-between">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.11em] text-slate-400">
          Rendering Engines
        </h2>
        <span className="text-[11px] font-mono-code text-slate-500">9</span>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3 space-y-4">
        {ENGINE_CATEGORIES.map((category) => {
          const items = ENGINE_CATALOG.filter((e) => e.category === category);
          return (
            <div key={category}>
              <div className="px-2 pb-1.5 text-[10.5px] font-semibold uppercase tracking-[0.09em] text-slate-500">
                {category}
              </div>
              <div className="space-y-1">
                {items.map((eng) => {
                  const isActive = eng.id === activeEngine;
                  return (
                    <button
                      key={eng.id}
                      type="button"
                      data-testid={`engine-btn-${eng.id}`}
                      aria-current={isActive ? 'true' : undefined}
                      onClick={() => onSelectEngine(eng.id)}
                      className={`w-full px-2.5 py-2 rounded-xl flex items-center gap-2.5 text-left transition-all cursor-pointer border ${
                        isActive
                          ? 'bg-[#5EA2FF]/[0.14] text-white border-[#5EA2FF]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]'
                          : 'bg-transparent text-slate-300 border-transparent hover:bg-white/[0.055] hover:text-white'
                      }`}
                    >
                      <span
                        className={`shrink-0 transition-colors ${
                          isActive ? 'text-[#7DB8FF]' : 'text-slate-400'
                        }`}
                      >
                        {ENGINE_ICONS[eng.id]}
                      </span>
                      <span className="text-[13px] font-medium truncate flex-1">{eng.name}</span>
                      {isActive && (
                        <span className="w-1.5 h-1.5 rounded-full bg-[#5EA2FF] shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {/* Concise active engine summary footer */}
      <div className="px-4 py-3 border-t border-white/[0.07] bg-white/[0.02] shrink-0">
        <div className="text-[11.5px] font-semibold text-slate-200 mb-0.5">{activeMeta.name}</div>
        <p className="text-[11.5px] leading-[1.45] text-slate-400">{activeMeta.description}</p>
      </div>
    </aside>
  );
};
