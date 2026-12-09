import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  FileText,
  GripHorizontal,
  Minus,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { getDocument, GlobalWorkerOptions, type PDFDocumentProxy } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { getPdfStreamUrl } from '../lib/api';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfSearchHit {
  page: number;
  snippet: string;
}

export interface PdfViewerProps {
  relativePath: string | null;
  page: number;
  onPageChange: (page: number) => void;
  /** Optional header slot rendered on the left of the toolbar (e.g., PDF selector) */
  headerLeft?: React.ReactNode;
  /** Enables adjustable blur/curtain veil over the rendered PDF (for Soluções) */
  spoilerMode?: boolean;
  /** Reset curtain position whenever this token changes (e.g. cold review next item) */
  spoilerResetKey?: string | number;
  /** Enables live text search across all PDF pages (for Formulário / Código de Contas) */
  searchable?: boolean;
  searchPlaceholder?: string;
  emptyMessage?: string;
  testId?: string;
}

export function PdfViewer({
  relativePath,
  page,
  onPageChange,
  headerLeft,
  spoilerMode = false,
  spoilerResetKey,
  searchable = false,
  searchPlaceholder = 'Pesquisar no PDF (ex.: 2432, IVA, derivada)…',
  emptyMessage = 'Seleciona um ficheiro PDF para abrir.',
  testId = 'pdf-viewer',
}: PdfViewerProps) {
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [numPages, setNumPages] = useState(0);
  const [loadingDoc, setLoadingDoc] = useState(false);
  const [renderingPage, setRenderingPage] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1.0);
  const [pageInput, setPageInput] = useState(String(page));

  // Spoiler curtain state: revealPct = percentage from top currently visible (0 = fully hidden, 100 = fully visible)
  const [revealPct, setRevealPct] = useState(0);
  const [draggingCurtain, setDraggingCurtain] = useState(false);

  // PDF text search state
  const [searchQuery, setSearchQuery] = useState('');
  const [searchHits, setSearchHits] = useState<PdfSearchHit[]>([]);
  const [activeHitIdx, setActiveHitIdx] = useState(0);
  const [searching, setSearching] = useState(false);
  const pageTextCacheRef = useRef<Map<number, string>>(new Map());

  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasWrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const renderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const [containerWidth, setContainerWidth] = useState(640);

  // Sync page input string with prop
  useEffect(() => {
    setPageInput(String(page));
  }, [page]);

  // Reset spoiler curtain when switching PDF, page, or reset key
  useEffect(() => {
    if (spoilerMode) {
      setRevealPct(0);
    }
  }, [spoilerMode, relativePath, page, spoilerResetKey]);

  // Track container width for crisp fit-to-width rendering
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const updateWidth = () => {
      const next = Math.max(280, el.clientWidth - 40);
      setContainerWidth(next);
    };
    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Load PDF document from streaming /api/pdf endpoint
  useEffect(() => {
    if (!relativePath) {
      setPdfDoc(null);
      setNumPages(0);
      setError(null);
      return;
    }

    let cancelled = false;
    setLoadingDoc(true);
    setError(null);
    pageTextCacheRef.current.clear();
    setSearchHits([]);
    setActiveHitIdx(0);

    const loadingTask = getDocument({
      url: getPdfStreamUrl(relativePath),
      disableAutoFetch: false,
      disableStream: false,
    });

    loadingTask.promise
      .then((doc) => {
        if (cancelled) {
          void doc.cleanup();
          return;
        }
        setPdfDoc(doc);
        setNumPages(doc.numPages);
        setLoadingDoc(false);
        if (page > doc.numPages) {
          onPageChange(1);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Erro ao carregar PDF:', err);
        setError('Não foi possível abrir este PDF. Confirma se o ficheiro existe no vault.');
        setLoadingDoc(false);
      });

    return () => {
      cancelled = true;
      void loadingTask.destroy();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [relativePath]);

  // Render active page to HiDPI canvas
  useEffect(() => {
    if (!pdfDoc || !canvasRef.current) return;
    const clampedPage = Math.max(1, Math.min(page, pdfDoc.numPages));
    let cancelled = false;

    const render = async () => {
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
      }
      setRenderingPage(true);
      try {
        const pdfPage = await pdfDoc.getPage(clampedPage);
        if (cancelled) return;

        const baseViewport = pdfPage.getViewport({ scale: 1 });
        const fitScale = containerWidth / baseViewport.width;
        const effectiveScale = Math.max(0.5, Math.min(2.6, fitScale * zoom));
        const dpr = Math.min(window.devicePixelRatio || 1, 2);

        const viewport = pdfPage.getViewport({ scale: effectiveScale });
        const canvas = canvasRef.current;
        if (!canvas || cancelled) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const renderContext = {
          canvasContext: ctx,
          canvas,
          viewport,
          transform: dpr !== 1 ? [dpr, 0, 0, dpr, 0, 0] : undefined,
        };

        const task = pdfPage.render(renderContext);
        renderTaskRef.current = task;
        await task.promise;
        if (!cancelled) {
          setRenderingPage(false);
        }
      } catch (err: unknown) {
        const name = err instanceof Error ? err.name : '';
        if (name !== 'RenderingCancelledException' && !cancelled) {
          console.error('Erro ao renderizar página:', err);
          setRenderingPage(false);
        }
      }
    };

    void render();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
      }
    };
  }, [pdfDoc, page, zoom, containerWidth]);

  // Extract text & run live search across all PDF pages
  const runSearch = useCallback(
    async (queryRaw: string) => {
      const q = queryRaw.trim();
      if (!pdfDoc || !q) {
        setSearchHits([]);
        setActiveHitIdx(0);
        return;
      }

      setSearching(true);
      const normQ = q
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase();

      const hits: PdfSearchHit[] = [];

      for (let p = 1; p <= pdfDoc.numPages; p++) {
        let text = pageTextCacheRef.current.get(p);
        if (text === undefined) {
          try {
            const pdfPage = await pdfDoc.getPage(p);
            const tc = await pdfPage.getTextContent();
            text = tc.items
              .map((item) => ('str' in item ? item.str : ''))
              .join(' ')
              .replace(/\s+/g, ' ');
            pageTextCacheRef.current.set(p, text);
          } catch {
            text = '';
          }
        }

        const normText = text
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .toLowerCase();

        const idx = normText.indexOf(normQ);
        if (idx >= 0) {
          const start = Math.max(0, idx - 34);
          const end = Math.min(text.length, idx + q.length + 52);
          const snippet = `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
          hits.push({ page: p, snippet });
        }
      }

      setSearchHits(hits);
      setActiveHitIdx(0);
      setSearching(false);
      if (hits.length > 0) {
        onPageChange(hits[0].page);
      }
    },
    [pdfDoc, onPageChange],
  );

  // Debounced search when typing
  useEffect(() => {
    if (!searchable) return;
    if (!searchQuery.trim()) {
      setSearchHits([]);
      setActiveHitIdx(0);
      return;
    }
    const timer = window.setTimeout(() => {
      void runSearch(searchQuery);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchable, searchQuery, runSearch]);

  // Drag handler for spoiler curtain
  const updateCurtainFromClientY = useCallback((clientY: number) => {
    const wrap = canvasWrapRef.current;
    if (!wrap) return;
    const rect = wrap.getBoundingClientRect();
    if (rect.height <= 0) return;
    const pct = ((clientY - rect.top) / rect.height) * 100;
    setRevealPct(Math.max(0, Math.min(100, Math.round(pct))));
  }, []);

  useEffect(() => {
    if (!draggingCurtain) return;
    const handleMove = (e: PointerEvent) => {
      updateCurtainFromClientY(e.clientY);
    };
    const handleUp = () => setDraggingCurtain(false);
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [draggingCurtain, updateCurtainFromClientY]);

  const handlePageSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(pageInput, 10);
    if (!Number.isNaN(parsed) && numPages > 0) {
      onPageChange(Math.max(1, Math.min(numPages, parsed)));
    } else {
      setPageInput(String(page));
    }
  };

  const jumpHit = (delta: number) => {
    if (searchHits.length === 0) return;
    const nextIdx = (activeHitIdx + delta + searchHits.length) % searchHits.length;
    setActiveHitIdx(nextIdx);
    onPageChange(searchHits[nextIdx].page);
  };

  return (
    <div className="flex h-full flex-col bg-[#F7F4EE]" data-testid={testId}>
      {/* Compact editorial toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DFD3] bg-[#F7F4EE] px-3 py-1.5 text-xs text-[#646057]">
        <div className="flex min-w-0 items-center gap-2">{headerLeft}</div>

        <div className="flex shrink-0 items-center gap-2">
          {/* Page navigation */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onPageChange(Math.max(1, page - 1))}
              disabled={page <= 1 || numPages === 0}
              aria-label="Página anterior"
              className="flex h-7 w-7 items-center justify-center rounded border border-transparent text-[#1C1B18] transition-colors hover:border-[#E5DFD3] hover:bg-[#FFFDF9] disabled:opacity-35"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
            <form onSubmit={handlePageSubmit} className="flex items-center gap-1 font-mono tabular-nums">
              <input
                type="text"
                inputMode="numeric"
                aria-label="Número da página"
                value={pageInput}
                onChange={(e) => setPageInput(e.target.value)}
                onBlur={() => {
                  const parsed = Number.parseInt(pageInput, 10);
                  if (!Number.isNaN(parsed) && numPages > 0) {
                    onPageChange(Math.max(1, Math.min(numPages, parsed)));
                  } else {
                    setPageInput(String(page));
                  }
                }}
                className="h-7 w-9 rounded border border-[#E5DFD3] bg-[#FFFDF9] text-center text-xs text-[#1C1B18] focus:border-[#9C3535] focus:outline-none"
              />
              <span className="text-[#646057]">/ {numPages || '—'}</span>
            </form>
            <button
              type="button"
              onClick={() => onPageChange(Math.min(numPages, page + 1))}
              disabled={numPages === 0 || page >= numPages}
              aria-label="Página seguinte"
              className="flex h-7 w-7 items-center justify-center rounded border border-transparent text-[#1C1B18] transition-colors hover:border-[#E5DFD3] hover:bg-[#FFFDF9] disabled:opacity-35"
            >
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>

          <span aria-hidden="true" className="text-[#D4CCB9]">
            ·
          </span>

          {/* Zoom controls */}
          <div className="flex items-center gap-0.5 font-mono tabular-nums">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(0.65, Number((z - 0.15).toFixed(2))))}
              aria-label="Reduzir zoom"
              className="flex h-7 w-7 items-center justify-center rounded text-[#1C1B18] transition-colors hover:bg-[#EFEAE0]"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom(1.0)}
              title="Repor ajuste à largura"
              aria-label="Repor zoom para 100%"
              className="px-1.5 py-1 text-[11px] text-[#646057] transition-colors hover:text-[#1C1B18]"
            >
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(2.0, Number((z + 0.15).toFixed(2))))}
              aria-label="Aumentar zoom"
              className="flex h-7 w-7 items-center justify-center rounded text-[#1C1B18] transition-colors hover:bg-[#EFEAE0]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Optional PDF Text Search Bar (Consulta Rápida) */}
      {searchable && (
        <div className="border-b border-[#E5DFD3] bg-[#FFFDF9] px-3 py-2">
          <div className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5 shrink-0 text-[#646057]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  if (searchHits.length > 0) {
                    jumpHit(1);
                  } else {
                    void runSearch(searchQuery);
                  }
                }
              }}
              placeholder={searchPlaceholder}
              aria-label="Pesquisar texto no PDF"
              className="w-full bg-transparent text-xs text-[#1C1B18] placeholder:text-[#8E897E] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setSearchHits([]);
                }}
                aria-label="Limpar pesquisa"
                className="text-[#646057] hover:text-[#1C1B18]"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {searchQuery.trim() && (
            <div className="mt-2 flex flex-col gap-1.5 border-t border-[#EFEAE0] pt-2 text-xs">
              {searching ? (
                <span className="text-[#646057]">A pesquisar nas páginas…</span>
              ) : searchHits.length === 0 ? (
                <span className="text-[#646057]">
                  Sem ocorrências para «{searchQuery.trim()}» neste documento.
                </span>
              ) : (
                <>
                  <div className="flex items-center justify-between text-[11px] text-[#646057]">
                    <span className="font-mono tabular-nums">
                      {searchHits.length}{' '}
                      {searchHits.length === 1 ? 'página encontrada' : 'páginas encontradas'}
                    </span>
                    {searchHits.length > 1 && (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => jumpHit(-1)}
                          className="rounded border border-[#E5DFD3] px-1.5 py-0.5 text-[#1C1B18] hover:bg-[#F7F4EE]"
                        >
                          Anterior
                        </button>
                        <button
                          type="button"
                          onClick={() => jumpHit(1)}
                          className="rounded border border-[#E5DFD3] px-1.5 py-0.5 text-[#1C1B18] hover:bg-[#F7F4EE]"
                        >
                          Seguinte
                        </button>
                      </div>
                    )}
                  </div>
                  <div className="flex max-h-28 flex-col gap-1 overflow-y-auto">
                    {searchHits.map((hit, idx) => (
                      <button
                        key={`${hit.page}-${idx}`}
                        type="button"
                        onClick={() => {
                          setActiveHitIdx(idx);
                          onPageChange(hit.page);
                        }}
                        className={`flex items-baseline gap-2 rounded px-2 py-1 text-left transition-colors ${
                          idx === activeHitIdx
                            ? 'bg-[#F7ECEC] text-[#1C1B18]'
                            : 'text-[#646057] hover:bg-[#F7F4EE] hover:text-[#1C1B18]'
                        }`}
                      >
                        <span className="shrink-0 font-mono text-[11px] font-medium text-[#9C3535] tabular-nums">
                          Pág. {hit.page}
                        </span>
                        <span className="truncate">{hit.snippet}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      {/* Optional Spoiler Curtain Control Bar */}
      {spoilerMode && relativePath && (
        <div className="flex items-center justify-between gap-2 border-b border-[#E5DFD3] bg-[#FFFDF9] px-3 py-1.5 text-xs">
          <span className="text-[#646057]">
            Modo Spoiler{' '}
            <span className="font-mono text-[#1C1B18] tabular-nums">· {revealPct}% revelado</span>
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setRevealPct((p) => Math.min(100, p + 18))}
              className="inline-flex items-center gap-1 rounded border border-[#E5DFD3] bg-[#F7F4EE] px-2 py-1 text-[11px] font-medium text-[#1C1B18] transition-colors hover:border-[#D4CCB9] hover:bg-[#EFEAE0]"
            >
              <Eye className="h-3 w-3" />
              Espreitar mais
            </button>
            {revealPct > 0 ? (
              <button
                type="button"
                onClick={() => setRevealPct(0)}
                className="inline-flex items-center gap-1 rounded border border-[#E5DFD3] bg-[#FFFDF9] px-2 py-1 text-[11px] text-[#646057] transition-colors hover:text-[#1C1B18]"
              >
                <EyeOff className="h-3 w-3" />
                Tapar tudo
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setRevealPct(100)}
                className="inline-flex items-center gap-1 rounded border border-[#E5DFD3] bg-[#FFFDF9] px-2 py-1 text-[11px] text-[#646057] transition-colors hover:text-[#1C1B18]"
              >
                Mostrar página
              </button>
            )}
          </div>
        </div>
      )}

      {/* PDF Canvas Viewport */}
      <div
        ref={containerRef}
        className="relative flex-1 overflow-auto px-5 py-5"
      >
        {!relativePath ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-sm text-[#646057]">
            <FileText className="h-6 w-6 text-[#BFB6A4]" />
            <p className="max-w-xs">{emptyMessage}</p>
          </div>
        ) : error ? (
          <div className="mx-auto mt-10 max-w-md rounded border border-[#E5DFD3] bg-[#FFFDF9] p-5 text-sm text-[#A63A3A]">
            {error}
          </div>
        ) : (
          <div className="flex justify-center">
            <div
              ref={canvasWrapRef}
              className="relative inline-block border border-[#E5DFD3] bg-[#FFFDF9]"
              style={{ minHeight: loadingDoc ? 420 : undefined, minWidth: loadingDoc ? 320 : undefined }}
            >
              {loadingDoc && (
                <div className="absolute inset-0 z-10 flex items-center justify-center bg-[#FFFDF9]/90 text-xs text-[#646057]">
                  A abrir documento…
                </div>
              )}

              <canvas
                ref={canvasRef}
                className={`block transition-opacity duration-150 ${renderingPage ? 'opacity-70' : 'opacity-100'}`}
              />

              {/* Draggable Spoiler Curtain Overlay */}
              {spoilerMode && revealPct < 100 && !loadingDoc && (
                <div
                  data-testid="spoiler-curtain"
                  data-reveal-pct={revealPct}
                  className="absolute inset-x-0 bottom-0 z-20 flex flex-col border-t-2 border-[#9C3535] bg-[#F7F4EE]/92 backdrop-blur-md transition-[top] duration-75"
                  style={{ top: `${revealPct}%` }}
                >
                  {/* Draggable handle */}
                  <button
                    type="button"
                    aria-label="Arrastar cortina de spoiler para baixo para revelar solução"
                    onPointerDown={(e) => {
                      e.preventDefault();
                      setDraggingCurtain(true);
                      updateCurtainFromClientY(e.clientY);
                    }}
                    className="flex w-full cursor-ns-resize items-center justify-center gap-2 bg-[#9C3535] px-3 py-1.5 text-[11px] font-medium text-[#FFFDF9] select-none hover:bg-[#822A2A]"
                  >
                    <GripHorizontal className="h-3.5 w-3.5" />
                    <span>Arrasta para baixo para revelar linha a linha</span>
                  </button>

                  {/* Clickable veil to peek slightly */}
                  <button
                    type="button"
                    onClick={() => setRevealPct((p) => Math.min(100, p + 15))}
                    className="flex flex-1 flex-col items-center justify-center gap-1.5 px-6 text-center text-xs text-[#646057] hover:text-[#1C1B18]"
                  >
                    <EyeOff className="h-4 w-4 text-[#9C3535]/70" />
                    <span className="font-serif text-sm text-[#1C1B18]">
                      Solução protegida
                    </span>
                    <span>
                      Arrasta a barra acima ou clica aqui para destapar apenas o passo seguinte.
                    </span>
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
