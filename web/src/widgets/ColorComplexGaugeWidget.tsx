import type { BishopConfiguration, BishopQualityTier } from '@minotaur-chess/ariadne';
import { HudChip, MiniGrid, type MiniGridCell } from '@minotaur-chess/hud';
import { memo, useEffect } from 'react';
import {
  buildSquareMask,
  STENCIL_DARK_SQUARES,
  STENCIL_LIGHT_SQUARES,
} from '../hud-engine/spotlightMasks';
import { getActiveSoloTarget } from '../minotaur/interactionFsm';
import { useWorkbenchStore, useWorkbenchStoreApi } from '../state/WorkbenchStoreProvider';

export interface ColorComplexGaugeWidgetProps {
  variant?: 'board-rail' | 'panel' | 'rail' | 'overlay';
  orientation?: 'horizontal' | 'vertical';
}

const BISHOP_CONFIG_LABELS: Readonly<Record<BishopConfiguration, string>> = {
  'both-pairs': 'Both Pairs',
  'pair-vs-one': 'Pair vs 1',
  'pair-vs-none': 'Pair vs None',
  'same-colored': 'Same-Color B',
  'opposite-colored': 'Opp-Color B',
  'single-unopposed': 'Unopposed B',
  'no-bishops': 'No Bishops',
};

const QUALITY_TONES: Readonly<
  Record<BishopQualityTier, 'emerald' | 'sky' | 'neutral' | 'amber' | 'rose'>
> = {
  dominant: 'emerald',
  good: 'sky',
  neutral: 'neutral',
  restricted: 'amber',
  bad: 'rose',
};

function formatSigned(n: number): string {
  return n > 0 ? `+${n}` : String(n);
}

/**
 * Compact Light/Dark Color Complex & Bishop Quality gauge widget.
 * Supports board-frame rail mode, floating overlay pill mode, and expanded FlexLayout panel mode.
 * Hovering tiles pushes Light/Dark square spotlights or triggers `SOLO_START` on color-complex passes.
 */
export const ColorComplexGaugeWidget = memo(function ColorComplexGaugeWidget({
  variant = 'panel',
  orientation = 'horizontal',
}: ColorComplexGaugeWidgetProps) {
  const storeApi = useWorkbenchStoreApi();
  const boardModel = useWorkbenchStore((s) => s.boardModel);
  const boardOrientation = useWorkbenchStore((s) => s.orientation);
  const soloTarget = useWorkbenchStore((s) => getActiveSoloTarget(s.interaction));
  const setHighlightMask = useWorkbenchStore((s) => s.setHighlightMask);

  useEffect(() => {
    return () => {
      storeApi.getState().setHighlightMask(null);
      storeApi.getState().dispatchInteraction({ type: 'SOLO_END' });
    };
  }, [storeApi]);

  const startSolo = (targetId: string) =>
    storeApi.getState().dispatchInteraction({ type: 'SOLO_START', targetId });
  const endSolo = () => storeApi.getState().dispatchInteraction({ type: 'SOLO_END' });

  if (!boardModel) {
    return (
      <div
        data-testid="color-complex-gauge"
        className="rounded border border-neutral-800/80 bg-[#15151b]/95 px-2 py-1 font-mono text-[10px] text-neutral-500"
      >
        Loading color complexes…
      </div>
    );
  }

  const { colorComplex } = boardModel;
  const friendlySide = boardOrientation === 'white' ? 'w' : 'b';
  const isCompact = variant !== 'panel';
  const vertical = orientation === 'vertical';

  const makeComplexCell = (kind: 'light' | 'dark'): MiniGridCell => {
    const profile = colorComplex[kind];
    const dom = profile.dominance;
    const isFriendlyDom = dom.side !== null && dom.side === friendlySide;
    const isEnemyDom = dom.side !== null && dom.side !== friendlySide;

    const bg = isFriendlyDom
      ? dom.severity === 2
        ? 'rgba(6, 95, 70, 0.92)'
        : 'rgba(6, 78, 59, 0.78)'
      : isEnemyDom
        ? dom.severity === 2
          ? 'rgba(136, 19, 55, 0.92)'
          : 'rgba(136, 19, 55, 0.72)'
        : kind === 'light'
          ? 'rgba(229, 229, 224, 0.14)'
          : 'rgba(24, 24, 30, 0.92)';

    const border = isFriendlyDom
      ? 'rgba(52, 211, 153, 0.6)'
      : isEnemyDom
        ? 'rgba(251, 113, 133, 0.6)'
        : 'rgba(115, 115, 115, 0.35)';

    const domTag =
      dom.side === null ? 'Bal' : `${dom.side === 'w' ? 'W' : 'B'} ${formatSigned(dom.score)}`;

    return {
      id: `${kind}-gauge`,
      label: kind === 'light' ? 'Light' : 'Dark',
      sublabel: `${domTag} · wk ${profile.weakSquares.w.length}/${profile.weakSquares.b.length}`,
      bg,
      fg: isFriendlyDom ? '#a7f3d0' : isEnemyDom ? '#fecdd3' : '#e5e5e5',
      border,
      tooltip: [
        `${kind === 'light' ? 'Light' : 'Dark'} square complex`,
        `Control net ${formatSigned(profile.controlNet)}`,
        `Weak sqs W:${profile.weakSquares.w.length} B:${profile.weakSquares.b.length}`,
        `Clusters W:${profile.weakDiagonalClusters.w.length} B:${profile.weakDiagonalClusters.b.length}`,
        ...dom.reasons,
      ].join(' · '),
      onHoverStart: () => {
        setHighlightMask(kind === 'light' ? STENCIL_LIGHT_SQUARES : STENCIL_DARK_SQUARES);
        startSolo('complex.colorComplex');
      },
      onHoverEnd: () => {
        setHighlightMask(null);
        endSolo();
      },
    };
  };

  const cells: MiniGridCell[] = [makeComplexCell('light'), makeComplexCell('dark')];

  if (isCompact) {
    return (
      <div
        data-testid="color-complex-gauge"
        className={`flex select-none items-center gap-2 rounded-md border border-neutral-800/90 bg-[#15151b]/95 px-2 py-1 text-[10px] ${
          vertical ? 'flex-col items-stretch' : 'flex-wrap justify-between'
        } ${variant === 'board-rail' ? 'w-full' : ''}`}
      >
        <div className="flex items-center gap-1.5">
          <HudChip
            label={BISHOP_CONFIG_LABELS[colorComplex.bishopConfiguration]}
            active={colorComplex.bishopConfiguration !== 'no-bishops'}
            highlighted={soloTarget === 'complex.bishops'}
            tone={colorComplex.bishopConfiguration === 'opposite-colored' ? 'amber' : 'sky'}
            title="Bishop configuration (hover to solo Bishop Quality overlay)"
            onHoverStart={() => startSolo('complex.bishops')}
            onHoverEnd={endSolo}
          />
          <MiniGrid
            rows={vertical ? 2 : 1}
            cols={vertical ? 1 : 2}
            cells={cells}
            gapPx={3}
            ariaLabel="Light and dark color complex dominance"
            className="min-w-[168px]"
          />
        </div>

        <div className="flex flex-wrap items-center gap-1">
          {colorComplex.bishops.map((b) => (
            <HudChip
              key={`${b.side}-${b.sq}`}
              label={`${b.side === 'w' ? 'W' : 'B'}B ${b.sq} · ${b.quality}`}
              active={b.quality !== 'neutral'}
              tone={QUALITY_TONES[b.quality]}
              title={`${b.side === 'w' ? 'White' : 'Black'} ${b.complex}-squared bishop on ${b.sq} (${b.quality}, ${b.safeMobility} safe sqs, ${b.ownFixedPawnsOnColor.length} fixed own pawns)${b.reasons.length ? ` — ${b.reasons.join('; ')}` : ''}`}
              onHoverStart={() =>
                setHighlightMask(buildSquareMask([b.sq, ...b.ownFixedPawnsOnColor]))
              }
              onHoverEnd={() => setHighlightMask(null)}
            />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div data-testid="color-complex-gauge" className="space-y-2.5 text-[11px]">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <HudChip
          label={BISHOP_CONFIG_LABELS[colorComplex.bishopConfiguration]}
          active={colorComplex.bishopConfiguration !== 'no-bishops'}
          highlighted={soloTarget === 'complex.bishops'}
          tone={colorComplex.bishopConfiguration === 'opposite-colored' ? 'amber' : 'sky'}
          title="Hover to solo Bishop Quality overlay"
          onHoverStart={() => startSolo('complex.bishops')}
          onHoverEnd={endSolo}
        />
        <HudChip
          label="Solo Complex"
          active={soloTarget === 'complex.colorComplex'}
          tone="sky"
          title="Hover to solo Light/Dark Color Complex overlay on the board"
          onHoverStart={() => startSolo('complex.colorComplex')}
          onHoverEnd={endSolo}
        />
      </div>

      <MiniGrid
        rows={1}
        cols={2}
        cells={cells}
        cellHeightPx={36}
        gapPx={6}
        ariaLabel="Light and dark color complex summary"
        className="w-full"
      />

      <div className="grid grid-cols-2 gap-1.5 text-[10px]">
        {(['light', 'dark'] as const).map((kind) => {
          const p = colorComplex[kind];
          return (
            <div
              key={kind}
              className="rounded border border-neutral-800/80 bg-[#121216] p-1.5 space-y-0.5"
            >
              <div className="flex items-center justify-between font-mono text-[9px] uppercase text-neutral-400">
                <span>{kind} squares</span>
                <span className="text-neutral-200">{formatSigned(p.controlNet)}</span>
              </div>
              <div className="font-mono text-[9px] text-neutral-400">
                Weak: W {p.weakSquares.w.length} · B {p.weakSquares.b.length}
              </div>
              <div className="font-mono text-[9px] text-neutral-500">
                Clusters: W {p.weakDiagonalClusters.w.length} · B {p.weakDiagonalClusters.b.length}
              </div>
            </div>
          );
        })}
      </div>

      <div className="space-y-1">
        <div className="text-[9px] font-semibold uppercase tracking-wider text-neutral-500">
          Bishops ({colorComplex.bishops.length})
        </div>
        {colorComplex.bishops.length === 0 ? (
          <p className="text-[10px] text-neutral-500">No bishops remain on the board.</p>
        ) : (
          <div className="space-y-1">
            {colorComplex.bishops.map((b) => (
              <div
                key={`${b.side}-${b.sq}`}
                onMouseEnter={() => {
                  setHighlightMask(buildSquareMask([b.sq, ...b.ownFixedPawnsOnColor]));
                  startSolo('complex.bishops');
                }}
                onMouseLeave={() => {
                  setHighlightMask(null);
                  endSolo();
                }}
                className="rounded border border-neutral-800/80 bg-[#131318] px-2 py-1 hover:border-sky-500/40"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-mono text-[10px] font-semibold text-neutral-200">
                    {b.side === 'w' ? 'White' : 'Black'} B{b.sq} ({b.complex})
                  </span>
                  <HudChip
                    label={b.quality}
                    active={b.quality !== 'neutral'}
                    tone={QUALITY_TONES[b.quality]}
                  />
                </div>
                <div className="mt-0.5 font-mono text-[9px] text-neutral-400">
                  Safe {b.safeMobility}/{b.legalMobility} · Own pawns {b.ownPawnsOnColor.length} (
                  {b.ownFixedPawnsOnColor.length} fixed) · Enemy {b.enemyPawnsOnColor.length}
                </div>
                {b.reasons.length > 0 && (
                  <div className="mt-0.5 text-[9px] text-neutral-400">{b.reasons.join(' · ')}</div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
});
