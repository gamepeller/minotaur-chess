import { useEffect, useRef, useState } from 'react';
import {
  FACT_DOMAINS,
  formatEndgameDrawReason,
  getFactMeta,
  getSquareCombatTally,
  type ChessFact,
  type FactDomain,
  type FactRole,
} from '@minotaur-chess/ariadne';
import {
  formatPawnsFromCp,
  formatSignedCp,
  HudKeyRow,
  HudToggleChip,
  RadialRoundedRingMarks,
  type BoardOrientation,
} from '@minotaur-chess/hud';
import type {
  MovePreview,
  PieceTelemetry,
  PositionTelemetry,
  SquareTelemetry,
} from '@minotaur-chess/telemetry';
import {
  deriveSquareControl,
  INNER_GLOW_SHADOWS,
  isSameSoloFilter,
  MINOTAUR_RADIAL_MARK_SPECS,
  type HudLayerSettings,
  type HudSoloFilter,
  type MinotaurBoardModel,
} from './hudAdapter';
import { PIECE_GLYPHS, PIECE_NAMES } from './presetPositions';

export interface MinotaurInspectorPanelProps {
  boardModel: MinotaurBoardModel | null;
  boardOrientation?: BoardOrientation;
  hoveredSquare: string | null;
  dragFrom: string | null;
  dragPreview: MovePreview | null;
  settings: HudLayerSettings;
  onSettingsChange: (next: HudLayerSettings) => void;
  soloOverlay?: HudSoloFilter | null;
  onSoloOverlayChange?: (next: HudSoloFilter | null) => void;
}

const ROLE_BADGE_STYLES: Record<FactRole, string> = {
  alarm: 'bg-red-950/90 text-red-300 ring-red-500/50',
  constraint: 'bg-amber-950/90 text-amber-300 ring-amber-500/40',
  threat: 'bg-rose-950/90 text-rose-300 ring-rose-500/40',
  positional: 'bg-emerald-950/90 text-emerald-300 ring-emerald-500/40',
  terrain: 'bg-violet-950/90 text-violet-300 ring-violet-500/40',
  balance: 'bg-sky-950/90 text-sky-300 ring-sky-500/40',
};

const ROLE_SHORT_LABELS: Record<FactRole, string> = {
  alarm: 'alarm',
  constraint: 'lock',
  threat: 'threat',
  positional: 'pos',
  terrain: 'tile',
  balance: 'bal',
};

const DOMAIN_BADGE_STYLES: Record<FactDomain, string> = {
  material: 'bg-sky-950/90 text-sky-300 ring-sky-500/40',
  activity: 'bg-emerald-950/90 text-emerald-300 ring-emerald-500/40',
  structure: 'bg-violet-950/90 text-violet-300 ring-violet-500/40',
  passed_pawns: 'bg-cyan-950/90 text-cyan-300 ring-cyan-500/40',
  space: 'bg-teal-950/90 text-teal-300 ring-teal-500/40',
  king_safety: 'bg-amber-950/90 text-amber-300 ring-amber-500/40',
  threats: 'bg-rose-950/90 text-rose-300 ring-rose-500/40',
};

const DOMAIN_SHORT_LABELS: Record<FactDomain, string> = {
  material: 'mat',
  activity: 'act',
  structure: 'str',
  passed_pawns: 'pass',
  space: 'spc',
  king_safety: 'king',
  threats: 'thr',
};

function HudVisualKey({
  boardOrientation,
  soloOverlay,
  onSoloOverlayChange,
  bordered = true,
}: {
  boardOrientation: BoardOrientation;
  soloOverlay: HudSoloFilter | null;
  onSoloOverlayChange?: (next: HudSoloFilter | null) => void;
  bordered?: boolean;
}) {
  const onSoloOverlayChangeRef = useRef(onSoloOverlayChange);
  onSoloOverlayChangeRef.current = onSoloOverlayChange;

  useEffect(() => {
    return () => {
      onSoloOverlayChangeRef.current?.(null);
    };
  }, []);

  const friendlySide = boardOrientation === 'white' ? 'White' : 'Black';
  const enemySide = boardOrientation === 'white' ? 'Black' : 'White';
  const radialSpecs = Object.values(MINOTAUR_RADIAL_MARK_SPECS);

  const bindSolo = (filter: HudSoloFilter) => ({
    active: isSameSoloFilter(soloOverlay, filter),
    onHighlightStart: () => onSoloOverlayChange?.(filter),
    onHighlightEnd: () => onSoloOverlayChange?.(null),
  });

  return (
    <div className={`space-y-3 ${bordered ? 'border-t border-neutral-800/80 pt-3' : ''}`}>
      <div className="space-y-0.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-[11px] font-semibold text-neutral-200">Board Visual Key</span>
          <span
            className={`text-[10px] ${
              soloOverlay ? 'font-medium text-sky-300' : 'text-neutral-500'
            }`}
          >
            {soloOverlay ? 'Solo preview active' : 'Hover any item to solo'}
          </span>
        </div>
        <div className="text-[10px] text-neutral-400">
          Friendly: <span className="text-emerald-400">{friendlySide}</span>
          <span aria-hidden="true"> · </span>
          Enemy: <span className="text-rose-400">{enemySide}</span>
        </div>
      </div>

      {/* 1. Single-concept SDF-Smoothed Control Field Wash */}
      <div className="space-y-1">
        <div className="text-[10px] font-medium text-neutral-400">
          Wash — Net Control Field (SDF-smoothed)
        </div>
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
          <HudKeyRow
            {...bindSolo({ kind: 'control', polarity: 'friendly' })}
            label="Friendly control"
            ariaLabel="Solo preview: Friendly control"
            swatch={
              <span
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 50%, rgba(16,185,129,0.44) 36%, rgba(16,185,129,0.03) 94%)',
                }}
              />
            }
          />
          <HudKeyRow
            {...bindSolo({ kind: 'control', polarity: 'enemy' })}
            label="Enemy control"
            ariaLabel="Solo preview: Enemy control"
            swatch={
              <span
                className="absolute inset-0"
                style={{
                  background:
                    'radial-gradient(circle at 50% 50%, rgba(244,63,94,0.44) 36%, rgba(244,63,94,0.03) 94%)',
                }}
              />
            }
          />
        </div>
      </div>

      {/* 2. Multi-Square Structures — Outer Island Perimeters */}
      <div className="space-y-1">
        <div className="text-[10px] font-medium text-neutral-400">
          Multi-Square Structures — Island Outlines
        </div>
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
          <HudKeyRow
            {...bindSolo({ kind: 'structure', group: 'king-danger' })}
            label="King danger zone"
            ariaLabel="Solo preview: King danger zone"
            swatch={
              <>
                <span
                  className="absolute inset-0"
                  style={{
                    boxShadow:
                      'inset 0 5px 7px -2px rgba(239,68,68,0.62), inset 5px 0 7px -2px rgba(239,68,68,0.62)',
                  }}
                />
                <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
                  <path
                    d="M 6 95 L 6 18 Q 6 6 18 6 L 95 6"
                    fill="none"
                    stroke="rgba(239,68,68,0.82)"
                    strokeWidth={8}
                    strokeDasharray="16 10"
                    strokeLinecap="butt"
                  />
                </svg>
              </>
            }
          />
          <HudKeyRow
            {...bindSolo({ kind: 'structure', group: 'runway' })}
            label="Passed pawn runway"
            detail="Sky / Orange"
            ariaLabel="Solo preview: Passed pawn runway (Sky / Orange)"
            swatch={
              <>
                <span
                  className="absolute inset-0"
                  style={{
                    boxShadow:
                      'inset 0 5px 7px -2px rgba(56,189,248,0.52), inset 5px 0 7px -2px rgba(56,189,248,0.52)',
                  }}
                />
                <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
                  <path
                    d="M 6 95 L 6 18 Q 6 6 18 6 L 95 6"
                    fill="none"
                    stroke="rgba(56,189,248,0.88)"
                    strokeWidth={8}
                    strokeLinecap="butt"
                  />
                </svg>
              </>
            }
          />
        </div>
      </div>

      {/* 3. Composable Tile Outlines */}
      <div className="space-y-1">
        <div className="text-[10px] font-medium text-neutral-400">
          Tile Outlines — Solid Urgent + Nested Dashed
        </div>
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
          <HudKeyRow
            {...bindSolo({ kind: 'outline', group: 'urgent' })}
            label="Hanging / M1"
            ariaLabel="Solo preview: Hanging / M1"
            swatch={
              <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
                <rect
                  x={5}
                  y={5}
                  width={90}
                  height={90}
                  rx={8}
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth={9}
                />
              </svg>
            }
          />
          <HudKeyRow
            {...bindSolo({ kind: 'outline', group: 'pin' })}
            label="Pin / Overloaded"
            ariaLabel="Solo preview: Pin / Overloaded"
            swatch={
              <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
                <rect
                  x={6}
                  y={6}
                  width={88}
                  height={88}
                  rx={8}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={8}
                  strokeDasharray="22 14"
                />
              </svg>
            }
          />
          <HudKeyRow
            {...bindSolo({ kind: 'outline', group: 'exposed' })}
            label="Exposed SEE"
            ariaLabel="Solo preview: Exposed SEE"
            swatch={
              <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
                <rect
                  x={6}
                  y={6}
                  width={88}
                  height={88}
                  rx={8}
                  fill="none"
                  stroke="#fb7185"
                  strokeWidth={8}
                  strokeDasharray="6 14"
                  strokeLinecap="round"
                />
              </svg>
            }
          />
          <HudKeyRow
            {...bindSolo({ kind: 'outline', group: 'all' })}
            label="All outlines"
            ariaLabel="Solo preview: All outlines"
            swatch={
              <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
                <rect
                  x={4}
                  y={4}
                  width={92}
                  height={92}
                  rx={7}
                  fill="none"
                  stroke="#f43f5e"
                  strokeWidth={7}
                />
                <rect
                  x={18}
                  y={18}
                  width={64}
                  height={64}
                  rx={5}
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={7}
                  strokeDasharray="16 12"
                />
              </svg>
            }
          />
        </div>
      </div>

      {/* 4. Soft Inner Glow — Square Structure Only */}
      <div className="space-y-1">
        <div className="text-[10px] font-medium text-neutral-400">
          Soft Inner Glow — Square Structure
        </div>
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
          <HudKeyRow
            {...bindSolo({ kind: 'glow', group: 'outpost' })}
            label="Supported outpost"
            ariaLabel="Solo preview: Supported outpost"
            swatch={
              <span
                className="absolute inset-0 rounded-[14%]"
                style={{ boxShadow: INNER_GLOW_SHADOWS['outpost-friendly'] }}
              />
            }
          />
          <HudKeyRow
            {...bindSolo({ kind: 'glow', group: 'hole' })}
            label="Weak hole"
            ariaLabel="Solo preview: Weak hole"
            swatch={
              <span
                className="absolute inset-0 rounded-[14%]"
                style={{ boxShadow: INNER_GLOW_SHADOWS.hole }}
              />
            }
          />
        </div>
      </div>

      {/* 5. Sharp 4-Way Radial Marks — Independent Piece & Tactical Cues */}
      <div className="space-y-1">
        <div className="text-[10px] font-medium text-neutral-400">
          Sharp Radial Marks — Piece & Tactical Cues
        </div>
        <div className="grid grid-cols-2 gap-x-2.5 gap-y-1">
          {radialSpecs.map((spec) => (
            <HudKeyRow
              key={spec.id}
              {...bindSolo({ kind: 'radial-mark', mark: spec.id })}
              label={spec.label}
              detail={spec.detail}
              ariaLabel={`Solo preview: ${spec.label} (${spec.detail})`}
              swatch={
                <svg viewBox="0 0 100 100" className="absolute inset-0 h-full w-full">
                  <RadialRoundedRingMarks mark={spec.visual} />
                </svg>
              }
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function HceFactList({ facts }: { facts: readonly ChessFact[] }) {
  if (facts.length === 0) {
    return <p className="text-[11px] text-neutral-500">No active HCE terms.</p>;
  }

  return (
    <ul className="space-y-1">
      {facts.map((fact) => {
        const meta = getFactMeta(fact.id);
        const cp = fact.cp ?? 0;
        return (
          <li key={fact.key} className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide ring-1 ${DOMAIN_BADGE_STYLES[meta.domain]}`}
                title={`${meta.domain} (${meta.horizon})`}
              >
                {DOMAIN_SHORT_LABELS[meta.domain]}
              </span>
              <span className="truncate text-neutral-200" title={fact.label}>
                {fact.label}
              </span>
            </div>
            <span
              className={`shrink-0 font-mono font-semibold tabular-nums ${
                cp > 0 ? 'text-emerald-400' : cp < 0 ? 'text-rose-400' : 'text-neutral-400'
              }`}
            >
              {formatSignedCp(cp)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function SignalFactList({ facts }: { facts: readonly ChessFact[] }) {
  return (
    <ul className="space-y-1">
      {facts.map((fact) => {
        const meta = getFactMeta(fact.id);
        let detail: string | null = null;
        if (fact.seeCp !== null && fact.seeCp > 0) {
          detail =
            fact.polarity === 'asset' ? `+${fact.seeCp} cp SEE` : `−${fact.seeCp} cp SEE`;
        } else if (fact.cp !== null && fact.cp !== 0) {
          detail = `${formatSignedCp(fact.cp)} cp`;
        }

        return (
          <li key={fact.key} className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className={`shrink-0 rounded px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide ring-1 ${ROLE_BADGE_STYLES[meta.role]}`}
                title={`${meta.role} · ${meta.domain}`}
              >
                {ROLE_SHORT_LABELS[meta.role]}
              </span>
              <span className="truncate text-neutral-300" title={fact.label}>
                {fact.label}
              </span>
            </div>
            {detail && (
              <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-neutral-400">
                {detail}
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}

function CombatTallyStrip({
  telemetry,
  square,
}: {
  telemetry: PositionTelemetry;
  square: string;
}) {
  const tally = getSquareCombatTally(telemetry, square);
  const renderSide = (entries: typeof tally.w) =>
    entries.length > 0
      ? entries
          .map((e) => {
            const glyph = PIECE_GLYPHS[e.color][e.type];
            return e.xray ? `(${glyph})` : glyph;
          })
          .join('')
      : '—';

  return (
    <div className="flex items-center justify-between rounded-lg bg-neutral-950/70 px-2.5 py-1.5 text-[11px]">
      <span className="text-neutral-400">Combat Tally</span>
      <div className="flex items-center gap-2 font-mono">
        <span className="text-neutral-100" title="White attackers/defenders">
          W: {renderSide(tally.w)}
        </span>
        <span className="text-neutral-600">vs</span>
        <span className="text-neutral-100" title="Black attackers/defenders">
          B: {renderSide(tally.b)}
        </span>
      </div>
    </div>
  );
}

function DragPreviewCard({ preview }: { preview: MovePreview }) {
  const from = preview.uci.slice(0, 2);
  const to = preview.uci.slice(2, 4);

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="rounded bg-sky-950/90 px-1.5 py-0.5 font-mono text-[11px] font-bold text-sky-300 ring-1 ring-sky-500/40">
            PREVIEW
          </span>
          <span className="font-mono text-xs font-semibold text-neutral-100">
            {from} → {to}
          </span>
        </div>
        {preview.legal ? (
          <span
            className={`rounded px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums ${
              preview.dest_see_cp < 0
                ? 'bg-rose-950 text-rose-300 ring-1 ring-rose-500/50'
                : preview.dest_see_cp > 0
                  ? 'bg-emerald-950 text-emerald-300 ring-1 ring-emerald-500/50'
                  : 'bg-neutral-800 text-neutral-200'
            }`}
          >
            SEE {formatSignedCp(preview.dest_see_cp)} cp
          </span>
        ) : (
          <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[11px] text-neutral-400">
            Illegal
          </span>
        )}
      </div>

      {preview.legal && (
        <>
          <div className="grid grid-cols-2 gap-1.5 rounded-lg bg-neutral-950/70 p-2 text-[11px]">
            <div>
              <span className="text-neutral-500">Piece Mobility</span>
              <div className="font-mono font-semibold tabular-nums text-neutral-200">
                {preview.safe_mobility.piece_before} → {preview.safe_mobility.piece_after} (
                {formatSignedCp(
                  preview.safe_mobility.piece_after - preview.safe_mobility.piece_before,
                )}
                )
              </div>
            </div>
            <div>
              <span className="text-neutral-500">Army Mobility</span>
              <div className="font-mono font-semibold tabular-nums text-neutral-200">
                {preview.safe_mobility.side_before} → {preview.safe_mobility.side_after} (
                {formatSignedCp(
                  preview.safe_mobility.side_after - preview.safe_mobility.side_before,
                )}
                )
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between text-[11px]">
            <span className="text-neutral-400">Destination Tally</span>
            <span className="font-mono text-neutral-200">
              <span className="text-rose-400">{preview.dest_tally.attackers.length} atk</span>
              {' · '}
              <span className="text-emerald-400">{preview.dest_tally.defenders.length} def</span>
            </span>
          </div>

          {preview.broken_defenses.length > 0 && (
            <div className="rounded-md bg-rose-950/60 px-2 py-1.5 text-[11px] text-rose-200 ring-1 ring-rose-500/40">
              <span className="font-semibold">Broken defenses: </span>
              <span className="font-mono">
                {preview.broken_defenses.map((b) => `${b.from}✕${b.to}`).join(', ')}
              </span>
            </div>
          )}

          {preview.newly_hanging.length > 0 && (
            <div className="rounded-md bg-red-950/70 px-2 py-1.5 text-[11px] text-red-200 ring-1 ring-red-500/50">
              <span className="font-semibold">Leaves hanging: </span>
              <span className="font-mono">{preview.newly_hanging.join(', ')}</span>
            </div>
          )}

          {preview.uncovered_lines.length > 0 && (
            <div className="rounded-md bg-amber-950/60 px-2 py-1.5 text-[11px] text-amber-200 ring-1 ring-amber-500/40">
              <span className="font-semibold">Discovered line: </span>
              <span className="font-mono">
                {preview.uncovered_lines.map((u) => `${u.slider}→${u.to}`).join(', ')}
              </span>
            </div>
          )}

          {preview.new_attacks.length > 0 && (
            <div className="text-[11px] text-emerald-300">
              <span className="font-semibold">New attacks: </span>
              <span className="font-mono">
                {preview.new_attacks.map((a) => a.to).join(', ')}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-neutral-800 pt-2 text-[11px]">
            <span className="text-neutral-400">1-Ply Eval Δ (White)</span>
            <span className="font-mono tabular-nums text-neutral-200">
              Total {formatSignedCp(preview.summary_delta.total_1ply_cp)} · Pos{' '}
              {formatSignedCp(preview.summary_delta.positional_total_cp)} · SEE{' '}
              {formatSignedCp(preview.summary_delta.tactical_see_adjustment_cp)}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

function PieceReceiptCard({
  boardModel,
  piece,
}: {
  boardModel: MinotaurBoardModel;
  piece: PieceTelemetry;
}) {
  const { telemetry, factIndex } = boardModel;
  const pieceFacts = factIndex.byPiece[piece.sq] ?? [];
  const hceFacts = pieceFacts.filter((f) => f.source === 'hce');
  const signalFacts = pieceFacts.filter((f) => !f.inEval);
  const sideLabel = piece.color === 'w' ? 'White' : 'Black';
  const tevDelta = piece.value.true_effective_value_cp - piece.value.base_material_cp;
  const kingData = piece.type === 'K' ? telemetry.sides[piece.color].king : null;

  return (
    <div className="space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-100">
            <span className="text-base leading-none">{PIECE_GLYPHS[piece.color][piece.type]}</span>
            <span>
              {sideLabel} {PIECE_NAMES[piece.type]}
            </span>
            <span className="font-mono text-neutral-400">{piece.sq}</span>
          </div>
          <div className="mt-0.5 font-mono text-[11px] tabular-nums text-neutral-400">
            {piece.type === 'K' ? (
              <span>
                Safe moves: {piece.tactics.safe_move_count}/{piece.tactics.legal_move_count}
              </span>
            ) : (
              <span>
                TEV {piece.value.true_effective_value_cp} cp (base {piece.value.base_material_cp},{' '}
                <span className={tevDelta >= 0 ? 'text-emerald-400' : 'text-rose-400'}>
                  {formatSignedCp(tevDelta)}
                </span>
                )
              </span>
            )}
          </div>
        </div>
        <div className="font-mono text-[11px] tabular-nums text-neutral-400">
          Mob {piece.tactics.safe_move_count}/{piece.tactics.legal_move_count}
        </div>
      </div>

      {/* Tactical status chips */}
      <div className="flex flex-wrap gap-1">
        {piece.tactics.is_hanging && (
          <span className="rounded bg-rose-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
            HANGING (−{piece.tactics.exposure_see_cp})
          </span>
        )}
        {!piece.tactics.is_hanging && piece.tactics.exposure_see_cp > 0 && (
          <span className="rounded bg-rose-950 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300 ring-1 ring-rose-500/50">
            EXPOSED (−{piece.tactics.exposure_see_cp})
          </span>
        )}
        {piece.tactics.is_loose && !piece.tactics.is_hanging && (
          <span className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-300">
            LOOSE
          </span>
        )}
        {piece.tactics.pin && (
          <span className="rounded bg-amber-950 px-1.5 py-0.5 text-[10px] font-semibold text-amber-300 ring-1 ring-amber-500/50">
            {piece.tactics.pin.kind === 'abs' ? 'ABS PIN' : 'REL PIN'} → {piece.tactics.pin.target}
          </span>
        )}
        {piece.tactics.overloaded && (
          <span className="rounded bg-amber-900/90 px-1.5 py-0.5 text-[10px] font-bold text-amber-200">
            OVERLOADED
          </span>
        )}
        {piece.tactics.best_capture_see_cp > 0 && (
          <span className="rounded bg-emerald-950 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-300 ring-1 ring-emerald-500/40">
            BEST CAP +{piece.tactics.best_capture_see_cp}
          </span>
        )}
      </div>

      <CombatTallyStrip telemetry={telemetry} square={piece.sq} />

      {/* King danger pile-up breakdown */}
      {kingData && (
        <div className="space-y-1.5 rounded-lg bg-neutral-950/75 p-2 text-[11px] ring-1 ring-neutral-800">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-neutral-300">King Safety</span>
            <span className="font-mono tabular-nums text-neutral-300">
              Shelter {kingData.shelter_pips}/3 · Flight {kingData.flight_squares.length}
            </span>
          </div>
          {kingData.danger_attackers.length > 0 ? (
            <>
              <div className="flex flex-wrap gap-1.5 text-[10px] text-rose-300">
                {kingData.danger_attackers.map((a) => (
                  <span
                    key={a.attacker}
                    className="rounded bg-rose-950/80 px-1.5 py-0.5 font-mono ring-1 ring-rose-500/30"
                  >
                    {a.attacker}: {a.base_cp}
                  </span>
                ))}
              </div>
              <div className="font-mono text-[11px] font-semibold text-rose-400">
                {kingData.danger_base_sum_cp} × {kingData.danger_multiplier.toFixed(2)} pile-up ={' '}
                {kingData.danger_cp} cp
              </div>
            </>
          ) : kingData.danger_cp < 0 ? (
            <div className="font-mono text-[11px] font-semibold text-rose-400">
              Pawn storm / shelter pressure: {kingData.danger_cp} cp
            </div>
          ) : (
            <div className="text-[11px] text-emerald-400/90">No direct king-zone attackers.</div>
          )}
          {kingData.enemy_mate_in_1.length > 0 && (
            <div className="font-mono text-[11px] font-bold text-red-400">
              Mate-in-1 threat: {kingData.enemy_mate_in_1.join(', ')}
            </div>
          )}
          {kingData.enemy_safe_checks.length > 0 && (
            <div className="font-mono text-[10px] text-amber-300">
              Safe checks: {kingData.enemy_safe_checks.join(', ')}
            </div>
          )}
        </div>
      )}

      {/* Ariadne non-eval 1-ply tactical & king signals */}
      {signalFacts.length > 0 && (
        <div>
          <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
            Tactical Signals
          </div>
          <SignalFactList facts={signalFacts} />
        </div>
      )}

      {/* Ariadne lossless itemized HCE receipt */}
      <div>
        <div className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
          Itemized HCE Receipt (cp)
        </div>
        <HceFactList facts={hceFacts} />
      </div>
    </div>
  );
}

function EmptySquareCard({
  boardModel,
  sqData,
  boardOrientation,
}: {
  boardModel: MinotaurBoardModel;
  sqData: SquareTelemetry;
  boardOrientation: BoardOrientation;
}) {
  const { telemetry, factIndex } = boardModel;
  const squareFacts = (factIndex.bySquare[sqData.sq] ?? []).filter((f) => f.source === 'hce');
  const { polarity } = deriveSquareControl(sqData, boardOrientation);
  const friendlyControl = boardOrientation === 'white' ? sqData.control : -sqData.control;
  const activeFlags: string[] = [];
  if (sqData.flags.center) activeFlags.push('Center');
  else if (sqData.flags.extended_center) activeFlags.push('Extended Center');
  if (sqData.flags.outpost_for_w) {
    activeFlags.push(sqData.flags.pawn_attacked_by_w ? 'White Outpost' : 'Outpost sq (W)');
  }
  if (sqData.flags.outpost_for_b) {
    activeFlags.push(sqData.flags.pawn_attacked_by_b ? 'Black Outpost' : 'Outpost sq (B)');
  }
  if (sqData.flags.hole_for_w) activeFlags.push('Hole (White)');
  if (sqData.flags.hole_for_b) activeFlags.push('Hole (Black)');
  if (sqData.flags.space_w) activeFlags.push('White Space');
  if (sqData.flags.space_b) activeFlags.push('Black Space');
  if (sqData.flags.king_zone_w) activeFlags.push('White King Zone');
  if (sqData.flags.king_zone_b) activeFlags.push('Black King Zone');

  return (
    <div className="space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="font-mono text-xs font-semibold text-neutral-100">
          Square {sqData.sq}
        </span>
        <span
          className={`font-mono text-xs font-semibold tabular-nums ${
            polarity === 'friendly'
              ? 'text-emerald-400'
              : polarity === 'enemy'
                ? 'text-rose-400'
                : 'text-neutral-400'
          }`}
        >
          {polarity === 'friendly'
            ? `Friendly ${formatSignedCp(friendlyControl)}`
            : polarity === 'enemy'
              ? `Enemy ${formatSignedCp(Math.abs(friendlyControl))}`
              : 'Neutral 0'}
        </span>
      </div>

      <CombatTallyStrip telemetry={telemetry} square={sqData.sq} />

      {activeFlags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {activeFlags.map((flag) => (
            <span
              key={flag}
              className="rounded bg-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-300"
            >
              {flag}
            </span>
          ))}
        </div>
      )}

      {squareFacts.length > 0 && <HceFactList facts={squareFacts} />}
    </div>
  );
}

function PositionSummaryCard({
  boardModel,
  boardOrientation,
  soloOverlay,
  onSoloOverlayChange,
}: {
  boardModel: MinotaurBoardModel;
  boardOrientation: BoardOrientation;
  soloOverlay: HudSoloFilter | null;
  onSoloOverlayChange?: (next: HudSoloFilter | null) => void;
}) {
  const { telemetry, domainProjection, horizonProjection } = boardModel;
  const { summary, sides } = telemetry;
  const rows: Array<{ label: string; cp: number }> = [
    { label: 'Material', cp: summary.material_cp },
    { label: 'Positional', cp: summary.positional_total_cp },
    { label: 'King Safety', cp: summary.king_safety_cp },
    { label: 'Tactical SEE', cp: summary.tactical_see_adjustment_cp },
  ];

  const activeDomains = FACT_DOMAINS.filter((d) => domainProjection.hceByDomain[d] !== 0);

  return (
    <div className="space-y-2.5">
      <div className="flex items-baseline justify-between">
        <span className="text-[11px] text-neutral-400">
          Hover any piece or drag a move to inspect
        </span>
        <span
          className={`font-mono text-sm font-bold tabular-nums ${
            summary.total_1ply_cp > 0
              ? 'text-emerald-400'
              : summary.total_1ply_cp < 0
                ? 'text-rose-400'
                : 'text-neutral-200'
          }`}
        >
          {formatPawnsFromCp(summary.total_1ply_cp)}
        </span>
      </div>

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg bg-neutral-950/70 p-2 text-[11px]">
        {rows.map((r) => (
          <div key={r.label} className="flex items-center justify-between gap-1">
            <dt className="text-neutral-400">{r.label}</dt>
            <dd
              className={`font-mono font-semibold tabular-nums ${
                r.cp > 0 ? 'text-emerald-400' : r.cp < 0 ? 'text-rose-400' : 'text-neutral-300'
              }`}
            >
              {formatSignedCp(r.cp)}
            </dd>
          </div>
        ))}
      </dl>

      {/* Ariadne Static vs. Dynamic + active HCE domain readout */}
      <div className="space-y-1.5 rounded-lg border border-neutral-800/70 bg-neutral-950/45 p-2 text-[10px]">
        <div className="flex items-center justify-between font-mono tabular-nums">
          <span className="text-neutral-400">
            Static{' '}
            <span
              className={
                horizonProjection.static.evalCp > 0
                  ? 'text-emerald-400'
                  : horizonProjection.static.evalCp < 0
                    ? 'text-rose-400'
                    : 'text-neutral-300'
              }
            >
              {formatSignedCp(horizonProjection.static.evalCp)}
            </span>
          </span>
          <span className="text-neutral-400">
            Dynamic{' '}
            <span
              className={
                horizonProjection.dynamic.evalCp > 0
                  ? 'text-emerald-400'
                  : horizonProjection.dynamic.evalCp < 0
                    ? 'text-rose-400'
                    : 'text-neutral-300'
              }
            >
              {formatSignedCp(horizonProjection.dynamic.evalCp)}
            </span>
          </span>
        </div>
        {activeDomains.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {activeDomains.map((domain) => {
              const cp = domainProjection.hceByDomain[domain];
              return (
                <span
                  key={domain}
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[9px] font-semibold tabular-nums ring-1 ${DOMAIN_BADGE_STYLES[domain]}`}
                  title={`HCE ${domain}: ${formatSignedCp(cp)} cp (White-relative)`}
                >
                  <span className="uppercase">{DOMAIN_SHORT_LABELS[domain]}</span>
                  <span>{formatSignedCp(cp)}</span>
                </span>
              );
            })}
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2 text-[11px]">
        {(['w', 'b'] as const).map((c) => {
          const s = sides[c];
          return (
            <div key={c} className="rounded-lg border border-neutral-800/80 bg-neutral-950/40 p-2">
              <div className="flex items-center justify-between font-semibold text-neutral-200">
                <span>{c === 'w' ? 'White' : 'Black'}</span>
                <span className="font-mono text-[10px] text-neutral-400">
                  {s.king.shelter_pips}/3 🛡
                </span>
              </div>
              <div className="mt-1 space-y-0.5 text-[10px] text-neutral-400">
                <div>
                  Mob: <span className="font-mono text-neutral-200">{s.safe_mobility_total}</span> ·
                  Space: <span className="font-mono text-neutral-200">{s.space}</span>
                </div>
                <div>
                  Dev:{' '}
                  <span className="font-mono text-neutral-200">
                    {s.development.minors_off_back_rank}
                  </span>{' '}
                  {s.development.castled ? '· O-O' : ''}
                  {s.bishop_pair ? ' · BB' : ''}
                </div>
                {s.king.danger_cp < 0 && (
                  <div className="font-mono text-rose-400">
                    {s.king.danger_attackers.length > 0
                      ? `King: ${s.king.danger_base_sum_cp}×${s.king.danger_multiplier.toFixed(1)} = ${s.king.danger_cp}`
                      : `King: ${s.king.danger_cp}`}
                  </div>
                )}
                {s.king.enemy_mate_in_1.length > 0 && (
                  <div className="font-mono font-bold text-red-400">
                    M1: {s.king.enemy_mate_in_1.join(', ')}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {summary.endgame_draw_reason && (
        <div className="rounded-md bg-sky-950/50 px-2 py-1 text-[10px] text-sky-200 ring-1 ring-sky-500/30">
          Draw scaling ({summary.endgame_draw_scale}×):{' '}
          <span className="font-semibold">
            {formatEndgameDrawReason(summary.endgame_draw_reason)}
          </span>
        </div>
      )}

      <div className="flex items-center justify-between text-[10px] text-neutral-500">
        <span>
          Phase: {Math.round(summary.phase_mg_ratio * 100)}% MG · Scale{' '}
          {summary.endgame_draw_scale}×
        </span>
        <span className="font-mono">{telemetry.engine.hce}</span>
      </div>

      <HudVisualKey
        boardOrientation={boardOrientation}
        soloOverlay={soloOverlay}
        onSoloOverlayChange={onSoloOverlayChange}
      />
    </div>
  );
}

export function MinotaurInspectorPanel({
  boardModel,
  boardOrientation = 'white',
  hoveredSquare,
  dragFrom,
  dragPreview,
  settings,
  onSettingsChange,
  soloOverlay = null,
  onSoloOverlayChange,
}: MinotaurInspectorPanelProps) {
  const [showPinnedKey, setShowPinnedKey] = useState(false);
  const onSoloOverlayChangeRef = useRef(onSoloOverlayChange);
  onSoloOverlayChangeRef.current = onSoloOverlayChange;

  useEffect(() => {
    return () => {
      onSoloOverlayChangeRef.current?.(null);
    };
  }, []);

  const hoveredPiece =
    boardModel && hoveredSquare ? boardModel.pieceBySq.get(hoveredSquare) : undefined;
  const hoveredSqData =
    boardModel && hoveredSquare ? boardModel.squareBySq.get(hoveredSquare) : undefined;

  const toggle = (key: keyof HudLayerSettings) => {
    onSoloOverlayChange?.(null);
    onSettingsChange({ ...settings, [key]: !settings[key] });
  };

  const tokensFilter: HudSoloFilter = { kind: 'layer', layer: 'tokens' };
  const washFilter: HudSoloFilter = { kind: 'layer', layer: 'wash' };
  const highlightsFilter: HudSoloFilter = { kind: 'layer', layer: 'highlights' };

  return (
    <section
      aria-label="1-Ply Telemetry HUD Inspector"
      className="flex h-full min-h-0 flex-col"
      onMouseLeave={() => onSoloOverlayChange?.(null)}
    >
      <div className="shrink-0 space-y-2 border-b border-neutral-800/80 pb-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-xs font-semibold tracking-tight text-neutral-100">
            1-Ply Telemetry HUD
          </h2>
          <div className="flex items-center gap-1">
            <HudToggleChip
              label="Key"
              active={showPinnedKey}
              onClick={() => {
                onSoloOverlayChange?.(null);
                setShowPinnedKey((open) => !open);
              }}
            />
            <HudToggleChip
              label="HUD"
              active={settings.enabled}
              onClick={() => toggle('enabled')}
            />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1">
          <HudToggleChip
            label="Tokens"
            active={settings.ambientTokens}
            disabled={!settings.enabled}
            isHighlighted={isSameSoloFilter(soloOverlay, tokensFilter)}
            onClick={() => toggle('ambientTokens')}
            onHighlightStart={() => onSoloOverlayChange?.(tokensFilter)}
            onHighlightEnd={() => onSoloOverlayChange?.(null)}
          />
          <HudToggleChip
            label="Wash"
            active={settings.tileWash}
            disabled={!settings.enabled}
            isHighlighted={isSameSoloFilter(soloOverlay, washFilter)}
            onClick={() => toggle('tileWash')}
            onHighlightStart={() => onSoloOverlayChange?.(washFilter)}
            onHighlightEnd={() => onSoloOverlayChange?.(null)}
          />
          <HudToggleChip
            label="Highlights"
            active={settings.tileHighlights}
            disabled={!settings.enabled}
            isHighlighted={isSameSoloFilter(soloOverlay, highlightsFilter)}
            onClick={() => toggle('tileHighlights')}
            onHighlightStart={() => onSoloOverlayChange?.(highlightsFilter)}
            onHighlightEnd={() => onSoloOverlayChange?.(null)}
          />
          <HudToggleChip
            label="Rays"
            active={settings.hoverSightlines}
            disabled={!settings.enabled}
            onClick={() => toggle('hoverSightlines')}
          />
          <HudToggleChip
            label="Diff"
            active={settings.dragDiff}
            disabled={!settings.enabled}
            onClick={() => toggle('dragDiff')}
          />
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto pt-3 pr-1">
        {showPinnedKey ? (
          <HudVisualKey
            boardOrientation={boardOrientation}
            soloOverlay={soloOverlay}
            onSoloOverlayChange={onSoloOverlayChange}
            bordered={false}
          />
        ) : !boardModel ? (
          <p className="text-xs text-neutral-500">
            Loading 1-ply telemetry engine (`minotaur_telemetry.wasm`)…
          </p>
        ) : dragFrom && hoveredSquare && dragFrom !== hoveredSquare && dragPreview ? (
          <DragPreviewCard preview={dragPreview} />
        ) : hoveredPiece ? (
          <PieceReceiptCard boardModel={boardModel} piece={hoveredPiece} />
        ) : hoveredSqData ? (
          <EmptySquareCard
            boardModel={boardModel}
            sqData={hoveredSqData}
            boardOrientation={boardOrientation}
          />
        ) : (
          <PositionSummaryCard
            boardModel={boardModel}
            boardOrientation={boardOrientation}
            soloOverlay={soloOverlay}
            onSoloOverlayChange={onSoloOverlayChange}
          />
        )}
      </div>
    </section>
  );
}
