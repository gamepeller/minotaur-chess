import { summarizePieceSignals, summarizeSquareTerrain } from '@minotaur-chess/ariadne';
import {
  type BoardOrientation,
  type EdgeRecord,
  type EntityRecord,
  type PieceCode,
  type SceneMemory,
  type SceneVersions,
  squareToIndex,
} from '@minotaur-chess/hud';
import type { MovePreview, SideColor } from '@minotaur-chess/telemetry';
import type { MaiaMovePrediction } from '../engines/engineTypes';
import type { MinotaurBoardModel } from './boardModel';

const KNIGHT_DELTAS: readonly (readonly [number, number])[] = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2],
];

/**
 * Exact 8×8 BFS minimum knight-hop distance table (`0` on start square, `1..6` elsewhere).
 */
export function computeKnightHopGrid(startSq: string): Float32Array {
  const dist = new Float32Array(64);
  dist.fill(-1);
  const startIdx = squareToIndex(startSq);
  if (startIdx < 0) return new Float32Array(64);

  dist[startIdx] = 0;
  const queue: number[] = [startIdx];
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const f = cur & 7;
    const r = cur >> 3;
    const nextD = dist[cur] + 1;
    for (const [df, dr] of KNIGHT_DELTAS) {
      const nf = f + df;
      const nr = r + dr;
      if (nf < 0 || nf > 7 || nr < 0 || nr > 7) continue;
      const nxt = (nr << 3) | nf;
      if (dist[nxt] < 0) {
        dist[nxt] = nextD;
        queue.push(nxt);
      }
    }
  }
  return dist;
}

function setSquare(buf: Float32Array, sq: string, value: number): void {
  const idx = squareToIndex(sq);
  if (idx >= 0) buf[idx] = value;
}

export interface StaticPositionBuffers {
  readonly cells: Readonly<Record<string, Float32Array>>;
  readonly edges: Readonly<Record<string, readonly EdgeRecord[]>>;
  readonly entities: Readonly<Record<string, readonly EntityRecord[]>>;
  readonly flags: Readonly<Record<string, boolean>>;
  readonly scalars: Readonly<Record<string, number>>;
}

/**
 * Builds all position-frequency semantic buffers ONCE per `(boardModel, orientation)` so
 * 144 Hz hover/drag updates never rebuild the 64-square arrays or edge streams.
 */
export function buildStaticPositionBuffers(
  boardModel: MinotaurBoardModel,
  orientation: BoardOrientation,
): StaticPositionBuffers {
  const {
    telemetry,
    factIndex,
    kingDangerZones,
    passedPawnRunways,
    colorComplex,
    macroMetrics,
    endgame,
  } = boardModel;
  const friendlySide: SideColor = orientation === 'white' ? 'w' : 'b';
  const signMult = orientation === 'white' ? 1 : -1;

  // Allocate ~30 clean semantic CellBuffers
  const controlNet = new Float32Array(64);
  const controlFriendly = new Float32Array(64);
  const controlEnemy = new Float32Array(64);
  const spaceFriendly = new Float32Array(64);
  const spaceEnemy = new Float32Array(64);
  const outpostFriendly = new Float32Array(64);
  const outpostEnemy = new Float32Array(64);
  const holeW = new Float32Array(64);
  const holeB = new Float32Array(64);
  const holeAny = new Float32Array(64);
  const kingZoneActive = new Float32Array(64);
  const kingZoneSevere = new Float32Array(64);
  const runwayFriendly = new Float32Array(64);
  const runwayEnemy = new Float32Array(64);
  const pawnWeak = new Float32Array(64);
  const pawnFixed = new Float32Array(64);
  const pawnCandidatePassed = new Float32Array(64);

  const complexWeakW = new Float32Array(64);
  const complexWeakB = new Float32Array(64);
  const complexWeakAny = new Float32Array(64);
  const bishopGood = new Float32Array(64);
  const bishopBad = new Float32Array(64);
  const bishopFixedPawns = new Float32Array(64);

  const pieceMateIn1 = new Float32Array(64);
  const pieceHanging = new Float32Array(64);
  const piecePinAbs = new Float32Array(64);
  const piecePinRel = new Float32Array(64);
  const pieceOverloaded = new Float32Array(64);
  const pieceExposed = new Float32Array(64);
  const pieceBoosted = new Float32Array(64);
  const pieceStrike = new Float32Array(64);
  const pieceZeroFlightKing = new Float32Array(64);
  const pieceTrappedRimKnight = new Float32Array(64);
  const pieceConstraints = new Float32Array(64);
  const pieceThreats = new Float32Array(64);
  const pieceAssets = new Float32Array(64);
  const kingShelter = new Float32Array(64);
  const kingHasShelter = new Float32Array(64);

  const endgamePasserClock = new Float32Array(64);
  const endgameHasPasser = new Float32Array(64);
  const endgameUnstoppable = new Float32Array(64);
  const endgameKeySquares = new Float32Array(64);
  const endgameOppositionKing = new Float32Array(64);

  // 1. Square-level terrain & control channels
  for (const sqData of telemetry.squares) {
    const idx = squareToIndex(sqData.sq);
    if (idx < 0) continue;

    const net = sqData.control * signMult;
    controlNet[idx] = net;
    if (net > 0) controlFriendly[idx] = net;
    else if (net < 0) controlEnemy[idx] = -net;

    const terrain = summarizeSquareTerrain(sqData);
    if (terrain.spaceFor[friendlySide]) spaceFriendly[idx] = 1;
    if (terrain.spaceFor[friendlySide === 'w' ? 'b' : 'w']) spaceEnemy[idx] = 1;

    if (terrain.primaryTerrain === 'outpost-w') {
      if (friendlySide === 'w') outpostFriendly[idx] = 1;
      else outpostEnemy[idx] = 1;
    } else if (terrain.primaryTerrain === 'outpost-b') {
      if (friendlySide === 'b') outpostFriendly[idx] = 1;
      else outpostEnemy[idx] = 1;
    }

    if (terrain.holeFor.w) {
      holeW[idx] = 1;
      holeAny[idx] = 1;
    }
    if (terrain.holeFor.b) {
      holeB[idx] = 1;
      holeAny[idx] = 1;
    }
  }

  // 2. Active king danger zones & passed pawn runways
  for (const side of ['w', 'b'] as const) {
    const kz = kingDangerZones[side];
    if (kz.active) {
      for (const sq of kz.squares) {
        setSquare(kingZoneActive, sq, 1);
        if (kz.severity === 2) setSquare(kingZoneSevere, sq, 1);
      }
    }
    const targetRunway = side === friendlySide ? runwayFriendly : runwayEnemy;
    for (const sq of passedPawnRunways[side]) {
      setSquare(targetRunway, sq, 1);
    }

    const pawns = telemetry.sides[side].pawns;
    for (const sq of pawns.isolated) setSquare(pawnWeak, sq, 1);
    for (const sq of pawns.backward) setSquare(pawnWeak, sq, 1);
    for (const sq of pawns.doubled) setSquare(pawnWeak, sq, 1);
    for (const sq of pawns.fixed) setSquare(pawnFixed, sq, 1);
    for (const sq of pawns.candidate_passed) setSquare(pawnCandidatePassed, sq, 1);
  }

  // 3. Color complex weaknesses & bishop quality
  for (const complex of [colorComplex.light, colorComplex.dark]) {
    for (const sq of complex.weakSquares.w) {
      setSquare(complexWeakW, sq, 1);
      setSquare(complexWeakAny, sq, 1);
    }
    for (const sq of complex.weakSquares.b) {
      setSquare(complexWeakB, sq, 1);
      setSquare(complexWeakAny, sq, 1);
    }
  }

  const bishopBySq = new Map(colorComplex.bishops.map((b) => [b.sq, b]));

  for (const bp of colorComplex.bishops) {
    if (bp.quality === 'dominant' || bp.quality === 'good') {
      setSquare(bishopGood, bp.sq, bp.quality === 'dominant' ? 2 : 1);
    } else if (bp.quality === 'bad' || bp.quality === 'restricted') {
      setSquare(bishopBad, bp.sq, bp.quality === 'bad' ? 2 : 1);
      setSquare(bishopFixedPawns, bp.sq, bp.ownFixedPawnsOnColor.length);
    }
  }

  // 4. Piece signals, entities & static tactical edge streams
  const attacks: EdgeRecord[] = [];
  const defenses: EdgeRecord[] = [];
  const xrays: EdgeRecord[] = [];
  const pins: EdgeRecord[] = [];
  const soleDefenders: EdgeRecord[] = [];
  const entities: EntityRecord[] = [];

  const passedPawnSet = new Set(endgame.passedPawns.map((p) => p.sq));
  const zeroFlightKingSquares = new Set(
    boardModel.facts
      .filter((f) => f.id === 'zero_flight_king' && f.subject.kind === 'piece')
      .map((f) => (f.subject.kind === 'piece' ? f.subject.sq : '')),
  );
  const trappedRimKnightSquares = new Set(
    boardModel.facts
      .filter((f) => f.id === 'trapped_rim_knight' && f.subject.kind === 'piece')
      .map((f) => (f.subject.kind === 'piece' ? f.subject.sq : '')),
  );

  for (const piece of telemetry.pieces) {
    const pieceFacts = factIndex.byPiece[piece.sq] ?? [];
    const sig = summarizePieceSignals(piece, pieceFacts);
    const idx = squareToIndex(piece.sq);

    if (idx >= 0) {
      if (sig.hasMateIn1Threat) pieceMateIn1[idx] = 1;
      if (sig.isHanging) pieceHanging[idx] = 1;
      if (sig.isPinnedAbs) piecePinAbs[idx] = 1;
      if (sig.isPinnedRel) piecePinRel[idx] = 1;
      if (sig.isOverloaded) pieceOverloaded[idx] = 1;
      if (sig.isExposed) pieceExposed[idx] = 1;
      if (sig.isBoosted) pieceBoosted[idx] = 1;
      if (sig.hasTacticalStrike) pieceStrike[idx] = 1;
      if (zeroFlightKingSquares.has(piece.sq)) pieceZeroFlightKing[idx] = 1;
      if (trappedRimKnightSquares.has(piece.sq)) pieceTrappedRimKnight[idx] = 1;

      pieceConstraints[idx] = sig.constraintCount;
      pieceThreats[idx] = sig.threatCount;
      pieceAssets[idx] = piece.type === 'K' ? 0 : sig.assetCount;

      if (piece.type === 'K') {
        const kingData = telemetry.sides[piece.color].king;
        kingHasShelter[idx] = 1;
        kingShelter[idx] = kingData.shelter_pips;
      }
    }

    const bp = bishopBySq.get(piece.sq);
    entities.push({
      id: `${piece.color}${piece.type}:${piece.sq}`,
      cell: piece.sq,
      sprite: `${piece.color}${piece.type}` as PieceCode,
      type: piece.type,
      color: piece.color,
      attrs: {
        quality: bp?.quality ?? null,
        isBadBishop: bp ? bp.quality === 'bad' : false,
        isGoodBishop: bp ? bp.quality === 'good' || bp.quality === 'dominant' : false,
        isPassedPawn: passedPawnSet.has(piece.sq),
        isHanging: sig.isHanging,
        hasUrgent: sig.hasMateIn1Threat || sig.isHanging || sig.isPinnedAbs,
      },
    });

    // Edge streams originating from / incident to pieces
    for (const attSq of piece.tactics.attackers) {
      attacks.push({ id: `atk:${attSq}:${piece.sq}`, from: attSq, to: piece.sq });
    }
    for (const defSq of piece.tactics.defenders) {
      defenses.push({ id: `def:${defSq}:${piece.sq}`, from: defSq, to: piece.sq });
    }
    for (const xrSq of piece.tactics.xray_attackers) {
      xrays.push({ id: `xra:${xrSq}:${piece.sq}`, from: xrSq, to: piece.sq, tags: ['attack'] });
    }
    for (const xrdSq of piece.tactics.xray_defenders) {
      xrays.push({ id: `xrd:${xrdSq}:${piece.sq}`, from: xrdSq, to: piece.sq, tags: ['defense'] });
    }
    if (piece.tactics.pin) {
      pins.push({
        id: `pin:${piece.tactics.pin.pinner}:${piece.sq}:${piece.tactics.pin.target}`,
        from: piece.tactics.pin.pinner,
        via: [piece.sq],
        to: piece.tactics.pin.target,
        tags: [piece.tactics.pin.kind],
      });
    }
    for (const depSq of piece.tactics.sole_defender_of) {
      soleDefenders.push({ id: `sole:${piece.sq}:${depSq}`, from: piece.sq, to: depSq });
    }
  }

  // Category A Ray Motifs (from telemetry v0.4.0!)
  const maskedBatteries: EdgeRecord[] = telemetry.tactics.masked_batteries.map((mb, i) => ({
    id: `mb:${mb.slider}:${mb.blocker}:${mb.target}:${i}`,
    from: mb.slider,
    via: [mb.blocker],
    to: mb.target,
    tags: mb.targets_king ? ['king', mb.side] : [mb.side],
  }));

  const skewers: EdgeRecord[] = telemetry.tactics.skewers.map((sk, i) => ({
    id: `sk:${sk.attacker}:${sk.front}:${sk.behind}:${i}`,
    from: sk.attacker,
    via: [sk.front],
    to: sk.behind,
    tags: [sk.side],
  }));

  // 5. Endgame Geometry channels
  for (const pp of endgame.passedPawns) {
    setSquare(endgameHasPasser, pp.sq, 1);
    setSquare(endgamePasserClock, pp.sq, pp.stepsToQueen);
    if (pp.isUnstoppable) {
      setSquare(endgameUnstoppable, pp.sq, 1);
    }
    for (const ksq of pp.keySquares) {
      setSquare(endgameKeySquares, ksq, 1);
    }
  }
  if (endgame.opposition.active && endgame.opposition.holder) {
    const kingSq = telemetry.sides[endgame.opposition.holder].king.sq;
    setSquare(endgameOppositionKing, kingSq, 1);
  }

  return {
    cells: {
      'control.net': controlNet,
      'control.friendly': controlFriendly,
      'control.enemy': controlEnemy,
      'space.friendly': spaceFriendly,
      'space.enemy': spaceEnemy,
      'outpost.friendly': outpostFriendly,
      'outpost.enemy': outpostEnemy,
      'hole.w': holeW,
      'hole.b': holeB,
      'hole.any': holeAny,
      'kingZone.active': kingZoneActive,
      'kingZone.severe': kingZoneSevere,
      'runway.friendly': runwayFriendly,
      'runway.enemy': runwayEnemy,
      'pawn.weak': pawnWeak,
      'pawn.fixed': pawnFixed,
      'pawn.candidatePassed': pawnCandidatePassed,
      'complex.weak.w': complexWeakW,
      'complex.weak.b': complexWeakB,
      'complex.weak.any': complexWeakAny,
      'bishop.good': bishopGood,
      'bishop.bad': bishopBad,
      'bishop.fixedPawns': bishopFixedPawns,
      'piece.mateIn1': pieceMateIn1,
      'piece.hanging': pieceHanging,
      'piece.pinAbs': piecePinAbs,
      'piece.pinRel': piecePinRel,
      'piece.overloaded': pieceOverloaded,
      'piece.exposed': pieceExposed,
      'piece.boosted': pieceBoosted,
      'piece.strike': pieceStrike,
      'piece.zeroFlightKing': pieceZeroFlightKing,
      'piece.trappedRimKnight': pieceTrappedRimKnight,
      'piece.constraints': pieceConstraints,
      'piece.threats': pieceThreats,
      'piece.assets': pieceAssets,
      'king.shelter': kingShelter,
      'king.hasShelter': kingHasShelter,
      'endgame.passerClock': endgamePasserClock,
      'endgame.hasPasser': endgameHasPasser,
      'endgame.unstoppable': endgameUnstoppable,
      'endgame.keySquares': endgameKeySquares,
      'endgame.oppositionKing': endgameOppositionKing,
    },
    edges: {
      attacks,
      defenses,
      xrays,
      pins,
      soleDefenders,
      maskedBatteries,
      skewers,
    },
    entities: {
      'board.pieces': entities,
    },
    flags: {
      'tension.mutual': macroMetrics.tension.bothSidesSevereExposure,
      'endgame.hasOpposition': endgame.opposition.active,
    },
    scalars: {
      phase: telemetry.summary.phase_mg_ratio,
      'eval.1ply': telemetry.summary.total_1ply_cp,
    },
  };
}

export interface BindSceneFrameParams {
  readonly boardModel: MinotaurBoardModel | null;
  readonly staticBuffers: StaticPositionBuffers | null;
  readonly orientation: BoardOrientation;
  readonly hoveredSquare: string | null;
  readonly selectedSquare: string | null;
  readonly dragFrom: string | null;
  readonly dragPreview: MovePreview | null;
  readonly hoveredMaiaMove: MaiaMovePrediction | null;
  readonly showEngineHints: boolean;
  readonly peekGroup: string | null;
  readonly soloPass: string | null;
  readonly highlightMask?: Float32Array | null;
  readonly versions: SceneVersions;
}

const EMPTY_64 = new Float32Array(64);

/**
 * Composes the complete 4-space `SceneMemory` for a single board render frame,
 * combining cached position-frequency buffers with lightweight hover/drag/Maia dynamic channels.
 */
export function ariadneToBuffers(params: BindSceneFrameParams): SceneMemory {
  const {
    boardModel,
    staticBuffers,
    orientation,
    hoveredSquare,
    selectedSquare,
    dragFrom,
    dragPreview,
    hoveredMaiaMove,
    showEngineHints,
    peekGroup,
    soloPass,
    highlightMask,
    versions,
  } = params;

  const hoverPiece =
    boardModel && hoveredSquare ? boardModel.pieceBySq.get(hoveredSquare) : undefined;
  const dragPieceObj = boardModel && dragFrom ? boardModel.pieceBySq.get(dragFrom) : undefined;
  const dragTo = dragFrom && hoveredSquare && hoveredSquare !== dragFrom ? hoveredSquare : null;
  const dragActive = dragFrom !== null;
  const dragLegal = Boolean(dragActive && dragTo && dragPreview?.legal);

  // Dynamic hover buffers (computed only for the active hovered square!)
  const hoverKnightHops =
    !dragActive && hoverPiece?.type === 'N' && hoveredSquare
      ? computeKnightHopGrid(hoveredSquare)
      : EMPTY_64;

  const hoveredBishop =
    !dragActive && hoverPiece?.type === 'B' && hoveredSquare && boardModel
      ? (boardModel.colorComplex.bishops.find((b) => b.sq === hoveredSquare) ?? null)
      : null;

  let hoverBishopClashCells = EMPTY_64;
  let hoverBishopTargetCells = EMPTY_64;
  if (hoveredBishop) {
    if (hoveredBishop.ownFixedPawnsOnColor.length > 0) {
      hoverBishopClashCells = new Float32Array(64);
      for (const sq of hoveredBishop.ownFixedPawnsOnColor) {
        setSquare(hoverBishopClashCells, sq, 1);
      }
    }
    if (hoveredBishop.enemyPawnsOnColor.length > 0) {
      hoverBishopTargetCells = new Float32Array(64);
      for (const sq of hoveredBishop.enemyPawnsOnColor) {
        setSquare(hoverBishopTargetCells, sq, 1);
      }
    }
  }

  const hoveredPasser =
    !dragActive && hoveredSquare && boardModel
      ? (boardModel.endgame.passedPawns.find((p) => p.sq === hoveredSquare) ?? null)
      : null;

  // Dynamic drag buffers
  const dragNewlyHanging = new Float32Array(64);
  const dragDestSee = new Float32Array(64);
  const dragDestMask = new Float32Array(64);
  const dragBrokenDefenses: EdgeRecord[] = [];
  const dragNewAttacks: EdgeRecord[] = [];
  const dragNewDefenses: EdgeRecord[] = [];
  const dragUncoveredLines: EdgeRecord[] = [];

  if (dragLegal && dragPreview && dragTo) {
    setSquare(dragDestMask, dragTo, 1);
    setSquare(dragDestSee, dragTo, dragPreview.dest_see_cp);
    for (const sq of dragPreview.newly_hanging) {
      setSquare(dragNewlyHanging, sq, 1);
    }
    for (const b of dragPreview.broken_defenses) {
      dragBrokenDefenses.push({ id: `brk:${b.from}:${b.to}`, from: b.from, to: b.to });
    }
    for (const a of dragPreview.new_attacks) {
      dragNewAttacks.push({ id: `na:${a.from}:${a.to}`, from: a.from, to: a.to });
    }
    for (const d of dragPreview.new_defenses) {
      dragNewDefenses.push({ id: `nd:${d.from}:${d.to}`, from: d.from, to: d.to });
    }
    for (const u of dragPreview.uncovered_lines) {
      dragUncoveredLines.push({
        id: `unc:${u.slider}:${u.via}:${u.to}`,
        from: u.slider,
        via: [u.via],
        to: u.to,
      });
    }
  }

  // Dynamic empty-square hover attacker edges (when hovering an empty square)
  const hoverSquareAttacks: EdgeRecord[] = [];
  if (!dragActive && hoveredSquare && boardModel && !hoverPiece) {
    const sqData = boardModel.squareBySq.get(hoveredSquare);
    if (sqData) {
      for (const att of sqData.attackers.w) {
        hoverSquareAttacks.push({
          id: `hsq-w:${att}:${hoveredSquare}`,
          from: att,
          to: hoveredSquare,
          tags: ['w'],
        });
      }
      for (const att of sqData.attackers.b) {
        hoverSquareAttacks.push({
          id: `hsq-b:${att}:${hoveredSquare}`,
          from: att,
          to: hoveredSquare,
          tags: ['b'],
        });
      }
    }
  }

  const maiaMoves: EdgeRecord[] =
    showEngineHints && hoveredMaiaMove
      ? [
          {
            id: `maia:${hoveredMaiaMove.uci}`,
            from: hoveredMaiaMove.from,
            to: hoveredMaiaMove.to,
            weight: hoveredMaiaMove.probability,
            label: `${(hoveredMaiaMove.probability * 100).toFixed(1)}%`,
          },
        ]
      : [];

  return {
    uniforms: {
      orientation,
      hoverCell: hoveredSquare,
      selectCell: selectedSquare,
      dragFrom,
      dragTo,
      dragActive,
      dragLegal,
      dragPiece: dragPieceObj ? (`${dragPieceObj.color}${dragPieceObj.type}` as PieceCode) : null,
      hoverPieceType: hoverPiece?.type ?? null,
      hoverPieceColor: hoverPiece?.color ?? null,
      peekGroup,
      soloPass,
      scalars: {
        ...(staticBuffers?.scalars ?? {}),
        'drag.destSeeCp': dragPreview?.legal ? dragPreview.dest_see_cp : 0,
      },
      flags: {
        ...(staticBuffers?.flags ?? {}),
        'hover.hasPiece': Boolean(hoverPiece),
        'hover.isEmpty': Boolean(hoveredSquare && !hoverPiece),
        'hover.isPassedPawn': Boolean(hoveredPasser),
        'hover.enemyKingInSquare': Boolean(hoveredPasser?.ruleOfSquare.enemyKingInSquare),
        'drag.destSeeNeg': Boolean(dragLegal && dragPreview && dragPreview.dest_see_cp < 0),
        'hover.maiaActive': maiaMoves.length > 0,
        'external.highlightActive': Boolean(highlightMask),
      },
      strings: {
        'hover.piece.type': hoverPiece?.type ?? null,
        'hover.piece.color': hoverPiece?.color ?? null,
      },
      cells: {
        'hover.ruleOfSquareFrom': hoveredPasser?.ruleOfSquare.from ?? null,
        'hover.ruleOfSquareTo': hoveredPasser?.ruleOfSquare.to ?? null,
      },
    },
    cells: {
      ...(staticBuffers?.cells ?? {}),
      'hover.knightHops': hoverKnightHops,
      'hover.bishopClashCells': hoverBishopClashCells,
      'hover.bishopTargetCells': hoverBishopTargetCells,
      'drag.newlyHanging': dragNewlyHanging,
      'drag.destSee': dragDestSee,
      'drag.destMask': dragDestMask,
      'external.highlight': highlightMask ?? EMPTY_64,
    },
    edges: {
      ...(staticBuffers?.edges ?? {}),
      'hover.squareAttacks': hoverSquareAttacks,
      'drag.brokenDefenses': dragBrokenDefenses,
      'drag.newAttacks': dragNewAttacks,
      'drag.newDefenses': dragNewDefenses,
      'drag.uncoveredLines': dragUncoveredLines,
      'hover.maiaMoves': maiaMoves,
    },
    entities: staticBuffers?.entities ?? { 'board.pieces': [] },
    versions,
  };
}
