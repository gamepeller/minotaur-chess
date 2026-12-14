import { memo, useEffect, useRef } from 'react';
import { type PieceColor, partsToPieceCode } from '../board/fenPlacement';
import { type CustomPieceMap, type PieceSetId, PieceSprite } from '../board/pieceSets';

export type PromotionChoice = 'q' | 'r' | 'b' | 'n';

const PROMOTION_ORDER: readonly {
  readonly choice: PromotionChoice;
  readonly letter: 'Q' | 'R' | 'B' | 'N';
  readonly label: string;
}[] = [
  { choice: 'q', letter: 'Q', label: 'Queen' },
  { choice: 'r', letter: 'R', label: 'Rook' },
  { choice: 'b', letter: 'B', label: 'Bishop' },
  { choice: 'n', letter: 'N', label: 'Knight' },
] as const;

export interface PiecePickerProps {
  color: PieceColor;
  pieceSet?: PieceSetId;
  customPieces?: CustomPieceMap;
  onSelect: (choice: PromotionChoice) => void;
  onCancel?: () => void;
  orientation?: 'horizontal' | 'vertical';
}

/**
 * Generic zero-semantic chess promotion piece chooser (`Q / R / B / N`),
 * rendered with the active built-in permissive SVG piece set (`chessnut` or `spatial`).
 */
export const PiecePicker = memo(function PiecePicker({
  color,
  pieceSet = 'chessnut',
  customPieces,
  onSelect,
  onCancel,
  orientation = 'horizontal',
}: PiecePickerProps) {
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
  }, []);

  return (
    <div
      ref={dialogRef}
      role="dialog"
      tabIndex={-1}
      aria-label="Choose promotion piece"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerMove={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onCancel?.();
        }
      }}
      className={`inline-flex gap-1 rounded-lg border border-neutral-600/90 bg-[#17171c]/95 p-1.5 shadow-2xl backdrop-blur-sm focus:outline-none ${
        orientation === 'vertical' ? 'flex-col' : 'flex-row items-center'
      }`}
    >
      {PROMOTION_ORDER.map((item) => {
        const code = partsToPieceCode(color, item.letter);
        return (
          <button
            key={item.choice}
            type="button"
            title={`Promote to ${item.label}`}
            aria-label={`Promote to ${item.label}`}
            onClick={() => onSelect(item.choice)}
            className="flex h-11 w-11 cursor-pointer items-center justify-center rounded-md border border-neutral-700/80 bg-neutral-800/85 p-1 transition-colors hover:border-sky-400/80 hover:bg-sky-950/70 focus-visible:outline-2 focus-visible:outline-sky-400"
          >
            <PieceSprite code={code} pieceSet={pieceSet} customPieces={customPieces} />
          </button>
        );
      })}
      {onCancel && (
        <button
          type="button"
          onClick={onCancel}
          aria-label="Cancel promotion"
          title="Cancel promotion (Esc)"
          className="ml-0.5 rounded px-1.5 py-1 text-xs font-medium text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100"
        >
          ×
        </button>
      )}
    </div>
  );
});
