import React, { useMemo, useState } from 'react';
import { ImagePlus, Trash2, X } from 'lucide-react';
import { parseMathText } from '../lib/katexRender';

export interface WorksheetTextProps {
  value: string;
  onChange: (next: string) => void;
  pastedImages: string[];
  onPastedImagesChange: (next: string[]) => void;
  exerciseLabel: string;
}

/**
 * Compresses a pasted notebook photo onto an offscreen canvas so ./data/bancada.json stays lightweight.
 */
function compressImageBlob(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler imagem colada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Imagem inválida.'));
      img.onload = () => {
        const maxDim = 1280;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result));
          return;
        }
        ctx.fillStyle = '#FFFDF9';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(blob);
  });
}

export function WorksheetText({
  value,
  onChange,
  pastedImages,
  onPastedImagesChange,
  exerciseLabel,
}: WorksheetTextProps) {
  const [viewMode, setViewMode] = useState<'split' | 'write' | 'preview'>('split');
  const [zoomedImage, setZoomedImage] = useState<string | null>(null);
  const [pasteFeedback, setPasteFeedback] = useState<string | null>(null);

  const hasMath = useMemo(() => /\$[^$\n]+\$|\$\$[\s\S]+?\$\$|`[^`\n]+`/.test(value), [value]);
  const segments = useMemo(() => parseMathText(value), [value]);

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items ?? []);
    const imageItem = items.find((item) => item.type.startsWith('image/'));
    if (!imageItem) return;

    const blob = imageItem.getAsFile();
    if (!blob) return;

    e.preventDefault();
    try {
      const dataUrl = await compressImageBlob(blob);
      onPastedImagesChange([...pastedImages, dataUrl]);
      setPasteFeedback('Foto do caderno anexada');
      window.setTimeout(() => setPasteFeedback(null), 2000);
    } catch {
      setPasteFeedback('Não foi possível colar a imagem.');
      window.setTimeout(() => setPasteFeedback(null), 2400);
    }
  };

  const handleFilePick = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressImageBlob(file);
      onPastedImagesChange([...pastedImages, dataUrl]);
    } catch {
      // ignore invalid file
    }
    e.target.value = '';
  };

  const removeImage = (idx: number) => {
    onPastedImagesChange(pastedImages.filter((_, i) => i !== idx));
  };

  const showPreview =
    viewMode === 'preview' || (viewMode === 'split' && (hasMath || value.trim().length > 0));

  return (
    <div className="flex h-full flex-col bg-[#FFFDF9]">
      {/* Subtle worksheet formatting strip */}
      <div className="flex items-center justify-between gap-2 border-b border-[#EFEAE0] px-4 py-1.5 text-[11px] text-[#646057]">
        <div className="flex items-center gap-2">
          <span className="font-mono">$x^2$</span>
          <span aria-hidden="true">·</span>
          <span className="font-mono">$$ \int $$</span>
          <span aria-hidden="true">·</span>
          <span>Ctrl+V para foto do caderno</span>
          {pasteFeedback && (
            <span className="ml-1 font-medium text-[#3F6A4B]">· {pasteFeedback}</span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label className="inline-flex cursor-pointer items-center gap-1 text-[#646057] transition-colors hover:text-[#1C1B18]">
            <ImagePlus className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Anexar foto</span>
            <input
              type="file"
              accept="image/*"
              onChange={(e) => void handleFilePick(e)}
              className="sr-only"
            />
          </label>

          <span aria-hidden="true" className="text-[#D4CCB9]">
            |
          </span>

          <div className="flex items-center gap-0.5" role="group" aria-label="Modo de visualização da folha">
            {(
              [
                ['write', 'Escrever'],
                ['split', 'Dividido'],
                ['preview', 'Pré-ver'],
              ] as const
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
                className={`rounded px-1.5 py-0.5 transition-colors ${
                  viewMode === mode
                    ? 'bg-[#EFEAE0] font-medium text-[#1C1B18]'
                    : 'text-[#646057] hover:text-[#1C1B18]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main writing & KaTeX preview area */}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        {viewMode !== 'preview' && (
          <div className={`min-h-0 ${showPreview ? 'flex-1 border-b border-[#EFEAE0]' : 'flex-1'}`}>
            <textarea
              aria-label={`Folha de trabalho para ${exerciseLabel}`}
              value={value}
              onChange={(e) => onChange(e.target.value)}
              onPaste={(e) => void handlePaste(e)}
              placeholder={`Resolve ${exerciseLabel} aqui…\n\nPodes escrever fórmulas KaTeX como $200 \\times 25{,}00$ ou em bloco:\n$$\\int x^2 \\, dx = \\frac{x^3}{3} + C$$\n\nOu usa Ctrl+V para colar uma fotografia da resolução no caderno.`}
              spellCheck={false}
              className="h-full w-full resize-none bg-[#FFFDF9] px-5 py-4 font-mono text-[13px] leading-relaxed text-[#1C1B18] placeholder:font-sans placeholder:text-[#9C968B] focus:outline-none"
            />
          </div>
        )}

        {showPreview && (
          <div
            data-testid="katex-preview"
            className={`min-h-0 overflow-y-auto bg-[#FBF9F4] px-5 py-4 ${
              viewMode === 'preview' ? 'flex-1' : 'max-h-[44%] min-h-[120px]'
            }`}
          >
            <p className="mb-2 text-[11px] font-medium text-[#646057]">
              Pré-visualização (KaTeX)
            </p>
            {value.trim() ? (
              <div className="whitespace-pre-wrap text-[15px] leading-relaxed text-[#1C1B18]">
                {segments.map((seg, idx) => {
                  if (seg.type === 'text') {
                    return <React.Fragment key={idx}>{seg.value}</React.Fragment>;
                  }
                  if (seg.type === 'code') {
                    return (
                      <code
                        key={idx}
                        className="rounded bg-[#EFEAE0] px-1.5 py-0.5 font-mono text-[13px] text-[#1C1B18]"
                      >
                        {seg.value}
                      </code>
                    );
                  }
                  if (seg.type === 'inline-math') {
                    return (
                      <span
                        key={idx}
                        dangerouslySetInnerHTML={{ __html: seg.html }}
                      />
                    );
                  }
                  return (
                    <div
                      key={idx}
                      className="my-2 overflow-x-auto"
                      dangerouslySetInnerHTML={{ __html: seg.html }}
                    />
                  );
                })}
              </div>
            ) : (
              <p className="text-xs italic text-[#8E897E]">
                As fórmulas em $...$ e $$...$$ aparecem aqui renderizadas.
              </p>
            )}
          </div>
        )}

        {/* Attached notebook photos */}
        {pastedImages.length > 0 && (
          <div className="border-t border-[#E5DFD3] bg-[#F7F4EE] px-4 py-2.5">
            <p className="mb-2 text-[11px] text-[#646057]">
              Fotos do caderno ({pastedImages.length})
            </p>
            <div className="flex flex-wrap gap-2.5">
              {pastedImages.map((src, idx) => (
                <div
                  key={idx}
                  className="group relative border border-[#E5DFD3] bg-[#FFFDF9] p-1"
                >
                  <button
                    type="button"
                    onClick={() => setZoomedImage(src)}
                    aria-label={`Ampliar foto do caderno ${idx + 1}`}
                    className="block"
                  >
                    <img
                      src={src}
                      alt={`Resolução em papel ${idx + 1}`}
                      className="h-16 w-24 object-cover"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeImage(idx)}
                    aria-label={`Remover foto ${idx + 1}`}
                    className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-[#E5DFD3] bg-[#FFFDF9] text-[#646057] hover:text-[#A63A3A]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Lightbox for pasted paper photo */}
      {zoomedImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Foto ampliada do caderno"
          onClick={() => setZoomedImage(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1B18]/70 p-6"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative max-h-[90vh] max-w-[90vw] border border-[#E5DFD3] bg-[#FFFDF9] p-2"
          >
            <button
              type="button"
              onClick={() => setZoomedImage(null)}
              aria-label="Fechar foto ampliada"
              className="absolute right-3 top-3 flex h-8 w-8 items-center justify-center border border-[#E5DFD3] bg-[#FFFDF9] text-[#1C1B18] hover:bg-[#F7F4EE]"
            >
              <X className="h-4 w-4" />
            </button>
            <img
              src={zoomedImage}
              alt="Resolução no caderno ampliada"
              className="max-h-[84vh] max-w-[84vw] object-contain"
            />
          </div>
        </div>
      )}
    </div>
  );
}
