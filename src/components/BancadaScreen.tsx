import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Clock,
  Copy,
  FileText,
  Grid2x2,
  Pause,
  Play,
  RotateCcw,
  Type,
  X,
} from 'lucide-react';
import type {
  BancadaState,
  ExerciseRecord,
  ExerciseStatus,
  VaultCourse,
  VaultPdf,
} from '../types';
import {
  buildColdReviewQueue,
  findDefaultReferencePdf,
  findMatchingSolutionPdf,
  formatObsidianSummaryMarkdown,
  incrementExerciseLabel,
  makeExerciseKey,
  sortVaccinesByRecurrence,
} from '../lib/vaccine';
import { PdfViewer } from './PdfViewer';
import { WorksheetText } from './WorksheetText';
import { SketchCanvas } from './SketchCanvas';
import { ConsultationDrawer, type DrawerTab } from './ConsultationDrawer';

export interface BancadaScreenProps {
  course: VaultCourse;
  pdf: VaultPdf;
  page: number;
  exerciseLabel: string;
  state: BancadaState;
  coldReviewMode: boolean;
  initialDrawerTab?: DrawerTab | null;
  onBackToEntrada: () => void;
  onSelectPdf: (pdf: VaultPdf, page?: number, exerciseLabel?: string) => void;
  onPageChange: (page: number) => void;
  onExerciseLabelChange: (label: string) => void;
  onUpdateWork: (
    exerciseKey: string,
    patch: Partial<Pick<ExerciseRecord, 'workText' | 'pastedImages' | 'sketchDataUrl'>>,
  ) => void;
  onCloseExercise: (params: {
    status: ExerciseStatus;
    vaccineText?: string;
    existingVaccineId?: string;
    nextExerciseLabel: string;
  }) => void;
  onIncrementVaccine: (vaccineId: string) => void;
  onRemoveVaccine: (vaccineId: string) => void;
  onSplitRatioChange: (ratio: number) => void;
  onStartColdReview: () => void;
  onExitColdReview: () => void;
  onJumpToExercise: (exercise: ExerciseRecord) => void;
}

function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function BancadaScreen({
  course,
  pdf,
  page,
  exerciseLabel,
  state,
  coldReviewMode,
  initialDrawerTab = null,
  onBackToEntrada,
  onSelectPdf,
  onPageChange,
  onExerciseLabelChange,
  onUpdateWork,
  onCloseExercise,
  onIncrementVaccine,
  onRemoveVaccine,
  onSplitRatioChange,
  onStartColdReview,
  onExitColdReview,
  onJumpToExercise,
}: BancadaScreenProps) {
  const [workMode, setWorkMode] = useState<'text' | 'sketch'>('text');
  const [editingLabel, setEditingLabel] = useState(false);
  const [draftLabel, setDraftLabel] = useState(exerciseLabel);
  const [copiedSummary, setCopiedSummary] = useState(false);

  // Discreet optional timer (stopped by default; only runs if user clicks)
  const [timerRunning, setTimerRunning] = useState(false);
  const [timerSeconds, setTimerSeconds] = useState(0);

  // Inline "Tropecei" 1-line trap bar
  const [tropeceiOpen, setTropeceiOpen] = useState(false);
  const [tropeceiInput, setTropeceiInput] = useState('');
  const [closingToast, setClosingToast] = useState<string | null>(null);

  // Floating Consultation Drawer (`Tab`)
  const [drawerOpen, setDrawerOpen] = useState(Boolean(initialDrawerTab));
  const [drawerTab, setDrawerTab] = useState<DrawerTab>(initialDrawerTab ?? 'solucoes');
  const [spoilerResetKey, setSpoilerResetKey] = useState(0);

  // Resizable split ratio
  const [splitRatio, setSplitRatio] = useState(state.uiPrefs?.splitRatio ?? 0.52);
  const [draggingSplit, setDraggingSplit] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const tropeceiInputRef = useRef<HTMLInputElement | null>(null);

  // Solution & Reference PDF selection inside drawer
  const defaultSolution = useMemo(
    () => findMatchingSolutionPdf(course.pdfs, pdf),
    [course.pdfs, pdf],
  );
  const defaultRef = useMemo(() => findDefaultReferencePdf(course.pdfs), [course.pdfs]);

  const [solutionPdfPath, setSolutionPdfPath] = useState<string | null>(
    defaultSolution?.relativePath ?? null,
  );
  const [solutionPage, setSolutionPage] = useState(1);
  const [refPdfPath, setRefPdfPath] = useState<string | null>(
    defaultRef?.relativePath ?? null,
  );
  const [refPage, setRefPage] = useState(1);

  // Sync draft label when active exercise changes
  useEffect(() => {
    setDraftLabel(exerciseLabel);
    setTropeceiOpen(false);
    setTropeceiInput('');
  }, [exerciseLabel, pdf.relativePath]);

  // Update auto-matched solution & reference when switching PDF/course
  useEffect(() => {
    setSolutionPdfPath(defaultSolution?.relativePath ?? null);
    setSolutionPage(1);
    setSpoilerResetKey((k) => k + 1);
  }, [defaultSolution?.relativePath]);

  useEffect(() => {
    setRefPdfPath(defaultRef?.relativePath ?? null);
    setRefPage(1);
  }, [defaultRef?.relativePath]);

  // Focus inline Tropecei input immediately on open
  useEffect(() => {
    if (tropeceiOpen) {
      tropeceiInputRef.current?.focus();
    }
  }, [tropeceiOpen]);

  // Optional timer interval
  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setTimerSeconds((s) => s + 1);
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  // Global keyboard shortcuts: Tab toggles Consultation Drawer, Escape closes drawer / inline Tropecei
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTextField =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'SELECT' ||
        target?.tagName === 'TEXTAREA';

      if (e.key === 'Escape') {
        if (tropeceiOpen) {
          e.preventDefault();
          setTropeceiOpen(false);
          return;
        }
        if (drawerOpen) {
          e.preventDefault();
          setDrawerOpen(false);
          return;
        }
        if (editingLabel) {
          e.preventDefault();
          setEditingLabel(false);
          setDraftLabel(exerciseLabel);
          return;
        }
      }

      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        // Keep Tab working normally inside text inputs like exercise rename or PDF search
        if (isTextField && target?.tagName !== 'TEXTAREA') return;
        e.preventDefault();
        setDrawerOpen((prev) => !prev);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen, tropeceiOpen, editingLabel, exerciseLabel]);

  // Resizable split drag handlers
  useEffect(() => {
    if (!draggingSplit) return;
    const handleMove = (e: PointerEvent) => {
      const el = splitContainerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const next = Math.max(0.32, Math.min(0.68, (e.clientX - rect.left) / rect.width));
      setSplitRatio(next);
    };
    const handleUp = () => {
      setDraggingSplit(false);
      onSplitRatioChange(Number(splitRatio.toFixed(3)));
    };
    window.addEventListener('pointermove', handleMove);
    window.addEventListener('pointerup', handleUp);
    return () => {
      window.removeEventListener('pointermove', handleMove);
      window.removeEventListener('pointerup', handleUp);
    };
  }, [draggingSplit, splitRatio, onSplitRatioChange]);

  const exerciseKey = makeExerciseKey(pdf.relativePath, exerciseLabel);
  const currentRecord = state.exercises[exerciseKey];

  const courseVaccines = useMemo(
    () => sortVaccinesByRecurrence(state.vaccines, course.id),
    [state.vaccines, course.id],
  );

  const coldQueue = useMemo(
    () => buildColdReviewQueue(state.exercises, course.id),
    [state.exercises, course.id],
  );

  const matchingVaccineSuggestions = useMemo(() => {
    const q = tropeceiInput.trim().toLowerCase();
    if (!q) return courseVaccines.slice(0, 3);
    return courseVaccines
      .filter((v) => v.text.toLowerCase().includes(q))
      .slice(0, 3);
  }, [courseVaccines, tropeceiInput]);

  const flashToast = useCallback((msg: string) => {
    setClosingToast(msg);
    window.setTimeout(() => setClosingToast(null), 2200);
  }, []);

  const commitExerciseClose = (
    status: ExerciseStatus,
    vaccineText?: string,
    existingVaccineId?: string,
  ) => {
    const nextLabel = incrementExerciseLabel(exerciseLabel);
    onCloseExercise({
      status,
      vaccineText,
      existingVaccineId,
      nextExerciseLabel: nextLabel,
    });
    setTropeceiOpen(false);
    setTropeceiInput('');
    setSpoilerResetKey((k) => k + 1);

    if (status === 'dominado') {
      flashToast(`${exerciseLabel} fechado sozinho`);
    } else if (status === 'ajuda') {
      flashToast(`${exerciseLabel} marcado para refazer a frio`);
    } else {
      flashToast(`Guardado na Folha de Vacina`);
    }
  };

  const handleTropeceiSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tropeceiInput.trim();
    if (!cleaned) return;
    commitExerciseClose('tropecei', cleaned);
  };

  const handleCopySessionMarkdown = async () => {
    const md = formatObsidianSummaryMarkdown({
      courseName: course.name,
      pdfTitle: pdf.title,
      sessionLog: state.sessionLog,
      vaccines: state.vaccines,
      pendingExercises: coldQueue,
    });
    try {
      await navigator.clipboard.writeText(md);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedSummary(true);
    window.setTimeout(() => setCopiedSummary(false), 2200);
  };

  const commitLabelEdit = () => {
    const cleaned = draftLabel.trim();
    setEditingLabel(false);
    if (cleaned && cleaned !== exerciseLabel) {
      onExerciseLabelChange(cleaned);
    } else {
      setDraftLabel(exerciseLabel);
    }
  };

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-[#F7F4EE] text-[#1C1B18]">
      {/* Ultra-thin 44px Top Bar (h-11) — zero clutter */}
      <header className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-[#E5DFD3] bg-[#FFFDF9] px-3 text-xs">
        {/* Left: Back + Ficha/Course + Exercise Identifier */}
        <div className="flex min-w-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToEntrada}
            className="inline-flex shrink-0 items-center gap-1 text-[#646057] transition-colors hover:text-[#1C1B18] whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Entrada</span>
          </button>

          <span aria-hidden="true" className="text-[#D4CCB9]">
            /
          </span>

          <div className="hidden min-w-0 items-center gap-1.5 sm:flex">
            <span className="shrink-0 text-[#646057]">{course.name}</span>
            <span aria-hidden="true" className="text-[#D4CCB9]">
              ·
            </span>
            <span className="max-w-[240px] truncate font-medium text-[#1C1B18]" title={pdf.title}>
              {pdf.title}
            </span>
          </div>

          <span aria-hidden="true" className="hidden text-[#D4CCB9] sm:inline">
            ·
          </span>

          {/* Exercise ID editable in 1 click */}
          {editingLabel ? (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                commitLabelEdit();
              }}
              className="flex items-center"
            >
              <input
                type="text"
                autoFocus
                aria-label="Identificador do exercício atual"
                value={draftLabel}
                onChange={(e) => setDraftLabel(e.target.value)}
                onBlur={commitLabelEdit}
                className="h-7 w-28 rounded border border-[#9C3535] bg-[#FFFDF9] px-2 font-mono text-xs font-medium text-[#1C1B18] focus:outline-none"
              />
            </form>
          ) : (
            <button
              type="button"
              onClick={() => setEditingLabel(true)}
              title="Clica para editar o identificador do exercício"
              aria-label={`Exercício atual: ${exerciseLabel}. Clica para editar`}
              className="rounded border border-transparent bg-[#F7F4EE] px-2 py-1 font-mono text-xs font-medium text-[#1C1B18] transition-colors hover:border-[#D4CCB9] whitespace-nowrap shrink-0"
            >
              {exerciseLabel}
            </button>
          )}

          {coldReviewMode && (
            <div className="hidden items-center gap-1.5 pl-1 text-[11px] text-[#9C3535] lg:flex whitespace-nowrap shrink-0">
              <span className="font-medium">
                Revisão a frio ({coldQueue.length} por fechar)
              </span>
              <button
                type="button"
                onClick={onExitColdReview}
                aria-label="Sair do modo revisão a frio"
                className="text-[#646057] hover:text-[#1C1B18]"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}
        </div>

        {/* Right: Discreet optional Timer + Copy Obsidian Summary + Consultation Drawer (Tab) */}
        <div className="flex shrink-0 items-center gap-2.5">
          {/* Discreet Timer: only starts on click */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setTimerRunning((r) => !r)}
              aria-label={timerRunning ? 'Pausar temporizador' : 'Iniciar temporizador'}
              className={`inline-flex items-center gap-1.5 rounded px-2 py-1 font-mono text-[11px] tabular-nums transition-colors whitespace-nowrap ${
                timerRunning
                  ? 'bg-[#F7ECEC] text-[#9C3535]'
                  : 'text-[#646057] hover:bg-[#F7F4EE] hover:text-[#1C1B18]'
              }`}
            >
              {timerRunning ? (
                <Pause className="h-3 w-3" />
              ) : timerSeconds > 0 ? (
                <Play className="h-3 w-3" />
              ) : (
                <Clock className="h-3 w-3" />
              )}
              <span>{formatTimer(timerSeconds)}</span>
            </button>
            {timerSeconds > 0 && (
              <button
                type="button"
                onClick={() => {
                  setTimerRunning(false);
                  setTimerSeconds(0);
                }}
                aria-label="Repor temporizador"
                className="p-1 text-[#8E897E] hover:text-[#1C1B18]"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleCopySessionMarkdown()}
            title="Copiar resumo Markdown para Obsidian ou tutoria"
            className="hidden items-center gap-1.5 rounded border border-transparent px-2 py-1 text-xs text-[#646057] transition-colors hover:border-[#E5DFD3] hover:bg-[#F7F4EE] hover:text-[#1C1B18] md:inline-flex whitespace-nowrap"
          >
            {copiedSummary ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#3F6A4B]" />
                <span className="text-[#3F6A4B]">Resumo copiado</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>Copiar resumo</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => setDrawerOpen((prev) => !prev)}
            aria-expanded={drawerOpen}
            className={`inline-flex items-center gap-1.5 border px-2.5 py-1 text-xs font-medium transition-colors whitespace-nowrap ${
              drawerOpen
                ? 'border-[#9C3535] bg-[#9C3535] text-[#FFFDF9]'
                : 'border-[#E5DFD3] bg-[#F7F4EE] text-[#1C1B18] hover:border-[#D4CCB9]'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            <span>Consulta</span>
            <span
              className={`font-mono text-[10px] ${
                drawerOpen ? 'text-[#FFFDF9]/80' : 'text-[#646057]'
              }`}
            >
              Tab
            </span>
          </button>
        </div>
      </header>

      {/* Main 2-panel Resizable Body (90%+ of screen) */}
      <div
        ref={splitContainerRef}
        className="flex min-h-0 flex-1 flex-col md:flex-row"
      >
        {/* LEFT PANEL — Real PDF Enunciado */}
        <section
          aria-label="Enunciado em PDF"
          className="flex min-h-[42vh] min-w-0 flex-col border-b border-[#E5DFD3] md:min-h-0 md:border-b-0"
          style={{ flexBasis: `${splitRatio * 100}%` }}
        >
          <PdfViewer
            testId="enunciado-pdf-viewer"
            relativePath={pdf.relativePath}
            page={page}
            onPageChange={onPageChange}
            headerLeft={
              <div className="flex min-w-0 items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 shrink-0 text-[#8E897E]" />
                <select
                  aria-label="Trocar de ficha nesta cadeira"
                  value={pdf.relativePath}
                  onChange={(e) => {
                    const found = course.pdfs.find((p) => p.relativePath === e.target.value);
                    if (found) onSelectPdf(found, 1, 'Ex. 1.1');
                  }}
                  className="max-w-[230px] truncate rounded border border-transparent bg-transparent py-0.5 text-xs font-medium text-[#1C1B18] hover:border-[#E5DFD3] hover:bg-[#FFFDF9] focus:border-[#9C3535] focus:bg-[#FFFDF9] focus:outline-none"
                >
                  {course.pdfs.map((item) => (
                    <option key={item.relativePath} value={item.relativePath}>
                      {item.subfolder ? `${item.subfolder} / ` : ''}
                      {item.title}
                    </option>
                  ))}
                </select>
              </div>
            }
          />
        </section>

        {/* Subtle Resizable Hairline Divider */}
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Redimensionar painéis da bancada"
          onPointerDown={(e) => {
            e.preventDefault();
            setDraggingSplit(true);
          }}
          className="hidden w-1.5 shrink-0 cursor-col-resize items-center justify-center border-x border-[#E5DFD3] bg-[#F7F4EE] transition-colors hover:bg-[#E5DFD3] md:flex"
        />

        {/* RIGHT PANEL — Folha de Trabalho + Rodapé de Fecho */}
        <section
          aria-label="Folha de Trabalho"
          className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#FFFDF9]"
          style={{ flexBasis: `${(1 - splitRatio) * 100}%` }}
        >
          {/* Minimal 1-click worksheet mode switcher */}
          <div className="flex items-center justify-between gap-2 border-b border-[#E5DFD3] bg-[#F7F4EE] px-3 py-1.5">
            <div role="tablist" aria-label="Modo da folha de trabalho" className="flex items-center gap-1">
              <button
                type="button"
                role="tab"
                aria-selected={workMode === 'text'}
                onClick={() => setWorkMode('text')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs transition-colors whitespace-nowrap ${
                  workMode === 'text'
                    ? 'bg-[#FFFDF9] font-medium text-[#1C1B18] border border-[#E5DFD3]'
                    : 'text-[#646057] hover:text-[#1C1B18] border border-transparent'
                }`}
              >
                <Type className="h-3.5 w-3.5" />
                Texto & Fórmulas
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={workMode === 'sketch'}
                onClick={() => setWorkMode('sketch')}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-xs transition-colors whitespace-nowrap ${
                  workMode === 'sketch'
                    ? 'bg-[#FFFDF9] font-medium text-[#1C1B18] border border-[#E5DFD3]'
                    : 'text-[#646057] hover:text-[#1C1B18] border border-transparent'
                }`}
              >
                <Grid2x2 className="h-3.5 w-3.5" />
                Caderno Quadriculado
              </button>
            </div>

            {currentRecord?.status && (
              <span
                className={`text-[11px] font-medium whitespace-nowrap ${
                  currentRecord.status === 'dominado'
                    ? 'text-[#3F6A4B]'
                    : currentRecord.status === 'ajuda'
                      ? 'text-[#B3741E]'
                      : 'text-[#A63A3A]'
                }`}
              >
                {currentRecord.status === 'dominado'
                  ? '✓ Dominado'
                  : currentRecord.status === 'ajuda'
                    ? '~ Com ajuda'
                    : '✗ Tropecei'}
              </span>
            )}
          </div>

          {/* Active Worksheet Surface */}
          <div className="min-h-0 flex-1 overflow-hidden">
            {workMode === 'text' ? (
              <WorksheetText
                value={currentRecord?.workText ?? ''}
                onChange={(next) => onUpdateWork(exerciseKey, { workText: next })}
                pastedImages={currentRecord?.pastedImages ?? []}
                onPastedImagesChange={(imgs) =>
                  onUpdateWork(exerciseKey, { pastedImages: imgs })
                }
                exerciseLabel={exerciseLabel}
              />
            ) : (
              <SketchCanvas
                exerciseKey={exerciseKey}
                initialDataUrl={currentRecord?.sketchDataUrl}
                onChange={(dataUrl) => onUpdateWork(exerciseKey, { sketchDataUrl: dataUrl })}
              />
            )}
          </div>

          {/* 2-Second Closing Footer ("Rodapé de fecho do exercício") */}
          <footer className="shrink-0 border-t border-[#E5DFD3] bg-[#F7F4EE] px-4 py-2.5">
            {/* Inline 1-line "Tropecei" trap capture */}
            {tropeceiOpen && (
              <div className="mb-2.5 border border-[#E5DFD3] bg-[#FFFDF9] p-3">
                <form onSubmit={handleTropeceiSubmit} className="flex items-center gap-2">
                  <input
                    ref={tropeceiInputRef}
                    type="text"
                    value={tropeceiInput}
                    onChange={(e) => setTropeceiInput(e.target.value)}
                    placeholder="Onde tropeçaste? O que não podes repetir no exame? (Enter para guardar)"
                    aria-label="Onde tropeçaste? O que não podes repetir no exame?"
                    className="flex-1 bg-transparent text-xs text-[#1C1B18] placeholder:text-[#8E897E] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={!tropeceiInput.trim()}
                    className="bg-[#9C3535] px-3 py-1 text-xs font-medium text-[#FFFDF9] transition-colors hover:bg-[#822A2A] disabled:opacity-40 whitespace-nowrap"
                  >
                    Guardar Vacina
                  </button>
                  <button
                    type="button"
                    onClick={() => setTropeceiOpen(false)}
                    aria-label="Cancelar registo de erro"
                    className="p-1 text-[#646057] hover:text-[#1C1B18]"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </form>

                {/* Quick recurrence click for existing course traps */}
                {matchingVaccineSuggestions.length > 0 && (
                  <div className="mt-2 border-t border-[#EFEAE0] pt-2">
                    <p className="mb-1 text-[10px] text-[#646057]">
                      Ou clica num erro repetido para somar reincidência:
                    </p>
                    <div className="flex flex-col gap-1">
                      {matchingVaccineSuggestions.map((item) => (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => commitExerciseClose('tropecei', item.text, item.id)}
                          className="flex items-center justify-between gap-2 rounded px-2 py-1 text-left text-[11px] text-[#1C1B18] transition-colors hover:bg-[#F9EDED]"
                        >
                          <span className="truncate">{item.text}</span>
                          <span className="shrink-0 font-mono text-[#A63A3A] tabular-nums">
                            ×{item.count} → ×{item.count + 1}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => commitExerciseClose('dominado')}
                  className="inline-flex items-center gap-1.5 border border-[#3F6A4B]/35 bg-[#FFFDF9] px-3 py-1.5 text-xs font-medium text-[#3F6A4B] transition-colors hover:border-[#3F6A4B] hover:bg-[#EDF4EF] whitespace-nowrap"
                >
                  <span>✓ Fechei sozinho</span>
                </button>

                <button
                  type="button"
                  onClick={() => commitExerciseClose('ajuda')}
                  className="inline-flex items-center gap-1.5 border border-[#B3741E]/35 bg-[#FFFDF9] px-3 py-1.5 text-xs font-medium text-[#B3741E] transition-colors hover:border-[#B3741E] hover:bg-[#FBF4E8] whitespace-nowrap"
                >
                  <span>~ Com ajuda</span>
                </button>

                <button
                  type="button"
                  onClick={() => setTropeceiOpen((prev) => !prev)}
                  aria-expanded={tropeceiOpen}
                  className={`inline-flex items-center gap-1.5 border px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                    tropeceiOpen
                      ? 'border-[#A63A3A] bg-[#F9EDED] text-[#A63A3A]'
                      : 'border-[#A63A3A]/35 bg-[#FFFDF9] text-[#A63A3A] hover:border-[#A63A3A] hover:bg-[#F9EDED]'
                  }`}
                >
                  <span>✗ Tropecei</span>
                </button>
              </div>

              {closingToast && (
                <span role="status" className="text-xs text-[#646057]">
                  {closingToast}
                </span>
              )}
            </div>
          </footer>
        </section>
      </div>

      {/* Floating Consultation Drawer (opens over right half, leaving Enunciado visible on left) */}
      <ConsultationDrawer
        open={drawerOpen}
        activeTab={drawerTab}
        onTabChange={setDrawerTab}
        onClose={() => setDrawerOpen(false)}
        course={course}
        currentPdf={pdf}
        state={state}
        solutionPdfPath={solutionPdfPath}
        onSolutionPdfChange={setSolutionPdfPath}
        solutionPage={solutionPage}
        onSolutionPageChange={setSolutionPage}
        spoilerResetKey={spoilerResetKey}
        refPdfPath={refPdfPath}
        onRefPdfChange={setRefPdfPath}
        refPage={refPage}
        onRefPageChange={setRefPage}
        onJumpToExercise={(ex) => {
          onJumpToExercise(ex);
          setDrawerOpen(false);
        }}
        onIncrementVaccine={onIncrementVaccine}
        onRemoveVaccine={onRemoveVaccine}
        onStartColdReview={() => {
          setDrawerOpen(false);
          onStartColdReview();
        }}
      />
    </div>
  );
}
