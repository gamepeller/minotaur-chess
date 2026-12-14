import { memo, type ReactNode } from 'react';
import {
  type BoardOrientation,
  indexToSquare,
  squareToVisualGrid,
} from '../../board/boardGeometry';
import type { AnimationKind, CompositedTokenSprite, TokenAnchor } from '../ir';

export type TokenIconRegistry = Readonly<Record<string, ReactNode>>;

export interface TokenOverlayLayerProps {
  orientation: BoardOrientation;
  tokens: readonly CompositedTokenSprite[];
  iconRegistry?: TokenIconRegistry;
}

function animClass(anim: AnimationKind): string {
  switch (anim) {
    case 'pulse':
      return 'minotaur-hud-anim-pulse';
    case 'fade-in':
      return 'minotaur-hud-anim-fade-in';
    default:
      return '';
  }
}

function BuiltinTokenGlyph({ name }: { name: string }) {
  switch (name) {
    case 'lock':
      return (
        <svg
          viewBox="0 0 12 12"
          className="h-2.5 w-2.5 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          aria-hidden="true"
        >
          <rect x="2.5" y="5.5" width="7" height="5" rx="1" />
          <path d="M4 5.5V4a2 2 0 1 1 4 0v1.5" />
        </svg>
      );
    case 'sword':
      return (
        <svg
          viewBox="0 0 12 12"
          className="h-2.5 w-2.5 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M9.5 2.5 4 8" />
          <path d="M7.5 2.5h2v2" />
          <path d="M3 7l2 2" />
          <path d="M2.5 9.5 4 8" />
        </svg>
      );
    case 'shield':
      return (
        <svg
          viewBox="0 0 12 12"
          className="h-2.5 w-2.5 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.4}
          aria-hidden="true"
        >
          <path d="M6 1.5 2.5 3v3c0 2.1 1.5 3.7 3.5 4.5 2-.8 3.5-2.4 3.5-4.5V3L6 1.5Z" />
        </svg>
      );
    case 'star':
      return (
        <svg
          viewBox="0 0 12 12"
          className="h-2.5 w-2.5 shrink-0"
          fill="currentColor"
          aria-hidden="true"
        >
          <path d="M6 1.2 7.4 4.2l3.3.4-2.4 2.2.6 3.3L6 8.5 3.1 10.1l.6-3.3-2.4-2.2 3.3-.4Z" />
        </svg>
      );
    case 'bishop':
      return (
        <svg
          viewBox="0 0 12 12"
          className="h-2.5 w-2.5 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.4}
          aria-hidden="true"
        >
          <circle cx="6" cy="2.3" r="1" fill="currentColor" stroke="none" />
          <path d="M6 3.5c-1.8 1.2-2.5 2.7-2 4.3h4c.5-1.6-.2-3.1-2-4.3Z" />
          <path d="M3.5 10h5" strokeLinecap="round" />
        </svg>
      );
    case 'alert':
      return (
        <svg
          viewBox="0 0 12 12"
          className="h-2.5 w-2.5 shrink-0"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinecap="round"
          aria-hidden="true"
        >
          <path d="M6 2.5v4.2" />
          <circle cx="6" cy="9.2" r="0.8" fill="currentColor" stroke="none" />
        </svg>
      );
    default:
      return null;
  }
}

function anchorPositionStyle(anchor: TokenAnchor, stackIndex: number): React.CSSProperties {
  const stackShift = stackIndex * 16;
  switch (anchor) {
    case 'nw':
      return { top: `${3 + stackShift}%`, left: '3%' };
    case 'n':
      return { top: `${3 + stackShift}%`, left: '50%', transform: 'translateX(-50%)' };
    case 'ne':
      return { top: `${3 + stackShift}%`, right: '3%' };
    case 'se':
      return { bottom: `${3 + stackShift}%`, right: '3%' };
    case 's':
      return { bottom: `${3 + stackShift}%`, left: '50%', transform: 'translateX(-50%)' };
    case 'sw':
      return { bottom: `${3 + stackShift}%`, left: '3%' };
    case 'center':
      return {
        top: '50%',
        left: '50%',
        transform: `translate(-50%, calc(-50% + ${stackShift}px))`,
      };
  }
}

/**
 * Z4_TOKEN renderer: presents 7-anchor slot-arbitrated badges, pips, dots, and pills
 * cleanly above pieces using pure percent positioning (zero 64-square DOM scaffolding!).
 */
export const TokenOverlayLayer = memo(function TokenOverlayLayer({
  orientation,
  tokens,
  iconRegistry,
}: TokenOverlayLayerProps) {
  if (tokens.length === 0) return null;

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {tokens.map((tok) => {
        const g = squareToVisualGrid(indexToSquare(tok.cellIndex), orientation);
        if (!g) return null;
        const cls = animClass(tok.animation);

        return (
          <div
            key={tok.id}
            style={{
              position: 'absolute',
              left: `${g.col * 12.5}%`,
              top: `${g.row * 12.5}%`,
              width: '12.5%',
              height: '12.5%',
              opacity: tok.opacity,
            }}
          >
            <div
              className={`absolute ${cls}`}
              style={anchorPositionStyle(tok.resolvedAnchor, tok.stackIndex)}
            >
              {tok.shape === 'dot' ? (
                <span
                  className="block rounded-full shadow-xs"
                  style={{
                    width: `${tok.dotRadius ?? 14}px`,
                    height: `${tok.dotRadius ?? 14}px`,
                    backgroundColor: tok.bg ?? 'rgba(15, 23, 42, 0.34)',
                    border: tok.border ? `1.5px solid ${tok.border}` : undefined,
                  }}
                />
              ) : tok.shape === 'pips' ? (
                <div
                  className="flex items-center gap-[2px] rounded px-1 py-[2px] shadow-xs"
                  style={{
                    backgroundColor: tok.bg ?? 'rgba(15, 15, 20, 0.85)',
                    border: tok.border
                      ? `1px solid ${tok.border}`
                      : '1px solid rgba(255,255,255,0.14)',
                  }}
                >
                  {Array.from({ length: tok.pipsTotal ?? 3 }, (_, idx) => {
                    const filled = idx < (tok.pipsFilled ?? 0);
                    return (
                      <span
                        key={idx}
                        className="block h-[5px] w-[5px] rounded-[1px]"
                        style={{
                          backgroundColor: filled
                            ? (tok.pipsColor ?? '#34d399')
                            : (tok.pipsEmptyColor ?? 'rgba(115, 115, 115, 0.45)'),
                        }}
                      />
                    );
                  })}
                  {tok.text && (
                    <span
                      className="ml-0.5 font-mono text-[8px] font-bold leading-none tabular-nums"
                      style={{ color: tok.fg ?? '#fca5a5' }}
                    >
                      {tok.text}
                    </span>
                  )}
                </div>
              ) : tok.shape === 'pill' ? (
                <span
                  className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-full px-1.5 py-[2px] font-mono text-[9px] font-bold leading-none tabular-nums shadow"
                  style={{
                    backgroundColor: tok.bg ?? 'rgba(15, 23, 42, 0.90)',
                    color: tok.fg ?? '#f8fafc',
                    border: tok.border
                      ? `1px solid ${tok.border}`
                      : '1px solid rgba(255,255,255,0.18)',
                  }}
                >
                  {tok.icon && (iconRegistry?.[tok.icon] ?? <BuiltinTokenGlyph name={tok.icon} />)}
                  {tok.text}
                </span>
              ) : (
                <span
                  className="inline-flex items-center gap-0.5 whitespace-nowrap rounded px-1 py-[2px] font-mono text-[9px] font-bold leading-none tabular-nums shadow"
                  style={{
                    backgroundColor: tok.bg ?? 'rgba(23, 23, 28, 0.92)',
                    color: tok.fg ?? '#f5f5f5',
                    border: tok.border
                      ? `1px solid ${tok.border}`
                      : '1px solid rgba(255,255,255,0.18)',
                  }}
                >
                  {tok.icon && (iconRegistry?.[tok.icon] ?? <BuiltinTokenGlyph name={tok.icon} />)}
                  {tok.text && <span>{tok.text}</span>}
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
});
