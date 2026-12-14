/**
 * ContainerDiagram.tsx
 *
 * 6-face SVG container diagram with clickable faces and color-coded damage overlays.
 * Used by EirView (web) and DamageEntryScreen (mobile bridge: not imported by mobile).
 *
 * Owned by Stream A.
 */
import React from 'react';

export type DamageFace = 'ROOF' | 'FLOOR' | 'LEFT_SIDE' | 'RIGHT_SIDE' | 'FRONT_DOOR' | 'REAR';

export interface FaceDamageSummary {
  face: DamageFace;
  count: number;
  maxSeverity: number; // 1–5; 0 = no damage
}

export interface ContainerDiagramProps {
  /** Summary per face — omitted faces are treated as undamaged */
  damages?: FaceDamageSummary[];
  /** If provided, the face is highlighted when selected */
  selectedFace?: DamageFace | null;
  /** Called when user clicks a face */
  onFaceClick?: (face: DamageFace) => void;
  /** Width in pixels (default 480) */
  width?: number;
}

// ─── Color helpers ───────────────────────────────────────────────────────────

function severityColor(severity: number): string {
  if (severity === 0) return 'transparent';
  if (severity <= 1) return 'rgba(234, 179, 8, 0.25)';  // yellow-500/25
  if (severity <= 2) return 'rgba(234, 179, 8, 0.45)';  // yellow-500/45
  if (severity <= 3) return 'rgba(249, 115, 22, 0.45)'; // orange-500/45
  if (severity <= 4) return 'rgba(239, 68, 68, 0.45)';  // red-500/45
  return 'rgba(185, 28, 28, 0.6)';                        // red-700/60
}

function severityStroke(severity: number): string {
  if (severity === 0) return 'transparent';
  if (severity <= 2) return '#ca8a04';  // yellow-600
  if (severity <= 3) return '#ea580c';  // orange-600
  return '#dc2626';                      // red-600
}

const FACE_LABELS: Record<DamageFace, string> = {
  ROOF: 'Mái',
  FLOOR: 'Sàn',
  LEFT_SIDE: 'Bên Trái',
  RIGHT_SIDE: 'Bên Phải',
  FRONT_DOOR: 'Mặt Trước',
  REAR: 'Mặt Sau',
};

// ─── SVG layout ──────────────────────────────────────────────────────────────
// We draw a "unfolded box" layout:
//
//           [ROOF]
//  [LEFT] [FRONT] [RIGHT] [REAR]
//           [FLOOR]
//
// Each face is a rounded rect; faces are arranged in a cross pattern.

type FaceRect = { x: number; y: number; w: number; h: number; label: string; face: DamageFace };

function buildLayout(scale: number): FaceRect[] {
  const fw = 90 * scale;  // front/rear face width
  const lw = 60 * scale;  // side face width
  const h = 56 * scale;   // face height
  const gap = 3 * scale;

  // Row 1: ROOF (centered over FRONT_DOOR)
  const frontX = lw + gap;
  const row2Y = h + gap;
  const row3Y = row2Y + h + gap;

  return [
    { face: 'ROOF',       x: frontX,         y: 0,      w: fw, h, label: FACE_LABELS.ROOF },
    { face: 'LEFT_SIDE',  x: 0,              y: row2Y,  w: lw, h, label: FACE_LABELS.LEFT_SIDE },
    { face: 'FRONT_DOOR', x: frontX,         y: row2Y,  w: fw, h, label: FACE_LABELS.FRONT_DOOR },
    { face: 'RIGHT_SIDE', x: frontX + fw + gap, y: row2Y, w: lw, h, label: FACE_LABELS.RIGHT_SIDE },
    { face: 'REAR',       x: frontX + fw + gap + lw + gap, y: row2Y, w: fw, h, label: FACE_LABELS.REAR },
    { face: 'FLOOR',      x: frontX,         y: row3Y,  w: fw, h, label: FACE_LABELS.FLOOR },
  ];
}

// ─── Component ───────────────────────────────────────────────────────────────

export function ContainerDiagram({
  damages = [],
  selectedFace,
  onFaceClick,
  width = 480,
}: ContainerDiagramProps) {
  const BASE_W = (60 + 3 + 90 + 3 + 60 + 3 + 90) * 1; // 309 base units
  const BASE_H = (56 + 3 + 56 + 3 + 56);              // 174 base units
  const scale = width / BASE_W;
  const svgH = BASE_H * scale;

  const rects = buildLayout(scale);
  const damageByFace = new Map<DamageFace, FaceDamageSummary>();
  for (const d of damages) {
    damageByFace.set(d.face, d);
  }

  const interactive = typeof onFaceClick === 'function';

  return (
    <svg
      viewBox={`0 0 ${BASE_W * scale} ${svgH}`}
      width={width}
      height={svgH}
      xmlns="http://www.w3.org/2000/svg"
      style={{ userSelect: 'none', display: 'block' }}
      aria-label="Sơ đồ 6 mặt container"
      role="img"
    >
      {rects.map(({ face, x, y, w, h, label }) => {
        const summary = damageByFace.get(face);
        const sev = summary?.maxSeverity ?? 0;
        const count = summary?.count ?? 0;
        const isSelected = selectedFace === face;
        const fill = sev > 0 ? severityColor(sev) : '#f8fafc'; // slate-50
        const stroke = isSelected
          ? '#2563eb' // blue-600
          : sev > 0
          ? severityStroke(sev)
          : '#cbd5e1'; // slate-300
        const strokeW = isSelected ? 2.5 * scale : 1.5 * scale;
        const r = 4 * scale;

        return (
          <g
            key={face}
            onClick={() => interactive && onFaceClick?.(face)}
            style={{ cursor: interactive ? 'pointer' : 'default' }}
            role={interactive ? 'button' : undefined}
            aria-label={`${label}${count > 0 ? ` (${count} hư hỏng)` : ''}`}
            aria-selected={isSelected}
          >
            <rect
              x={x}
              y={y}
              width={w}
              height={h}
              rx={r}
              ry={r}
              fill={fill}
              stroke={stroke}
              strokeWidth={strokeW}
            />
            {/* Label */}
            <text
              x={x + w / 2}
              y={y + h / 2 - (count > 0 ? 6 * scale : 0)}
              textAnchor="middle"
              dominantBaseline="middle"
              fontSize={9 * scale}
              fontWeight={600}
              fill={sev >= 3 ? '#7f1d1d' : '#334155'} // red-900 or slate-700
              style={{ pointerEvents: 'none' }}
            >
              {label}
            </text>
            {/* Damage count badge */}
            {count > 0 && (
              <text
                x={x + w / 2}
                y={y + h / 2 + 8 * scale}
                textAnchor="middle"
                dominantBaseline="middle"
                fontSize={8 * scale}
                fill={sev >= 3 ? '#b91c1c' : '#ea580c'} // red-700 or orange-600
                style={{ pointerEvents: 'none' }}
              >
                {count} hư hỏng
              </text>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/**
 * Build FaceDamageSummary[] from a flat list of damage records.
 * Compatible with both ContainerDamageSummary from web types and inline damage objects.
 */
export function buildFaceSummaries(
  damages: Array<{ face: DamageFace; severity?: number | null }>,
): FaceDamageSummary[] {
  const map = new Map<DamageFace, { count: number; maxSeverity: number }>();
  for (const d of damages) {
    const existing = map.get(d.face) ?? { count: 0, maxSeverity: 0 };
    existing.count++;
    existing.maxSeverity = Math.max(existing.maxSeverity, d.severity ?? 1);
    map.set(d.face, existing);
  }
  return Array.from(map.entries()).map(([face, { count, maxSeverity }]) => ({
    face,
    count,
    maxSeverity,
  }));
}
