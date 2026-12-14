import type { ReactNode } from 'react';
import { ALL_PIECE_CODES, type PieceCode } from '../fenPlacement';
import { CHESSNUT_SVG_MARKUP } from './chessnut';
import { SPATIAL_SVG_MARKUP } from './spatial';

export type PieceSetId = 'chessnut' | 'spatial';

export interface PieceSetMeta {
  id: PieceSetId;
  label: string;
  author: string;
  license: string;
}

export const PIECE_SET_LIST: readonly PieceSetMeta[] = [
  {
    id: 'chessnut',
    label: 'Chessnut',
    author: 'Alexis Luengas',
    license: 'Apache-2.0',
  },
  {
    id: 'spatial',
    label: 'Spatial',
    author: 'Maurizio Monge',
    license: 'MIT',
  },
] as const;

export type CustomPieceMap = Partial<Record<PieceCode, ReactNode | string>>;

function encodeSvgDataUri(svg: string): string {
  // Compact percent-encoding preserving crisp SVG isolation with zero DOM ID collisions.
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function buildDataUriMap(
  markup: Readonly<Record<PieceCode, string>>,
): Readonly<Record<PieceCode, string>> {
  const out = {} as Record<PieceCode, string>;
  for (const code of ALL_PIECE_CODES) {
    out[code] = encodeSvgDataUri(markup[code]);
  }
  return out;
}

const PIECE_SET_DATA_URIS: Readonly<Record<PieceSetId, Readonly<Record<PieceCode, string>>>> = {
  chessnut: buildDataUriMap(CHESSNUT_SVG_MARKUP),
  spatial: buildDataUriMap(SPATIAL_SVG_MARKUP),
};

const PIECE_SET_MARKUP: Readonly<Record<PieceSetId, Readonly<Record<PieceCode, string>>>> = {
  chessnut: CHESSNUT_SVG_MARKUP,
  spatial: SPATIAL_SVG_MARKUP,
};

export function isPieceSetId(value: unknown): value is PieceSetId {
  return value === 'chessnut' || value === 'spatial';
}

export function getPieceSvgMarkup(pieceSet: PieceSetId, code: PieceCode): string {
  return PIECE_SET_MARKUP[pieceSet][code];
}

export function getPieceDataUri(pieceSet: PieceSetId, code: PieceCode): string {
  return PIECE_SET_DATA_URIS[pieceSet][code];
}

export interface PieceSpriteProps {
  code: PieceCode;
  pieceSet?: PieceSetId;
  customPieces?: CustomPieceMap;
  className?: string;
  alt?: string;
}

/**
 * Renders a crisp hardware-compositable chess piece sprite from the selected built-in permissive
 * SVG set (`chessnut` Apache-2.0 or `spatial` MIT) or a caller-provided custom piece override.
 */
export function PieceSprite({
  code,
  pieceSet = 'chessnut',
  customPieces,
  className = 'h-full w-full select-none pointer-events-none',
  alt = '',
}: PieceSpriteProps) {
  const custom = customPieces?.[code];
  if (custom !== undefined) {
    if (typeof custom === 'string') {
      return (
        <img src={custom} alt={alt} draggable={false} decoding="async" className={className} />
      );
    }
    return <span className={`inline-flex items-center justify-center ${className}`}>{custom}</span>;
  }

  return (
    <img
      src={getPieceDataUri(pieceSet, code)}
      alt={alt}
      draggable={false}
      decoding="async"
      className={className}
    />
  );
}
