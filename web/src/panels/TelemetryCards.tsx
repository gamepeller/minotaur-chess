import { Shield } from 'lucide-react';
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
  type BoardOrientation,
} from '@minotaur-chess/hud';
import type {
  MovePreview,
  PieceTelemetry,
  PositionTelemetry,
  SquareTelemetry,
} from '@minotaur-chess/telemetry';
import { InspectorFoldout } from '../components/WorkbenchPrimitives';
import { deriveSquareControl, type MinotaurBoardModel } from '../minotaur/hudAdapter';
import { PIECE_GLYPHS, PIECE_NAMES } from '../minotaur/presetPositions';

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
                className={`shrink-0 rounded-xs px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide ring-1 ${DOMAIN_BADGE_STYLES[meta.domain]}`}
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
          detail = fact.polarity === 'asset' ? `+${fact.seeCp} cp SEE` : `−${fact.seeCp} cp SEE`;
        } else if (fact.cp !== null && fact.cp !== 0) {
          detail = `${formatSignedCp(fact.cp)} cp`;
        }

        return (
          <li key={fact.key} className="flex items-center justify-between gap-2 text-[11px]">
            <div className="flex min-w-0 items-center gap-1.5">
              <span
                className={`shrink-0 rounded-xs px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wide ring-1 ${ROLE_BADGE_STYLES[meta.role]}`}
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
    <div className="flex items-center justify-between rounded border border-neutral-800/80 bg-[#131317] px-2 py-1 text-[11px]">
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

export function DragPreviewView({ preview }: { preview: MovePreview }) {
  const from = preview.uci.slice(0, 2);
  const to = preview.uci.slice(2, 4);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <span className="rounded-xs bg-sky-950/90 px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-300 ring-1 ring-sky-500/40">
            PREVIEW
          </span>
          <span className="font-mono text-xs font-semibold text-neutral-100">
            {from} → {to}
          </span>
        </div>
        {preview.legal ? (
          <span
            className={`rounded-xs px-1.5 py-0.5 font-mono text-[10px] font-bold tabular-nums ${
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
          <span className="rounded-xs bg-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-400">
            Illegal
          </span>
        )}
      </div>

      {preview.legal && (
        <>
          <div className="grid grid-cols-2 gap-1.5 rounded border border-neutral-800/80 bg-[#131317] p-1.5 text-[11px]">
            <div>
              <span className="text-[10px] text-neutral-500">Piece Mobility</span>
              <div className="font-mono font-semibold tabular-nums text-neutral-200">
                {preview.safe_mobility.piece_before} → {preview.safe_mobility.piece_after} (
                {formatSignedCp(
                  preview.safe_mobility.piece_after - preview.safe_mobility.piece_before,
                )}
                )
              </div>
            </div>
            <div>
              <span className="text-[10px] text-neutral-500">Army Mobility</span>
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
            <div className="rounded bg-rose-950/60 px-2 py-1 text-[11px] text-rose-200 ring-1 ring-rose-500/40">
              <span className="font-semibold">Broken defenses: </span>
              <span className="font-mono">
                {preview.broken_defenses.map((b) => `${b.from}✕${b.to}`).join(', ')}
              </span>
            </div>
          )}

          {preview.newly_hanging.length > 0 && (
            <div className="rounded bg-red-950/70 px-2 py-1 text-[11px] text-red-200 ring-1 ring-red-500/50">
              <span className="font-semibold">Leaves hanging: </span>
              <span className="font-mono">{preview.newly_hanging.join(', ')}</span>
            </div>
          )}

          {preview.uncovered_lines.length > 0 && (
            <div className="rounded bg-amber-950/60 px-2 py-1 text-[11px] text-amber-200 ring-1 ring-amber-500/40">
              <span className="font-semibold">Discovered line: </span>
              <span className="font-mono">
                {preview.uncovered_lines.map((u) => `${u.slider}→${u.to}`).join(', ')}
              </span>
            </div>
          )}

          {preview.new_attacks.length > 0 && (
            <div className="text-[11px] text-emerald-300">
              <span className="font-semibold">New attacks: </span>
              <span className="font-mono">{preview.new_attacks.map((a) => a.to).join(', ')}</span>
            </div>
          )}

          <div className="flex items-center justify-between border-t border-neutral-800/80 pt-1.5 text-[10px]">
            <span className="text-neutral-500">1-Ply Δ (White)</span>
            <span className="font-mono tabular-nums text-neutral-200">
              Tot {formatSignedCp(preview.summary_delta.total_1ply_cp)} · Pos{' '}
              {formatSignedCp(preview.summary_delta.positional_total_cp)} · SEE{' '}
              {formatSignedCp(preview.summary_delta.tactical_see_adjustment_cp)}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

export function PieceReceiptView({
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
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-1.5 text-xs font-semibold text-neutral-100">
            <span className="text-sm leading-none">{PIECE_GLYPHS[piece.color][piece.type]}</span>
            <span>
              {sideLabel} {PIECE_NAMES[piece.type]}
            </span>
            <span className="font-mono text-neutral-400">{piece.sq}</span>
          </div>
          <div className="mt-0.5 font-mono text-[10px] tabular-nums text-neutral-400">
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
        <div className="font-mono text-[10px] tabular-nums text-neutral-400">
          Mob {piece.tactics.safe_move_count}/{piece.tactics.legal_move_count}
        </div>
      </div>

      {/* Tactical status chips */}
      <div className="flex flex-wrap gap-1">
        {piece.tactics.is_hanging && (
          <span className="rounded-xs bg-rose-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white">
            HANGING (−{piece.tactics.exposure_see_cp})
          </span>
        )}
        {!piece.tactics.is_hanging && piece.tactics.exposure_see_cp > 0 && (
          <span className="rounded-xs bg-rose-950 px-1.5 py-0.5 text-[9px] font-semibold text-rose-300 ring-1 ring-rose-500/50">
            EXPOSED (−{piece.tactics.exposure_see_cp})
          </span>
        )}
        {piece.tactics.is_loose && !piece.tactics.is_hanging && (
          <span className="rounded-xs bg-neutral-800 px-1.5 py-0.5 text-[9px] text-neutral-300">
            LOOSE
          </span>
        )}
        {piece.tactics.pin && (
          <span className="rounded-xs bg-amber-950 px-1.5 py-0.5 text-[9px] font-semibold text-amber-300 ring-1 ring-amber-500/50">
            {piece.tactics.pin.kind === 'abs' ? 'ABS PIN' : 'REL PIN'} → {piece.tactics.pin.target}
          </span>
        )}
        {piece.tactics.overloaded && (
          <span className="rounded-xs bg-amber-900/90 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">
            OVERLOADED
          </span>
        )}
        {piece.tactics.best_capture_see_cp > 0 && (
          <span className="rounded-xs bg-emerald-950 px-1.5 py-0.5 text-[9px] font-semibold text-emerald-300 ring-1 ring-emerald-500/40">
            BEST CAP +{piece.tactics.best_capture_see_cp}
          </span>
        )}
      </div>

      <CombatTallyStrip telemetry={telemetry} square={piece.sq} />

      {kingData && (
        <InspectorFoldout
          title="King Safety"
          badge={
            <span className="font-mono text-[10px] tabular-nums text-neutral-300">
              {kingData.shelter_pips}/3 · Flt {kingData.flight_squares.length}
            </span>
          }
        >
          <div className="space-y-1 text-[11px]">
            {kingData.danger_attackers.length > 0 ? (
              <>
                <div className="flex flex-wrap gap-1 text-[10px] text-rose-300">
                  {kingData.danger_attackers.map((a) => (
                    <span
                      key={a.attacker}
                      className="rounded-xs bg-rose-950/80 px-1.5 py-0.5 font-mono ring-1 ring-rose-500/30"
                    >
                      {a.attacker}: {a.base_cp}
                    </span>
                  ))}
                </div>
                <div className="font-mono text-[10px] font-semibold text-rose-400">
                  {kingData.danger_base_sum_cp} × {kingData.danger_multiplier.toFixed(2)} ={' '}
                  {kingData.danger_cp} cp
                </div>
              </>
            ) : kingData.danger_cp < 0 ? (
              <div className="font-mono text-[10px] font-semibold text-rose-400">
                Pawn storm / shelter: {kingData.danger_cp} cp
              </div>
            ) : (
              <div className="text-[10px] text-emerald-400/90">No direct king-zone attackers.</div>
            )}
            {kingData.enemy_mate_in_1.length > 0 && (
              <div className="font-mono text-[10px] font-bold text-red-400">
                Mate-in-1 threat: {kingData.enemy_mate_in_1.join(', ')}
              </div>
            )}
            {kingData.enemy_safe_checks.length > 0 && (
              <div className="font-mono text-[10px] text-amber-300">
                Safe checks: {kingData.enemy_safe_checks.join(', ')}
              </div>
            )}
          </div>
        </InspectorFoldout>
      )}

      {signalFacts.length > 0 && (
        <InspectorFoldout
          title="Tactical Signals"
          badge={
            <span className="font-mono text-[10px] text-neutral-500">{signalFacts.length}</span>
          }
        >
          <SignalFactList facts={signalFacts} />
        </InspectorFoldout>
      )}

      <InspectorFoldout
        title="Itemized HCE Receipt (cp)"
        badge={<span className="font-mono text-[10px] text-neutral-500">{hceFacts.length}</span>}
      >
        <HceFactList facts={hceFacts} />
      </InspectorFoldout>
    </div>
  );
}

export function EmptySquareView({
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
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="font-mono text-xs font-semibold text-neutral-100">
          Square {sqData.sq}
        </span>
        <span
          className={`font-mono text-[11px] font-semibold tabular-nums ${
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
              className="rounded-xs bg-neutral-800 px-1.5 py-0.5 text-[10px] text-neutral-300"
            >
              {flag}
            </span>
          ))}
        </div>
      )}

      {squareFacts.length > 0 && (
        <InspectorFoldout title="Square HCE Terms">
          <HceFactList facts={squareFacts} />
        </InspectorFoldout>
      )}
    </div>
  );
}

export function PositionSummaryView({ boardModel }: { boardModel: MinotaurBoardModel }) {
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
    <div className="space-y-2">
      <InspectorFoldout
        title="1-Ply Eval Ledger"
        badge={
          <span
            className={`font-mono text-xs font-bold tabular-nums ${
              summary.total_1ply_cp > 0
                ? 'text-emerald-400'
                : summary.total_1ply_cp < 0
                  ? 'text-rose-400'
                  : 'text-neutral-200'
            }`}
          >
            {formatPawnsFromCp(summary.total_1ply_cp)}
          </span>
        }
      >
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]">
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
      </InspectorFoldout>

      <InspectorFoldout
        title="Ariadne Horizon & Domains"
        badge={
          <span className="font-mono text-[10px] tabular-nums text-neutral-400">
            S {formatSignedCp(horizonProjection.static.evalCp)} · D{' '}
            {formatSignedCp(horizonProjection.dynamic.evalCp)}
          </span>
        }
      >
        <div className="space-y-1.5 text-[10px]">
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
          {activeDomains.length > 0 ? (
            <div className="flex flex-wrap gap-1">
              {activeDomains.map((domain) => {
                const cp = domainProjection.hceByDomain[domain];
                return (
                  <span
                    key={domain}
                    className={`inline-flex items-center gap-1 rounded-xs px-1.5 py-0.5 font-mono text-[9px] font-semibold tabular-nums ring-1 ${DOMAIN_BADGE_STYLES[domain]}`}
                    title={`HCE ${domain}: ${formatSignedCp(cp)} cp (White-relative)`}
                  >
                    <span className="uppercase">{DOMAIN_SHORT_LABELS[domain]}</span>
                    <span>{formatSignedCp(cp)}</span>
                  </span>
                );
              })}
            </div>
          ) : (
            <span className="text-neutral-500">All HCE domains balanced at 0 cp.</span>
          )}
        </div>
      </InspectorFoldout>

      <InspectorFoldout title="Armies (White vs Black)">
        <div className="grid grid-cols-2 gap-1.5 text-[11px]">
          {(['w', 'b'] as const).map((c) => {
            const s = sides[c];
            return (
              <div
                key={c}
                className="rounded border border-neutral-800/80 bg-[#121216] p-1.5"
              >
                <div className="flex items-center justify-between font-semibold text-neutral-200">
                  <span>{c === 'w' ? 'White' : 'Black'}</span>
                  <span
                    className="inline-flex items-center gap-0.5 font-mono text-[10px] text-neutral-400"
                    title={`King shelter ${s.king.shelter_pips}/3`}
                  >
                    {s.king.shelter_pips}/3
                    <Shield className="h-2.5 w-2.5 text-neutral-400" />
                  </span>
                </div>
                <div className="mt-1 space-y-0.5 text-[10px] text-neutral-400">
                  <div>
                    Mob: <span className="font-mono text-neutral-200">{s.safe_mobility_total}</span>{' '}
                    · Spc: <span className="font-mono text-neutral-200">{s.space}</span>
                  </div>
                  <div>
                    Dev:{' '}
                    <span className="font-mono text-neutral-200">
                      {s.development.minors_off_back_rank}
                    </span>
                    {s.development.castled ? ' · O-O' : ''}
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
      </InspectorFoldout>

      {summary.endgame_draw_reason && (
        <div className="rounded bg-sky-950/50 px-2 py-1 text-[10px] text-sky-200 ring-1 ring-sky-500/30">
          Draw scaling ({summary.endgame_draw_scale}×):{' '}
          <span className="font-semibold">
            {formatEndgameDrawReason(summary.endgame_draw_reason)}
          </span>
        </div>
      )}

      <div className="flex items-center justify-between text-[10px] text-neutral-500">
        <span>
          Phase: {Math.round(summary.phase_mg_ratio * 100)}% MG · Scale {summary.endgame_draw_scale}×
        </span>
        <span className="font-mono">{telemetry.engine.hce}</span>
      </div>
    </div>
  );
}
