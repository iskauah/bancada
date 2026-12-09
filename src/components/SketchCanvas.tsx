import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Eraser, PenTool, RotateCcw, Trash2 } from 'lucide-react';

export interface SketchCanvasProps {
  initialDataUrl?: string;
  onChange: (dataUrl: string | undefined) => void;
  exerciseKey: string;
}

type ToolMode = 'pen' | 'eraser';

interface InkColor {
  id: string;
  label: string;
  hex: string;
}

const INK_COLORS: InkColor[] = [
  { id: 'ink', label: 'Caneta preta', hex: '#1C1B18' },
  { id: 'blue', label: 'Caneta azul', hex: '#1F4B7A' },
  { id: 'red', label: 'Caneta vermelha', hex: '#9C3535' },
];

export function SketchCanvas({
  initialDataUrl,
  onChange,
  exerciseKey,
}: SketchCanvasProps) {
  const [tool, setTool] = useState<ToolMode>('pen');
  const [inkHex, setInkHex] = useState<string>(INK_COLORS[0].hex);
  const [canUndo, setCanUndo] = useState(false);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const drawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const historyRef = useRef<ImageData[]>([]);
  const loadedKeyRef = useRef<string | null>(null);

  const exportSnapshot = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    onChange(canvas.toDataURL('image/png'));
  }, [onChange]);

  // Size canvas cleanly to its container and restore saved exercise sketch
  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(360, wrap.clientWidth);
    const height = Math.max(360, wrap.clientHeight);

    if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
      // Preserve existing drawing if resizing on same exercise
      let prevDataUrl: string | null = null;
      if (loadedKeyRef.current === exerciseKey && canvas.width > 0 && canvas.height > 0) {
        prevDataUrl = canvas.toDataURL('image/png');
      }

      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        const src = prevDataUrl ?? initialDataUrl;
        if (src) {
          const img = new Image();
          img.onload = () => {
            ctx.clearRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
          };
          img.src = src;
        }
      }
    }

    if (loadedKeyRef.current !== exerciseKey) {
      loadedKeyRef.current = exerciseKey;
      historyRef.current = [];
      setCanUndo(false);
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (ctx) {
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, width, height);
        if (initialDataUrl) {
          const img = new Image();
          img.onload = () => {
            ctx.clearRect(0, 0, width, height);
            ctx.drawImage(img, 0, 0, width, height);
          };
          img.src = initialDataUrl;
        }
      }
    }
  }, [exerciseKey, initialDataUrl]);

  const pushHistory = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;
    try {
      const snap = ctx.getImageData(0, 0, canvas.width, canvas.height);
      historyRef.current = [...historyRef.current.slice(-24), snap];
      setCanUndo(true);
    } catch {
      // ignore
    }
  };

  const handleUndo = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx || historyRef.current.length === 0) return;
    const previous = historyRef.current[historyRef.current.length - 1];
    historyRef.current = historyRef.current.slice(0, -1);
    ctx.putImageData(previous, 0, 0);
    setCanUndo(historyRef.current.length > 0);
    exportSnapshot();
  }, [exportSnapshot]);

  const handleClear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d', { willReadFrequently: true });
    if (!canvas || !ctx) return;
    pushHistory();
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.restore();
    onChange(undefined);
  };

  // Support Ctrl+Z undo inside sketchpad
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) {
        const tag = (e.target as HTMLElement | null)?.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA') return;
        e.preventDefault();
        handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo]);

  const getLocalPoint = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: e.clientX - rect.left,
      y: e.clientY - rect.top,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    pushHistory();
    drawingRef.current = true;
    const pt = getLocalPoint(e);
    lastPointRef.current = pt;

    const ctx = canvasRef.current?.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.lineWidth = 18;
    } else {
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = inkHex;
      ctx.lineWidth = 2.1;
    }
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
    ctx.stroke();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current || !lastPointRef.current) return;
    const pt = getLocalPoint(e);
    const ctx = canvasRef.current?.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.beginPath();
    ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    lastPointRef.current = pt;
  };

  const handlePointerUp = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    lastPointRef.current = null;
    exportSnapshot();
  };

  return (
    <div className="flex h-full flex-col bg-[#FFFDF9]" data-testid="sketch-canvas-container">
      {/* Minimal ink & eraser toolbar */}
      <div className="flex items-center justify-between gap-2 border-b border-[#EFEAE0] px-4 py-1.5 text-xs">
        <div className="flex items-center gap-1.5">
          {INK_COLORS.map((c) => {
            const active = tool === 'pen' && inkHex === c.hex;
            return (
              <button
                key={c.id}
                type="button"
                aria-label={c.label}
                aria-pressed={active}
                onClick={() => {
                  setTool('pen');
                  setInkHex(c.hex);
                }}
                className={`flex h-7 w-7 items-center justify-center rounded border transition-colors ${
                  active
                    ? 'border-[#1C1B18] bg-[#F7F4EE]'
                    : 'border-transparent hover:border-[#E5DFD3]'
                }`}
              >
                <span
                  className="h-3.5 w-3.5 rounded-full"
                  style={{ backgroundColor: c.hex }}
                />
              </button>
            );
          })}

          <span aria-hidden="true" className="mx-1 text-[#D4CCB9]">
            |
          </span>

          <button
            type="button"
            onClick={() => setTool(tool === 'eraser' ? 'pen' : 'eraser')}
            aria-pressed={tool === 'eraser'}
            className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs transition-colors ${
              tool === 'eraser'
                ? 'border-[#1C1B18] bg-[#1C1B18] text-[#FFFDF9]'
                : 'border-[#E5DFD3] bg-[#FFFDF9] text-[#1C1B18] hover:bg-[#F7F4EE]'
            }`}
          >
            {tool === 'eraser' ? (
              <>
                <PenTool className="h-3.5 w-3.5" />
                Caneta
              </>
            ) : (
              <>
                <Eraser className="h-3.5 w-3.5" />
                Borracha
              </>
            )}
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleUndo}
            disabled={!canUndo}
            className="inline-flex items-center gap-1 rounded border border-[#E5DFD3] bg-[#FFFDF9] px-2.5 py-1 text-xs text-[#1C1B18] transition-colors hover:bg-[#F7F4EE] disabled:opacity-35"
          >
            <RotateCcw className="h-3 w-3" />
            Desfazer
          </button>
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 rounded border border-transparent px-2 py-1 text-xs text-[#646057] transition-colors hover:text-[#A63A3A]"
          >
            <Trash2 className="h-3 w-3" />
            Limpar
          </button>
        </div>
      </div>

      {/* Subtle architectural paper grid surface */}
      <div
        ref={wrapRef}
        className="relative flex-1 overflow-hidden"
        style={{
          backgroundColor: '#FFFDF9',
          backgroundImage:
            'linear-gradient(to right, #EDE8DC 1px, transparent 1px), linear-gradient(to bottom, #EDE8DC 1px, transparent 1px)',
          backgroundSize: '24px 24px',
        }}
      >
        <canvas
          ref={canvasRef}
          data-testid="sketch-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`block h-full w-full touch-none ${
            tool === 'eraser' ? 'cursor-cell' : 'cursor-crosshair'
          }`}
        />
      </div>
    </div>
  );
}
