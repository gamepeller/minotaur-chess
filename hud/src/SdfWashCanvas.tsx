import { memo, useEffect, useRef } from 'react';
import type { SdfWashTexture } from './sdfWash';

export interface SdfWashCanvasProps {
  texture: SdfWashTexture | null;
  className?: string;
}

/**
 * Renders a precomputed RGBA SDF wash texture directly onto a single `<canvas>` via
 * `putImageData`, avoiding synchronous PNG encoding (`toDataURL`) and 64× CSS base64
 * decoding on every position update.
 */
export const SdfWashCanvas = memo(function SdfWashCanvas({
  texture,
  className = 'pointer-events-none absolute inset-0 h-full w-full',
}: SdfWashCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !texture) return;

    if (canvas.width !== texture.size) {
      canvas.width = texture.size;
    }
    if (canvas.height !== texture.size) {
      canvas.height = texture.size;
    }

    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas.getContext('2d');
    } catch {
      ctx = null;
    }
    if (!ctx) return;

    const imageData = ctx.createImageData(texture.size, texture.size);
    imageData.data.set(texture.rgba);
    ctx.putImageData(imageData, 0, 0);
  }, [texture]);

  if (!texture) {
    return null;
  }

  return (
    <canvas
      ref={canvasRef}
      width={texture.size}
      height={texture.size}
      className={className}
    />
  );
});
