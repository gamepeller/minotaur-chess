import { AxisTrack, HudChip, MiniGrid, type MiniGridCell, PipTrack } from '@minotaur-chess/hud';
import { memo, useEffect } from 'react';
import { buildBalanceAxisSpans } from '../hud-engine/evalAdapters';
import {
  buildSquareMask,
  getSingleSquareMask,
  STENCIL_CENTER_4,
  STENCIL_DARK_SQUARES,
  STENCIL_LIGHT_SQUARES,
} from '../hud-engine/spotlightMasks';
import { useWorkbenchStore, useWorkbenchStoreApi } from '../state/WorkbenchStoreProvider';

export interface MacroRtsBarWidgetProps {
  variant?: 'board-rail' | 'rail' | 'overlay';
  orientation?: 'horizontal' | 'vertical';
}

function controlCellStyle(friendlyControl: number): { bg: string; fg: string; border: string } {
  if (friendlyControl >= 2) {
    return {
      bg: 'rgba(6, 95, 70, 0.9)',
      fg: '#a7f3d0',
      border: 'rgba(52, 211, 153, 0.55)',
    };
  }
  if (friendlyControl > 0) {
    return {
      bg: 'rgba(6, 78, 59, 0.72)',
      fg: '#6ee7b7',
      border: 'rgba(16, 185, 129, 0.42)',
    };
  }
  if (friendlyControl <= -2) {
    return {
      bg: 'rgba(136, 19, 55, 0.9)',
      fg: '#fecdd3',
      border: 'rgba(251, 113, 133, 0.55)',
    };
  }
  if (friendlyControl < 0) {
    return {
      bg: 'rgba(136, 19, 55, 0.65)',
      fg: '#fda4af',
      border: 'rgba(244, 63, 94, 0.4)',
    };
  }
  return {
    bg: 'rgba(38, 38, 44, 0.85)',
    fg: '#a3a3a3',
    border: 'rgba(82, 82, 91, 0.55)',
  };
}

function complexCellStyle(
  domSide: 'w' | 'b' | null,
  severity: 0 | 1 | 2,
  friendlySide: 'w' | 'b',
  isLight: boolean,
): { bg: string; fg: string; border: string } {
  if (domSide !== null && severity > 0) {
    const isFriendly = domSide === friendlySide;
    if (isFriendly) {
      return {
        bg: severity === 2 ? 'rgba(6, 95, 70, 0.92)' : 'rgba(6, 78, 59, 0.78)',
        fg: '#a7f3d0',
        border: 'rgba(52, 211, 153, 0.6)',
      };
    }
    return {
      bg: severity === 2 ? 'rgba(136, 19, 55, 0.92)' : 'rgba(136, 19, 55, 0.72)',
      fg: '#fecdd3',
      border: 'rgba(251, 113, 133, 0.6)',
    };
  }
  return isLight
    ? { bg: 'rgba(229, 229, 224, 0.16)', fg: '#e5e5e5', border: 'rgba(212, 212, 212, 0.25)' }
    : { bg: 'rgba(24, 24, 30, 0.92)', fg: '#a3a3a3', border: 'rgba(82, 82, 91, 0.45)' };
}

/**
 * Compact macro strategic army instrument strip composed strictly from zero-semantic
 * `@minotaur-chess/hud` primitives (`<MiniGrid>`, `<PipTrack>`, `<AxisTrack>`, `<HudChip>`).
 * Hovering cells pushes live 64-square spotlight masks into `hudSlice.setHighlightMask`.
 */
export const MacroRtsBarWidget = memo(function MacroRtsBarWidget({
  variant = 'board-rail',
  orientation = 'horizontal',
}: MacroRtsBarWidgetProps) {
  const storeApi = useWorkbenchStoreApi();
  const boardModel = useWorkbenchStore((s) => s.boardModel);
  const boardOrientation = useWorkbenchStore((s) => s.orientation);
  const setHighlightMask = useWorkbenchStore((s) => s.setHighlightMask);

  useEffect(() => {
    return () => {
      storeApi.getState().setHighlightMask(null);
      storeApi.getState().dispatchInteraction({ type: 'SOLO_END' });
    };
  }, [storeApi]);

  const vertical = orientation === 'vertical';
  const isBoardRail = variant === 'board-rail';

  if (!boardModel) {
    return (
      <div
        data-testid="macro-rts-bar"
        className={`flex items-center justify-center rounded border border-neutral-800/80 bg-[#15151b]/95 px-2 py-1 font-mono text-[10px] text-neutral-500 ${
          isBoardRail ? 'w-full' : ''
        }`}
      >
        Loading macro telemetry…
      </div>
    );
  }

  const { macroMetrics, colorComplex } = boardModel;
  const friendlySide = boardOrientation === 'white' ? 'w' : 'b';
  const signMult = boardOrientation === 'white' ? 1 : -1;

  // 2×2 Center Diamond ordered visually from board orientation (top-left, top-right, bottom-left, bottom-right)
  const centerOrder =
    boardOrientation === 'white'
      ? (['d5', 'e5', 'd4', 'e4'] as const)
      : (['e4', 'd4', 'e5', 'd5'] as const);
  const centerMap = new Map(macroMetrics.center.squares.map((c) => [c.sq, c]));

  const centerCells: MiniGridCell[] = centerOrder.map((sq) => {
    const entry = centerMap.get(sq);
    const rawControl = entry?.control ?? 0;
    const friendlyControl = rawControl * signMult;
    const style = controlCellStyle(friendlyControl);
    const label = friendlyControl > 0 ? `+${friendlyControl}` : String(friendlyControl);
    return {
      id: sq,
      label: sq,
      sublabel: label,
      bg: style.bg,
      fg: style.fg,
      border: style.border,
      tooltip: `${sq}: net control ${rawControl > 0 ? `+${rawControl}` : rawControl} (W:${entry?.attackersW ?? 0} vs B:${entry?.attackersB ?? 0})${entry?.occupant ? ` · ${entry.occupant}` : ''}`,
      onHoverStart: () => setHighlightMask(getSingleSquareMask(sq)),
      onHoverEnd: () => setHighlightMask(null),
    };
  });

  // 1×2 Light / Dark Color Complex balance tiles (signed from friendly perspective to match color)
  const lightDom = colorComplex.light.dominance;
  const darkDom = colorComplex.dark.dominance;
  const lightFriendlyScore = lightDom.score * signMult;
  const darkFriendlyScore = darkDom.score * signMult;
  const lightStyle = complexCellStyle(lightDom.side, lightDom.severity, friendlySide, true);
  const darkStyle = complexCellStyle(darkDom.side, darkDom.severity, friendlySide, false);

  const toggleComplexSolo = () => {
    const { interaction, dispatchInteraction } = storeApi.getState();
    if (
      interaction.mode.kind === 'soloPreview' &&
      interaction.mode.targetId === 'complex.colorComplex'
    ) {
      dispatchInteraction({ type: 'SOLO_END' });
    } else {
      dispatchInteraction({ type: 'SOLO_START', targetId: 'complex.colorComplex' });
    }
  };

  const complexCells: MiniGridCell[] = [
    {
      id: 'light-complex',
      label: 'L',
      sublabel: lightFriendlyScore > 0 ? `+${lightFriendlyScore}` : String(lightFriendlyScore),
      bg: lightStyle.bg,
      fg: lightStyle.fg,
      border: lightStyle.border,
      tooltip: `Light squares: net ${colorComplex.light.controlNet >= 0 ? `+${colorComplex.light.controlNet}` : colorComplex.light.controlNet} · weak W:${colorComplex.light.weakSquares.w.length} B:${colorComplex.light.weakSquares.b.length}${lightDom.reasons.length ? ` · ${lightDom.reasons[0]}` : ''}`,
      onHoverStart: () => setHighlightMask(STENCIL_LIGHT_SQUARES),
      onHoverEnd: () => setHighlightMask(null),
      onClick: toggleComplexSolo,
    },
    {
      id: 'dark-complex',
      label: 'D',
      sublabel: darkFriendlyScore > 0 ? `+${darkFriendlyScore}` : String(darkFriendlyScore),
      bg: darkStyle.bg,
      fg: darkStyle.fg,
      border: darkStyle.border,
      tooltip: `Dark squares: net ${colorComplex.dark.controlNet >= 0 ? `+${colorComplex.dark.controlNet}` : colorComplex.dark.controlNet} · weak W:${colorComplex.dark.weakSquares.w.length} B:${colorComplex.dark.weakSquares.b.length}${darkDom.reasons.length ? ` · ${darkDom.reasons[0]}` : ''}`,
      onHoverStart: () => setHighlightMask(STENCIL_DARK_SQUARES),
      onHoverEnd: () => setHighlightMask(null),
      onClick: toggleComplexSolo,
    },
  ];

  // Mutual Tactical Tension / Exposure pill
  const { tension } = macroMetrics;
  const severeSquares = [
    ...tension.w.severeExposedPieceSquares,
    ...tension.b.severeExposedPieceSquares,
  ];
  const anyExposedSquares = [...tension.w.exposedPieceSquares, ...tension.b.exposedPieceSquares];
  const totalHanging = tension.w.hangingCount + tension.b.hangingCount;

  const tensionChip = tension.bothSidesSevereExposure
    ? {
        label: 'TENSION',
        tone: 'amber' as const,
        active: true,
        squares: severeSquares,
        title: `Mutual Tactical Tension: White max exposure ${tension.w.maxExposureSeeCp} cp, Black ${tension.b.maxExposureSeeCp} cp (hover to spotlight)`,
      }
    : totalHanging > 0
      ? {
          label: `HANG ×${totalHanging}`,
          tone: 'rose' as const,
          active: true,
          squares: anyExposedSquares,
          title: `${totalHanging} hanging piece${totalHanging === 1 ? '' : 's'} (W:${tension.w.hangingCount} · B:${tension.b.hangingCount})`,
        }
      : anyExposedSquares.length > 0
        ? {
            label: `EXP ×${anyExposedSquares.length}`,
            tone: 'sky' as const,
            active: true,
            squares: anyExposedSquares,
            title: `${anyExposedSquares.length} exposed piece${anyExposedSquares.length === 1 ? '' : 's'} (max W:${tension.w.maxExposureSeeCp} / B:${tension.b.maxExposureSeeCp} cp)`,
          }
        : {
            label: 'CALM',
            tone: 'neutral' as const,
            active: false,
            squares: [] as string[],
            title: 'No hanging or severely exposed pieces on either side',
          };

  const spaceSpans = buildBalanceAxisSpans(macroMetrics.space, {
    white: '#e7e5e4',
    black: '#52525b',
  });
  const mobilitySpans = buildBalanceAxisSpans(macroMetrics.safeMobility, {
    white: '#38bdf8',
    black: '#a855f7',
  });

  const devW = macroMetrics.development.w;
  const devB = macroMetrics.development.b;

  return (
    <div
      data-testid="macro-rts-bar"
      className={`flex select-none items-center gap-2 rounded-md border border-neutral-800/90 bg-[#15151b]/95 px-2 py-1 text-[10px] shadow-sm ${
        vertical ? 'flex-col items-stretch' : 'flex-wrap justify-between'
      } ${isBoardRail ? 'w-full' : ''}`}
    >
      {/* 1. 2×2 Center Diamond */}
      <div className="flex items-center gap-1.5">
        <span
          className="cursor-default font-mono text-[9px] font-semibold uppercase tracking-wider text-neutral-500 hover:text-sky-300"
          title={`Center Diamond (d4/e4/d5/e5) · Net control ${macroMetrics.center.netControl > 0 ? `+${macroMetrics.center.netControl}` : macroMetrics.center.netControl} · Hover to spotlight`}
          onMouseEnter={() => setHighlightMask(STENCIL_CENTER_4)}
          onMouseLeave={() => setHighlightMask(null)}
        >
          CTR
        </span>
        <MiniGrid
          rows={2}
          cols={2}
          cells={centerCells}
          cellWidthPx={28}
          cellHeightPx={17}
          gapPx={2}
          ariaLabel="Center diamond control"
        />
      </div>

      {/* 2. Development + Castling + Connected Rooks */}
      <div className="flex flex-col gap-0.5">
        <PipTrack
          label="W"
          filled={devW.minorsOffBackRank}
          total={4}
          color="#e7e5e4"
          compact
          badges={[
            {
              id: 'w-castle',
              text: 'O-O',
              active: devW.castled,
              activeColor: '#34d399',
              tooltip: devW.castled ? 'White castled' : 'White not castled',
            },
            {
              id: 'w-rooks',
              text: 'RR',
              active: devW.rooksConnected,
              activeColor: '#38bdf8',
              tooltip: devW.rooksConnected ? 'White rooks connected' : 'White rooks not connected',
            },
          ]}
          tooltip={`White development: ${devW.minorsOffBackRank}/4 minors off back rank`}
        />
        <PipTrack
          label="B"
          filled={devB.minorsOffBackRank}
          total={4}
          color="#a1a1aa"
          compact
          badges={[
            {
              id: 'b-castle',
              text: 'O-O',
              active: devB.castled,
              activeColor: '#34d399',
              tooltip: devB.castled ? 'Black castled' : 'Black not castled',
            },
            {
              id: 'b-rooks',
              text: 'RR',
              active: devB.rooksConnected,
              activeColor: '#38bdf8',
              tooltip: devB.rooksConnected ? 'Black rooks connected' : 'Black rooks not connected',
            },
          ]}
          tooltip={`Black development: ${devB.minorsOffBackRank}/4 minors off back rank`}
        />
      </div>

      {/* 3. Space & Safe Mobility Horizontal AxisTracks */}
      <div className="flex min-w-[116px] flex-1 flex-col gap-1 max-w-[180px]">
        <div
          className="flex items-center gap-1.5"
          title={`Space squares: White ${macroMetrics.space.w} vs Black ${macroMetrics.space.b} (Δ ${macroMetrics.space.delta > 0 ? `+${macroMetrics.space.delta}` : macroMetrics.space.delta})`}
        >
          <span className="w-6 shrink-0 font-mono text-[8px] font-semibold uppercase text-neutral-500">
            SPC
          </span>
          <AxisTrack
            axis="horizontal"
            reverse={boardOrientation === 'black'}
            spans={spaceSpans}
            guideAt={0.5}
            guideColor="rgba(148,163,184,0.65)"
            className="h-2.5 min-w-[54px] flex-1"
            ariaLabel={`Space balance White ${macroMetrics.space.w} vs Black ${macroMetrics.space.b}`}
          />
          <span className="w-9 shrink-0 text-right font-mono text-[9px] tabular-nums text-neutral-300">
            {boardOrientation === 'black'
              ? `${macroMetrics.space.b}:${macroMetrics.space.w}`
              : `${macroMetrics.space.w}:${macroMetrics.space.b}`}
          </span>
        </div>

        <div
          className="flex items-center gap-1.5"
          title={`Safe mobility: White ${macroMetrics.safeMobility.w} vs Black ${macroMetrics.safeMobility.b} (Δ ${macroMetrics.safeMobility.delta > 0 ? `+${macroMetrics.safeMobility.delta}` : macroMetrics.safeMobility.delta})`}
        >
          <span className="w-6 shrink-0 font-mono text-[8px] font-semibold uppercase text-neutral-500">
            MOB
          </span>
          <AxisTrack
            axis="horizontal"
            reverse={boardOrientation === 'black'}
            spans={mobilitySpans}
            guideAt={0.5}
            guideColor="rgba(148,163,184,0.65)"
            className="h-2.5 min-w-[54px] flex-1"
            ariaLabel={`Safe mobility White ${macroMetrics.safeMobility.w} vs Black ${macroMetrics.safeMobility.b}`}
          />
          <span className="w-9 shrink-0 text-right font-mono text-[9px] tabular-nums text-neutral-300">
            {boardOrientation === 'black'
              ? `${macroMetrics.safeMobility.b}:${macroMetrics.safeMobility.w}`
              : `${macroMetrics.safeMobility.w}:${macroMetrics.safeMobility.b}`}
          </span>
        </div>
      </div>

      {/* 4. Mutual Tactical Tension / Exposure Chip */}
      <HudChip
        label={tensionChip.label}
        active={tensionChip.active}
        tone={tensionChip.tone}
        title={tensionChip.title}
        onHoverStart={
          tensionChip.squares.length > 0
            ? () => setHighlightMask(buildSquareMask(tensionChip.squares))
            : undefined
        }
        onHoverEnd={tensionChip.squares.length > 0 ? () => setHighlightMask(null) : undefined}
      />

      {/* 5. 1×2 Light / Dark Color Complex MiniGrid */}
      <div className="flex items-center gap-1">
        <span
          className="font-mono text-[9px] font-semibold uppercase tracking-wider text-neutral-500"
          title="Light (L) & Dark (D) color-complex dominance score. Hover to spotlight squares; click to solo Color Complex."
        >
          CC
        </span>
        <MiniGrid
          rows={1}
          cols={2}
          cells={complexCells}
          cellWidthPx={28}
          cellHeightPx={24}
          gapPx={2}
          ariaLabel="Light and dark color complex balance"
        />
      </div>
    </div>
  );
});
