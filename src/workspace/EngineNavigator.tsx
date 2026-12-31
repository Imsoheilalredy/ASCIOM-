import React from 'react';
import {
  ArrowUpRight,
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
import type { EngineId } from '../engine/types';
import { ENGINE_FAMILIES, getEngineMetaById } from '../studio/engineFamilies';

export interface EngineNavigatorProps {
  activeEngine: EngineId;
  onSelectEngine: (engine: EngineId) => void;
  onOpenExplore: () => void;
  className?: string;
}

const ENGINE_ICONS: Record<EngineId, React.ReactNode> = {
  classic: <Type className="w-4 h-4" />,
  layered: <Layers className="w-4 h-4" />,
  chromatic: <Palette className="w-4 h-4" />,
  luminous: <Sparkles className="w-4 h-4" />,
  crt: <Monitor className="w-4 h-4" />,
  compose: <Blend className="w-4 h-4" />,
  halftone: <CircleDot className="w-4 h-4" />,
  advanced: <Compass className="w-4 h-4" />,
  video: <Clapperboard className="w-4 h-4" />,
};

export const EngineNavigator: React.FC<EngineNavigatorProps> = ({
  activeEngine,
  onSelectEngine,
  onOpenExplore,
  className = '',
}) => {
  const { family: activeFamily, engine: activeMeta } = getEngineMetaById(activeEngine);

  return (
    <aside
      aria-label="Engine Navigator"
      className={`glass-panel rounded-2xl flex flex-col min-h-0 overflow-hidden select-none ${className}`}
    >
      <div className="px-4 py-3 border-b border-white/[0.07] shrink-0 flex items-center justify-between">
        <h2 className="text-[12.5px] font-semibold tracking-tight text-slate-200">
          Engines
        </h2>
        <button
          type="button"
          onClick={onOpenExplore}
          className="text-[11.5px] font-medium text-[#7DB8FF] hover:text-[#A4CEFF] flex items-center gap-0.5 transition-colors cursor-pointer"
        >
          <span>Explore</span>
          <ArrowUpRight className="w-3 h-3" />
        </button>
      </div>

      <div className="flex-1 min-h-0 overflow-y-auto px-2.5 py-3 space-y-4">
        {ENGINE_FAMILIES.map((family) => (
          <div key={family.id} data-testid={`engine-family-${family.id}`}>
            <div className="px-2 pb-1.5 flex items-baseline justify-between">
              <span className="text-[11px] font-semibold tracking-wide text-slate-400">
                {family.label}
              </span>
            </div>
            <div className="space-y-0.5">
              {family.engines.map((eng) => {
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
                        ? 'bg-[#6EA8FE]/[0.14] text-white border-[#6EA8FE]/35 shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]'
                        : 'bg-transparent text-slate-300 border-transparent hover:bg-white/[0.05] hover:text-white'
                    }`}
                  >
                    <span
                      className={`shrink-0 transition-colors ${
                        isActive ? 'text-[#87BAFF]' : 'text-slate-400'
                      }`}
                    >
                      {ENGINE_ICONS[eng.id]}
                    </span>
                    <span className="text-[13px] font-medium truncate flex-1">{eng.name}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Concise active engine editorial note */}
      <div className="px-4 py-3 border-t border-white/[0.07] bg-white/[0.015] shrink-0 space-y-1">
        <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
          <span>{activeFamily.label}</span>
          <span aria-hidden="true">·</span>
          <span className="text-slate-200 font-medium truncate">{activeMeta.name}</span>
        </div>
        <p className="text-[11.5px] leading-[1.45] text-slate-400">{activeMeta.description}</p>
      </div>
    </aside>
  );
};
