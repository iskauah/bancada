import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookMarked,
  Check,
  Copy,
  EyeOff,
  Plus,
  ShieldAlert,
  Trash2,
  X,
} from 'lucide-react';
import type { BancadaState, ExerciseRecord, VaultCourse, VaultPdf } from '../types';
import {
  buildColdReviewQueue,
  formatObsidianSummaryMarkdown,
  sortVaccinesByRecurrence,
} from '../lib/vaccine';
import { PdfViewer } from './PdfViewer';

export type DrawerTab = 'solucoes' | 'consulta' | 'vacina';

export interface ConsultationDrawerProps {
  open: boolean;
  activeTab: DrawerTab;
  onTabChange: (tab: DrawerTab) => void;
  onClose: () => void;
  course: VaultCourse;
  currentPdf: VaultPdf;
  state: BancadaState;
  solutionPdfPath: string | null;
  onSolutionPdfChange: (path: string) => void;
  solutionPage: number;
  onSolutionPageChange: (page: number) => void;
  spoilerResetKey: string | number;
  refPdfPath: string | null;
  onRefPdfChange: (path: string) => void;
  refPage: number;
  onRefPageChange: (page: number) => void;
  onJumpToExercise: (exercise: ExerciseRecord) => void;
  onIncrementVaccine: (vaccineId: string) => void;
  onRemoveVaccine: (vaccineId: string) => void;
  onStartColdReview: () => void;
}

export function ConsultationDrawer({
  open,
  activeTab,
  onTabChange,
  onClose,
  course,
  currentPdf,
  state,
  solutionPdfPath,
  onSolutionPdfChange,
  solutionPage,
  onSolutionPageChange,
  spoilerResetKey,
  refPdfPath,
  onRefPdfChange,
  refPage,
  onRefPageChange,
  onJumpToExercise,
  onIncrementVaccine,
  onRemoveVaccine,
  onStartColdReview,
}: ConsultationDrawerProps) {
  const [copiedSummary, setCopiedSummary] = useState(false);

  const solutionCandidates = useMemo(() => {
    const sols = course.pdfs.filter((p) => p.kind === 'solucao');
    return sols.length > 0 ? sols : course.pdfs;
  }, [course.pdfs]);

  const refCandidates = useMemo(() => {
    const refs = course.pdfs.filter((p) => p.kind === 'referencia');
    const rest = course.pdfs.filter((p) => p.kind !== 'referencia');
    return [...refs, ...rest];
  }, [course.pdfs]);

  const courseVaccines = useMemo(
    () => sortVaccinesByRecurrence(state.vaccines, course.id),
    [state.vaccines, course.id],
  );

  const pendingExercises = useMemo(
    () => buildColdReviewQueue(state.exercises, course.id),
    [state.exercises, course.id],
  );

  const handleCopySummary = async () => {
    const md = formatObsidianSummaryMarkdown({
      courseName: course.name,
      pdfTitle: currentPdf.title,
      sessionLog: state.sessionLog,
      vaccines: state.vaccines,
      pendingExercises,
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

  if (!open) return null;

  return (
    <aside
      aria-label="Gaveta de Consulta Instantânea"
      data-testid="consultation-drawer"
      className="fixed bottom-0 right-0 top-11 z-40 flex w-full flex-col border-l border-[#D4CCB9] bg-[#F7F4EE] shadow-[-8px_0_24px_rgba(28,27,24,0.08)] md:w-[49%]"
    >
      {/* Drawer Tabs Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#E5DFD3] bg-[#FFFDF9] px-3 py-1.5">
        <div role="tablist" aria-label="Abas de consulta" className="flex items-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'solucoes'}
            onClick={() => onTabChange('solucoes')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs transition-colors whitespace-nowrap ${
              activeTab === 'solucoes'
                ? 'bg-[#1C1B18] font-medium text-[#FFFDF9]'
                : 'text-[#646057] hover:bg-[#F7F4EE] hover:text-[#1C1B18]'
            }`}
          >
            <EyeOff className="h-3.5 w-3.5" />
            Soluções
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'consulta'}
            onClick={() => onTabChange('consulta')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs transition-colors whitespace-nowrap ${
              activeTab === 'consulta'
                ? 'bg-[#1C1B18] font-medium text-[#FFFDF9]'
                : 'text-[#646057] hover:bg-[#F7F4EE] hover:text-[#1C1B18]'
            }`}
          >
            <BookMarked className="h-3.5 w-3.5" />
            Consulta Rápida
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'vacina'}
            onClick={() => onTabChange('vacina')}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs transition-colors whitespace-nowrap ${
              activeTab === 'vacina'
                ? 'bg-[#9C3535] font-medium text-[#FFFDF9]'
                : 'text-[#646057] hover:bg-[#F7F4EE] hover:text-[#1C1B18]'
            }`}
          >
            <ShieldAlert className="h-3.5 w-3.5" />
            Vacina ({courseVaccines.length})
          </button>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Fechar gaveta de consulta"
          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-[#646057] hover:text-[#1C1B18]"
        >
          <span className="hidden font-mono text-[10px] sm:inline">Tab / Esc</span>
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Tab 1: Soluções (Modo Spoiler) */}
      {activeTab === 'solucoes' && (
        <div className="min-h-0 flex-1">
          <PdfViewer
            testId="solutions-pdf-viewer"
            relativePath={solutionPdfPath}
            page={solutionPage}
            onPageChange={onSolutionPageChange}
            spoilerMode
            spoilerResetKey={spoilerResetKey}
            emptyMessage="Esta cadeira ainda não tem nenhum PDF de soluções na pasta materiais/."
            headerLeft={
              <select
                aria-label="Escolher PDF de soluções"
                value={solutionPdfPath ?? ''}
                onChange={(e) => {
                  onSolutionPdfChange(e.target.value);
                  onSolutionPageChange(1);
                }}
                className="max-w-[230px] truncate rounded border border-[#E5DFD3] bg-[#FFFDF9] px-2 py-1 text-xs text-[#1C1B18] focus:border-[#9C3535] focus:outline-none"
              >
                {solutionCandidates.map((pdf) => (
                  <option key={pdf.relativePath} value={pdf.relativePath}>
                    {pdf.subfolder ? `${pdf.subfolder} / ` : ''}
                    {pdf.title}
                  </option>
                ))}
              </select>
            }
          />
        </div>
      )}

      {/* Tab 2: Consulta Rápida (Formulário / SNC) com pesquisa de texto no PDF */}
      {activeTab === 'consulta' && (
        <div className="min-h-0 flex-1">
          <PdfViewer
            testId="reference-pdf-viewer"
            relativePath={refPdfPath}
            page={refPage}
            onPageChange={onRefPageChange}
            searchable
            searchPlaceholder="Pesquisar no formulário / SNC (ex.: 2432, IVA, derivada)…"
            emptyMessage="Adiciona o formulário ou Código de Contas à pasta materiais/ desta cadeira."
            headerLeft={
              <select
                aria-label="Escolher PDF de consulta rápida"
                value={refPdfPath ?? ''}
                onChange={(e) => {
                  onRefPdfChange(e.target.value);
                  onRefPageChange(1);
                }}
                className="max-w-[240px] truncate rounded border border-[#E5DFD3] bg-[#FFFDF9] px-2 py-1 text-xs text-[#1C1B18] focus:border-[#9C3535] focus:outline-none"
              >
                {refCandidates.map((pdf) => (
                  <option key={pdf.relativePath} value={pdf.relativePath}>
                    {pdf.subfolder ? `${pdf.subfolder} / ` : ''}
                    {pdf.title}
                  </option>
                ))}
              </select>
            }
          />
        </div>
      )}

      {/* Tab 3: Vacina desta Frequência */}
      {activeTab === 'vacina' && (
        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto bg-[#FFFDF9] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E5DFD3] pb-4">
            <div>
              <h2 className="font-serif text-lg font-medium text-[#1C1B18]">
                Vacina — {course.name}
              </h2>
              <p className="mt-0.5 text-xs text-[#646057]">
                Ordenada por reincidência. O que não podes repetir no exame.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleCopySummary()}
                className="inline-flex items-center gap-1.5 border border-[#E5DFD3] bg-[#F7F4EE] px-3 py-1.5 text-xs text-[#1C1B18] transition-colors hover:border-[#D4CCB9] whitespace-nowrap"
              >
                {copiedSummary ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#3F6A4B]" />
                    Copiado
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#646057]" />
                    Copiar p/ Obsidian
                  </>
                )}
              </button>

              {pendingExercises.length > 0 && (
                <button
                  type="button"
                  onClick={onStartColdReview}
                  className="inline-flex items-center gap-1.5 bg-[#9C3535] px-3 py-1.5 text-xs font-medium text-[#FFFDF9] transition-colors hover:bg-[#822A2A] whitespace-nowrap"
                >
                  Refazer erros a frio ({pendingExercises.length})
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {/* Section A: Vaccine traps ordered by recurrence */}
          <div className="mt-5">
            <h3 className="mb-2.5 text-xs font-medium text-[#646057]">
              Armadilhas registadas ({courseVaccines.length})
            </h3>
            {courseVaccines.length === 0 ? (
              <p className="border border-[#EFEAE0] bg-[#F7F4EE] p-4 text-xs text-[#646057]">
                Ainda sem armadilhas registadas nesta cadeira. Quando marcares{' '}
                <span className="font-medium text-[#A63A3A]">✗ Tropecei</span> no rodapé, o erro
                entra aqui em 2 segundos.
              </p>
            ) : (
              <ul className="divide-y divide-[#EFEAE0] border-y border-[#EFEAE0]">
                {courseVaccines.map((entry) => (
                  <li key={entry.id} className="py-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm leading-relaxed text-[#1C1B18]">
                          {entry.text}
                        </p>
                        {entry.exerciseRefs.length > 0 && (
                          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-[#646057]">
                            {entry.exerciseRefs.map((ref, idx) => (
                              <span key={`${ref.pdfPath}-${ref.exerciseLabel}-${idx}`}>
                                <span className="font-mono text-[#1C1B18]">
                                  {ref.exerciseLabel}
                                </span>{' '}
                                · {ref.pdfTitle} (pág. {ref.page})
                              </span>
                            ))}
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        <span
                          className={`font-mono text-xs tabular-nums ${
                            entry.count > 1
                              ? 'font-semibold text-[#A63A3A]'
                              : 'text-[#646057]'
                          }`}
                        >
                          ×{entry.count}
                        </span>
                        <button
                          type="button"
                          onClick={() => onIncrementVaccine(entry.id)}
                          title="Tropecei outra vez neste erro"
                          aria-label={`Incrementar reincidência de: ${entry.text}`}
                          className="flex h-6 w-6 items-center justify-center rounded border border-[#E5DFD3] text-[#646057] transition-colors hover:border-[#9C3535] hover:text-[#9C3535]"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveVaccine(entry.id)}
                          title="Remover da Folha de Vacina"
                          aria-label={`Remover armadilha: ${entry.text}`}
                          className="flex h-6 w-6 items-center justify-center rounded border border-transparent text-[#8E897E] transition-colors hover:text-[#A63A3A]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Section B: Pending exercises ("~ Com ajuda" / "✗ Tropecei") */}
          <div className="mt-7">
            <h3 className="mb-2.5 text-xs font-medium text-[#646057]">
              Exercícios por refazer a frio ({pendingExercises.length})
            </h3>
            {pendingExercises.length === 0 ? (
              <p className="text-xs text-[#3F6A4B]">
                Nenhum exercício pendente nesta cadeira. Tudo fechado sozinho.
              </p>
            ) : (
              <ul className="divide-y divide-[#EFEAE0] border-y border-[#EFEAE0]">
                {pendingExercises.map((ex) => (
                  <li key={ex.key}>
                    <button
                      type="button"
                      onClick={() => onJumpToExercise(ex)}
                      className="flex w-full items-center justify-between gap-3 py-2.5 text-left transition-colors hover:bg-[#F7F4EE] px-2 -mx-2"
                    >
                      <div className="min-w-0">
                        <span className="font-mono text-xs font-medium text-[#1C1B18]">
                          {ex.exerciseLabel}
                        </span>
                        <span className="ml-2 text-xs text-[#646057]">
                          {ex.pdfTitle} · pág. {ex.page}
                        </span>
                      </div>
                      <span
                        className={`shrink-0 text-xs font-medium ${
                          ex.status === 'tropecei' ? 'text-[#A63A3A]' : 'text-[#B3741E]'
                        }`}
                      >
                        {ex.status === 'tropecei' ? '✗ Tropecei' : '~ Com ajuda'}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </aside>
  );
}
