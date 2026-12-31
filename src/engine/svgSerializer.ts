import type { StudioState, VectorGroup } from './types';

function escapeXml(str: string): string {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface SerializeVectorSVGOptions {
  width: number;
  height: number;
  exportScale?: number;
  transparent: boolean;
  includeFilters: boolean;
  preserveGroups: boolean;
  state: StudioState;
  vectorGroups: VectorGroup[];
}

export function serializeVectorSVG(opts: SerializeVectorSVGOptions): string {
  const {
    width,
    height,
    exportScale = 1,
    transparent,
    includeFilters,
    preserveGroups,
    state,
    vectorGroups,
  } = opts;

  const outW = Math.round(width * exportScale);
  const outH = Math.round(height * exportScale);
  const eng = state.activeEngine;
  const isCRT =
    eng === 'crt' ||
    (state.crtChainEnabled &&
      ['classic', 'layered', 'chromatic', 'luminous', 'video'].includes(eng));
  const isLum = eng === 'luminous';

  const bg =
    eng === 'classic'
      ? state.classic.bgColor
      : eng === 'layered'
        ? state.layered.bgColor
        : eng === 'chromatic'
          ? state.chromatic.bgColor
          : eng === 'halftone'
            ? state.halftone.bgColor
            : eng === 'advanced'
              ? state.advanced.bgColor
              : '#07090d';

  const defs: string[] = [];

  if (includeFilters && (isLum || isCRT)) {
    const stdDev = isLum
      ? (state.luminous.glowRadius * 0.42).toFixed(1)
      : (1.8 + state.crt.glow * 3.2).toFixed(1);
    const stdDevTight = (parseFloat(stdDev) * 0.35).toFixed(1);
    defs.push(
      `  <filter id="asciom-luminous-glow" x="-15%" y="-15%" width="130%" height="130%">\n` +
        `    <feGaussianBlur in="SourceGraphic" stdDeviation="${stdDev}" result="blurWide" />\n` +
        `    <feGaussianBlur in="SourceGraphic" stdDeviation="${stdDevTight}" result="blurTight" />\n` +
        `    <feMerge>\n` +
        `      <feMergeNode in="blurWide" />\n` +
        `      <feMergeNode in="blurTight" />\n` +
        `      <feMergeNode in="SourceGraphic" />\n` +
        `    </feMerge>\n` +
        `  </filter>`
    );
  }

  if (includeFilters && isCRT) {
    defs.push(
      `  <pattern id="crt-scanlines" width="4" height="${Math.max(2, state.crt.scanlinePitch)}" patternUnits="userSpaceOnUse">\n` +
        `    <rect width="4" height="1" fill="#000000" fill-opacity="${(state.crt.scanlines * 0.48).toFixed(2)}" />\n` +
        `  </pattern>`
    );
    defs.push(
      `  <radialGradient id="crt-vignette" cx="50%" cy="50%" r="65%">\n` +
        `    <stop offset="55%" stop-color="#000000" stop-opacity="0" />\n` +
        `    <stop offset="100%" stop-color="#000000" stop-opacity="${(state.crt.vignette * 0.72).toFixed(2)}" />\n` +
        `  </radialGradient>`
    );
  }

  const lines: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<!-- ASCIOM Studio — Editable Vector Output -->`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${outW}" height="${outH}">`,
  ];

  if (defs.length > 0) {
    lines.push(`<defs>\n${defs.join('\n')}\n</defs>`);
  }

  if (!transparent) {
    lines.push(`<rect id="background" width="${width}" height="${height}" fill="${escapeXml(bg)}" />`);
  }

  const crtTintMap: Record<string, string> = {
    green: '#3cff82',
    blue: '#41c3ff',
    red: '#ff4b4b',
    amber: '#ffb230',
    white: '#f2f8ff',
    custom: state.crt.customColor,
  };
  const crtOverride = eng === 'crt' ? crtTintMap[state.crt.phosphor] || '#ffb230' : null;

  const rootAttrs = [`id="asciom-composition"`];
  if (includeFilters && isCRT && !isLum) {
    rootAttrs.push(`filter="url(#asciom-luminous-glow)"`);
  }
  lines.push(`<g ${rootAttrs.join(' ')}>`);

  for (const grp of vectorGroups) {
    if (grp.elements.length === 0) continue;

    if (preserveGroups) {
      const ga = [`id="${escapeXml(grp.id)}"`];
      if (grp.opacity !== undefined && grp.opacity < 0.995) {
        ga.push(`opacity="${grp.opacity.toFixed(2)}"`);
      }
      if (grp.blend && grp.blend !== 'normal') {
        ga.push(`style="mix-blend-mode:${escapeXml(grp.blend)}"`);
      }
      if (includeFilters && grp.filter) {
        ga.push(`filter="${escapeXml(grp.filter)}"`);
      }
      if (grp.letterSpacing) {
        ga.push(`letter-spacing="${grp.letterSpacing}"`);
      }
      lines.push(`  <g ${ga.join(' ')}>`);
    }

    for (const el of grp.elements) {
      const color = crtOverride || el.color;
      const opAttr =
        el.opacity !== undefined && el.opacity < 0.995
          ? ` fill-opacity="${el.opacity.toFixed(2)}"`
          : '';

      if (el.type === 'text') {
        const wAttr = el.weight ? ` font-weight="${escapeXml(el.weight)}"` : '';
        const anchorAttr = el.anchor ? ` text-anchor="${el.anchor}"` : '';
        lines.push(
          `    <text x="${el.x.toFixed(1)}" y="${el.y.toFixed(1)}" fill="${escapeXml(color)}"${opAttr} font-family="${escapeXml(el.font)}" font-size="${el.size}"${wAttr}${anchorAttr}>${escapeXml(el.ch)}</text>`
        );
      } else if (el.type === 'circle') {
        lines.push(
          `    <circle cx="${el.cx.toFixed(1)}" cy="${el.cy.toFixed(1)}" r="${el.r.toFixed(2)}" fill="${escapeXml(color)}"${opAttr} />`
        );
      } else if (el.type === 'ring') {
        const strokeOp =
          el.opacity !== undefined && el.opacity < 0.995
            ? ` stroke-opacity="${el.opacity.toFixed(2)}"`
            : '';
        lines.push(
          `    <circle cx="${el.cx.toFixed(1)}" cy="${el.cy.toFixed(1)}" r="${el.r.toFixed(2)}" fill="none" stroke="${escapeXml(color)}" stroke-width="${el.sw.toFixed(2)}"${strokeOp} />`
        );
      } else if (el.type === 'rect') {
        const tf =
          el.rotate && el.rx !== undefined && el.ry !== undefined
            ? ` transform="rotate(${el.rotate} ${el.rx.toFixed(1)} ${el.ry.toFixed(1)})"`
            : '';
        lines.push(
          `    <rect x="${el.x.toFixed(1)}" y="${el.y.toFixed(1)}" width="${el.w.toFixed(1)}" height="${el.h.toFixed(1)}" fill="${escapeXml(color)}"${opAttr}${tf} />`
        );
      } else if (el.type === 'polygon') {
        lines.push(
          `    <polygon points="${escapeXml(el.pts)}" fill="${escapeXml(color)}"${opAttr} />`
        );
      } else if (el.type === 'path') {
        lines.push(
          `    <path d="${escapeXml(el.d)}" fill="${escapeXml(color)}"${opAttr} />`
        );
      }
    }

    if (preserveGroups) {
      lines.push(`  </g>`);
    }
  }

  lines.push(`</g>`);

  if (includeFilters && isCRT) {
    lines.push(
      `<rect id="crt-scanline-overlay" width="${width}" height="${height}" fill="url(#crt-scanlines)" pointer-events="none" />`
    );
    lines.push(
      `<rect id="crt-vignette-overlay" width="${width}" height="${height}" fill="url(#crt-vignette)" pointer-events="none" />`
    );
  }

  lines.push(`</svg>`);
  return lines.join('\n');
}
