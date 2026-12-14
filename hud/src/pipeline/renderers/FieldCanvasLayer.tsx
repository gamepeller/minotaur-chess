import { memo, useEffect, useRef } from 'react';

export interface FieldCanvasLayerProps {
  raster: {
    readonly width: number;
    readonly height: number;
    readonly rgba: Uint8ClampedArray;
  } | null;
}

/**
 * Z0_FIELD renderer: single board-wide `<canvas>` presenting the composited
 * `Uint8ClampedArray` raster field with hardware bilinear upscaling.
 */
export const FieldCanvasLayer = memo(function FieldCanvasLayer({ raster }: FieldCanvasLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!raster) {
      const ctx = canvas.getContext('2d');
      ctx?.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    if (canvas.width !== raster.width || canvas.height !== raster.height) {
      canvas.width = raster.width;
      canvas.height = raster.height;
    }

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const imageData = ctx.createImageData(raster.width, raster.height);
    imageData.data.set(raster.rgba);
    ctx.putImageData(imageData, 0, 0);
  }, [raster]);

  if (!raster) return null;

  return (
    <canvas
      ref={canvasRef}
      width={raster.width}
      height={raster.height}
      className="pointer-events-none absolute inset-0 h-full w-full"
    />
  );
});
