import type { EngineLoadStatus, MaiaMovePrediction } from '../engines/engineTypes';

export interface MaiaAutoReplyCheck {
  autoMoveEnabled: boolean;
  pendingReplyFen: string | null;
  currentFen: string;
  predictionsFen: string | null;
  isGameOver: boolean;
  maiaStatus: EngineLoadStatus;
  movesCount: number;
}

export function shouldTriggerMaiaAutoReply({
  autoMoveEnabled,
  pendingReplyFen,
  currentFen,
  predictionsFen,
  isGameOver,
  maiaStatus,
  movesCount,
}: MaiaAutoReplyCheck): boolean {
  return (
    autoMoveEnabled &&
    !isGameOver &&
    maiaStatus === 'ready' &&
    pendingReplyFen !== null &&
    pendingReplyFen === currentFen &&
    predictionsFen === currentFen &&
    movesCount > 0
  );
}

export function pickMaiaAutoReplyMove(
  moves: readonly MaiaMovePrediction[],
): MaiaMovePrediction | null {
  return moves.length > 0 ? moves[0] : null;
}
