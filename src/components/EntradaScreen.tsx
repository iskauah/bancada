import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Check,
  Copy,
  FileText,
  FolderOpen,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';
import type { BancadaState, VaultAssessment, VaultCourse, VaultPdf, VaultResponse } from '../types';
import {
  buildColdReviewQueue,
  countCourseOpenItems,
  formatDaysRemainingPt,
  formatObsidianSummaryMarkdown,
  formatShortDatePt,
  sortVaccinesByRecurrence,
} from '../lib/vaccine';

export interface EntradaScreenProps {
  vault: VaultResponse;
  state: BancadaState;
  refreshingVault: boolean;
  onRefreshVault: () => void;
  onOpenPdf: (pdf: VaultPdf, options?: { page?: number; exerciseLabel?: string; openDrawerTab?: 'solucoes' | 'consulta' | 'vacina' }) => void;
  onResumeLastSession: () => void;
  onStartColdReview: (courseId: string) => void;
}

export function EntradaScreen({
  vault,
  state,
  refreshingVault,
  onRefreshVault,
  onOpenPdf,
  onResumeLastSession,
  onStartColdReview,
}: EntradaScreenProps) {
  const [selectedCourseId, setSelectedCourseId] = useState<string>(
    state.lastSession?.courseId ?? vault.courses[0]?.id ?? 'all',
  );
  const [expandedVaccineCourseId, setExpandedVaccineCourseId] = useState<string | null>(null);
  const [copiedCourseId, setCopiedCourseId] = useState<string | null>(null);

  const coursesById = useMemo(() => {
    const map = new Map<string, VaultCourse>();
    for (const c of vault.courses) map.set(c.id, c);
    return map;
  }, [vault.courses]);

  // Verify lastSession PDF still exists in vault
  const resumablePdf = useMemo(() => {
    if (!state.lastSession) return null;
    for (const course of vault.courses) {
      const found = course.pdfs.find((p) => p.relativePath === state.lastSession?.pdfPath);
      if (found) return found;
    }
    return null;
  }, [state.lastSession, vault.courses]);

  // Fallback primary sheet if there is no previous session yet
  const fallbackPrimaryPdf = useMemo(() => {
    const firstCourseId = vault.upcomingAssessments[0]?.courseId ?? vault.courses[0]?.id;
    const course = firstCourseId ? coursesById.get(firstCourseId) : vault.courses[0];
    if (!course) return null;
    return course.pdfs.find((p) => p.kind === 'ficha') ?? course.pdfs[0] ?? null;
  }, [vault, coursesById]);

  const filteredPdfs = useMemo(() => {
    if (selectedCourseId === 'all') {
      return vault.courses.flatMap((c) => c.pdfs);
    }
    return coursesById.get(selectedCourseId)?.pdfs ?? [];
  }, [selectedCourseId, vault.courses, coursesById]);

  // Group PDFs cleanly by subfolder while keeping fichas first
  const groupedPdfs = useMemo(() => {
    const groups = new Map<string, VaultPdf[]>();
    for (const pdf of filteredPdfs) {
      const label = pdf.subfolder || 'materiais';
      const existing = groups.get(label) ?? [];
      existing.push(pdf);
      groups.set(label, existing);
    }
    const order = (name: string) => {
      const low = name.toLowerCase();
      if (low.includes('ficha')) return 0;
      if (low.includes('soluc')) return 1;
      if (low.includes('modelo') || low.includes('formul') || low.includes('snc')) return 2;
      return 3;
    };
    return Array.from(groups.entries()).sort((a, b) => {
      const diff = order(a[0]) - order(b[0]);
      return diff !== 0 ? diff : a[0].localeCompare(b[0], 'pt-PT');
    });
  }, [filteredPdfs]);

  const handleOpenCourseBancada = (assessment: VaultAssessment) => {
    const course = coursesById.get(assessment.courseId);
    if (!course || course.pdfs.length === 0) return;
    // Prefer last session PDF of this course if available, else first ficha
    const preferred =
      (state.lastSession?.courseId === course.id &&
        course.pdfs.find((p) => p.relativePath === state.lastSession?.pdfPath)) ||
      course.pdfs.find((p) => p.kind === 'ficha') ||
      course.pdfs[0];
    onOpenPdf(preferred, {
      page:
        state.lastSession?.pdfPath === preferred.relativePath
          ? state.lastSession.page
          : 1,
      exerciseLabel:
        state.lastSession?.pdfPath === preferred.relativePath
          ? state.lastSession.exerciseLabel
          : 'Ex. 1.1',
    });
  };

  const handleCopyCourseSummary = async (courseId: string) => {
    const md = formatObsidianSummaryMarkdown({
      courseName: courseId,
      sessionLog: state.sessionLog,
      vaccines: state.vaccines,
      pendingExercises: buildColdReviewQueue(state.exercises, courseId),
    });
    try {
      await navigator.clipboard.writeText(md);
    } catch {
      // Fallback for restricted clipboard contexts
      const ta = document.createElement('textarea');
      ta.value = md;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopiedCourseId(courseId);
    window.setTimeout(() => setCopiedCourseId(null), 2200);
  };

  return (
    <div className="min-h-screen bg-[#F7F4EE] text-[#1C1B18]">
      {/* Minimal 3-zone editorial header */}
      <header className="border-b border-[#E5DFD3] bg-[#F7F4EE]">
        <div className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-8 px-6">
          <span className="font-serif text-xl font-medium tracking-tight text-[#1C1B18] whitespace-nowrap shrink-0">
            Bancada
          </span>

          <div className="hidden items-center gap-2 text-xs text-[#646057] sm:flex truncate">
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-[#646057]" />
            <span className="truncate font-mono text-[11px]" title={vault.vaultPath}>
              {vault.isDemoVault ? 'Vault de demonstração local' : vault.vaultPath}
            </span>
          </div>

          <button
            type="button"
            onClick={onRefreshVault}
            disabled={refreshingVault}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#646057] transition-colors hover:text-[#1C1B18] whitespace-nowrap shrink-0 disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${refreshingVault ? 'animate-spin' : ''}`} />
            Reler vault
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-10 sm:py-12">
        {/* Editorial title */}
        <section className="mb-10">
          <h1
            className="font-serif text-3xl font-medium tracking-tight text-[#1C1B18] sm:text-4xl"
            style={{ textWrap: 'balance' }}
          >
            O que vais treinar agora?
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-[#646057]">
            Abre uma ficha diretamente do teu vault Obsidian, resolve sem distrações e guarda cada
            armadilha na tua Folha de Vacina.
          </p>
        </section>

        {/* 1. Primary Resume Card — "Continuar de onde parei" */}
        <section className="mb-12" aria-labelledby="retoma-heading">
          {resumablePdf && state.lastSession ? (
            <div className="flex flex-col justify-between gap-6 border border-[#E5DFD3] bg-[#FFFDF9] p-6 sm:flex-row sm:items-center sm:p-7">
              <div className="min-w-0">
                <p
                  id="retoma-heading"
                  className="text-xs font-medium text-[#9C3535]"
                >
                  Continuar de onde parei
                </p>
                <h2 className="mt-1.5 truncate font-serif text-xl font-medium text-[#1C1B18] sm:text-2xl">
                  {state.lastSession.pdfTitle}
                </h2>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#646057]">
                  <span>{state.lastSession.courseId}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono tabular-nums">
                    Página {state.lastSession.page}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono font-medium text-[#1C1B18]">
                    {state.lastSession.exerciseLabel}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={onResumeLastSession}
                className="inline-flex shrink-0 items-center justify-center gap-2 bg-[#9C3535] px-5 py-2.5 text-sm font-medium text-[#FFFDF9] transition-colors hover:bg-[#822A2A] whitespace-nowrap"
              >
                Retomar bancada
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : fallbackPrimaryPdf ? (
            <div className="flex flex-col justify-between gap-6 border border-[#E5DFD3] bg-[#FFFDF9] p-6 sm:flex-row sm:items-center sm:p-7">
              <div className="min-w-0">
                <p id="retoma-heading" className="text-xs font-medium text-[#9C3535]">
                  Começar sessão
                </p>
                <h2 className="mt-1.5 truncate font-serif text-xl font-medium text-[#1C1B18] sm:text-2xl">
                  {fallbackPrimaryPdf.title}
                </h2>
                <p className="mt-2 text-xs text-[#646057]">
                  {fallbackPrimaryPdf.courseId} · {fallbackPrimaryPdf.subfolder || 'materiais'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onOpenPdf(fallbackPrimaryPdf, { page: 1, exerciseLabel: 'Ex. 1.1' })}
                className="inline-flex shrink-0 items-center justify-center gap-2 bg-[#9C3535] px-5 py-2.5 text-sm font-medium text-[#FFFDF9] transition-colors hover:bg-[#822A2A] whitespace-nowrap"
              >
                Abrir bancada
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="border border-[#E5DFD3] bg-[#FFFDF9] p-6 text-sm text-[#646057]">
              Não foram encontrados ficheiros PDF em <code className="font-mono">materiais/</code>{' '}
              no vault configurado.
            </div>
          )}
        </section>

        {/* 2. Upcoming Assessments — "Próximas frequências" */}
        <section className="mb-12" aria-labelledby="frequencias-heading">
          <div className="mb-4 flex flex-col gap-1 border-b border-[#E5DFD3] pb-2.5 sm:flex-row sm:items-baseline sm:justify-between">
            <h2
              id="frequencias-heading"
              className="font-serif text-lg font-medium text-[#1C1B18]"
            >
              Próximas frequências
            </h2>
            <span className="text-xs text-[#646057]">
              Lidas automaticamente do frontmatter do vault
            </span>
          </div>

          {vault.upcomingAssessments.length === 0 ? (
            <p className="py-6 text-sm text-[#646057]">
              Nenhuma avaliação futura encontrada com <code className="font-mono">data_avaliacao</code>{' '}
              nas notas do vault.
            </p>
          ) : (
            <div className="divide-y divide-[#E5DFD3] border-b border-[#E5DFD3]">
              {vault.upcomingAssessments.map((assessment) => {
                const counts = countCourseOpenItems(state, assessment.courseId);
                const course = coursesById.get(assessment.courseId);
                const hasPdfs = (course?.pdfs.length ?? 0) > 0;
                const isExpanded = expandedVaccineCourseId === assessment.id;
                const courseVaccines = sortVaccinesByRecurrence(state.vaccines, assessment.courseId);
                const coldQueue = buildColdReviewQueue(state.exercises, assessment.courseId);

                return (
                  <div key={assessment.id} className="py-4">
                    <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                          <h3 className="font-serif text-base font-medium text-[#1C1B18]">
                            {assessment.title}
                          </h3>
                          <span className="text-xs text-[#646057]">
                            {assessment.courseId}
                          </span>
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[#646057]">
                          <span
                            className={`font-mono tabular-nums ${
                              assessment.daysRemaining <= 10 ? 'font-medium text-[#9C3535]' : ''
                            }`}
                          >
                            {formatDaysRemainingPt(assessment.daysRemaining)}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">
                            {formatShortDatePt(assessment.date)}
                          </span>
                          {assessment.weight && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">
                                Peso {assessment.weight}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenCourseBancada(assessment)}
                          disabled={!hasPdfs}
                          className="inline-flex items-center gap-1.5 border border-[#1C1B18] bg-[#FFFDF9] px-3.5 py-2 text-xs font-medium text-[#1C1B18] transition-colors hover:bg-[#1C1B18] hover:text-[#FFFDF9] disabled:opacity-40 whitespace-nowrap"
                        >
                          <BookOpen className="h-3.5 w-3.5" />
                          Abrir Bancada
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setExpandedVaccineCourseId(isExpanded ? null : assessment.id)
                          }
                          aria-expanded={isExpanded}
                          className={`inline-flex items-center gap-1.5 border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
                            isExpanded
                              ? 'border-[#9C3535] bg-[#F7ECEC] text-[#9C3535]'
                              : 'border-[#E5DFD3] bg-[#FFFDF9] text-[#1C1B18] hover:border-[#D4CCB9]'
                          }`}
                        >
                          <ShieldAlert className="h-3.5 w-3.5 text-[#9C3535]" />
                          <span>Folha de Vacina</span>
                          <span className="font-mono text-[#646057] tabular-nums">
                            · {counts.pendingExercises} por fechar
                          </span>
                        </button>
                      </div>
                    </div>

                    {/* Expanded inline Folha de Vacina preview & direct "Refazer erros a frio" */}
                    {isExpanded && (
                      <div className="mt-4 border border-[#E5DFD3] bg-[#FFFDF9] p-5">
                        <div className="flex flex-col justify-between gap-3 border-b border-[#EFEAE0] pb-3.5 sm:flex-row sm:items-center">
                          <div>
                            <p className="font-serif text-sm font-medium text-[#1C1B18]">
                              Folha de Vacina — {assessment.courseId}
                            </p>
                            <p className="mt-0.5 text-xs text-[#646057]">
                              {courseVaccines.length}{' '}
                              {courseVaccines.length === 1 ? 'armadilha registada' : 'armadilhas registadas'}
                              {' · '}
                              {coldQueue.length}{' '}
                              {coldQueue.length === 1 ? 'exercício por fechar a frio' : 'exercícios por fechar a frio'}
                            </p>
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => void handleCopyCourseSummary(assessment.courseId)}
                              className="inline-flex items-center gap-1.5 border border-[#E5DFD3] bg-[#F7F4EE] px-3 py-1.5 text-xs text-[#1C1B18] transition-colors hover:border-[#D4CCB9] whitespace-nowrap"
                            >
                              {copiedCourseId === assessment.courseId ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-[#3F6A4B]" />
                                  Resumo copiado
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5 text-[#646057]" />
                                  Copiar resumo para Obsidian / IA
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => onStartColdReview(assessment.courseId)}
                              disabled={coldQueue.length === 0}
                              className="inline-flex items-center gap-1.5 bg-[#9C3535] px-3.5 py-1.5 text-xs font-medium text-[#FFFDF9] transition-colors hover:bg-[#822A2A] disabled:opacity-40 whitespace-nowrap"
                            >
                              Refazer erros a frio ({coldQueue.length})
                              <ArrowRight className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>

                        <div className="mt-4 grid gap-6 md:grid-cols-2">
                          <div>
                            <h4 className="mb-2 text-xs font-medium text-[#646057]">
                              Armadilhas a não repetir no exame
                            </h4>
                            {courseVaccines.length === 0 ? (
                              <p className="text-xs text-[#646057]">
                                Ainda não registaste armadilhas nesta cadeira.
                              </p>
                            ) : (
                              <ul className="space-y-2 text-xs">
                                {courseVaccines.map((entry) => (
                                  <li
                                    key={entry.id}
                                    className="flex items-baseline justify-between gap-3 border-b border-[#F2EDE3] pb-2 last:border-b-0"
                                  >
                                    <span className="leading-relaxed text-[#1C1B18]">
                                      {entry.text}
                                    </span>
                                    {entry.count > 1 && (
                                      <span className="shrink-0 font-mono text-[11px] font-medium text-[#A63A3A] tabular-nums">
                                        ×{entry.count}
                                      </span>
                                    )}
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>

                          <div>
                            <h4 className="mb-2 text-xs font-medium text-[#646057]">
                              Exercícios marcados (Com ajuda / Tropecei)
                            </h4>
                            {coldQueue.length === 0 ? (
                              <p className="text-xs text-[#3F6A4B]">
                                Todos os exercícios desta cadeira estão fechados sozinho.
                              </p>
                            ) : (
                              <ul className="space-y-1.5 text-xs">
                                {coldQueue.map((ex) => {
                                  const pdfObj = course?.pdfs.find(
                                    (p) => p.relativePath === ex.pdfPath,
                                  );
                                  return (
                                    <li key={ex.key}>
                                      <button
                                        type="button"
                                        disabled={!pdfObj}
                                        onClick={() => {
                                          if (pdfObj) {
                                            onOpenPdf(pdfObj, {
                                              page: ex.page,
                                              exerciseLabel: ex.exerciseLabel,
                                            });
                                          }
                                        }}
                                        className="flex w-full items-center justify-between gap-2 rounded px-2 py-1.5 text-left transition-colors hover:bg-[#F7F4EE] disabled:opacity-50"
                                      >
                                        <span className="truncate text-[#1C1B18]">
                                          <span className="font-mono font-medium">
                                            {ex.exerciseLabel}
                                          </span>{' '}
                                          <span className="text-[#646057]">
                                            · {ex.pdfTitle} (pág. {ex.page})
                                          </span>
                                        </span>
                                        <span
                                          className={`shrink-0 text-[11px] font-medium ${
                                            ex.status === 'tropecei'
                                              ? 'text-[#A63A3A]'
                                              : 'text-[#B3741E]'
                                          }`}
                                        >
                                          {ex.status === 'tropecei' ? '✗ Tropecei' : '~ Com ajuda'}
                                        </span>
                                      </button>
                                    </li>
                                  );
                                })}
                              </ul>
                            )}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* 3. Quick Access to Sheets — "Acesso rápido a fichas" */}
        <section aria-labelledby="fichas-heading">
          <div className="mb-4 flex flex-col justify-between gap-3 border-b border-[#E5DFD3] pb-3 sm:flex-row sm:items-end">
            <h2
              id="fichas-heading"
              className="font-serif text-lg font-medium text-[#1C1B18]"
            >
              Acesso rápido a fichas
            </h2>

            {/* Functional course filter tabs */}
            <div
              role="tablist"
              aria-label="Filtrar fichas por cadeira"
              className="flex flex-wrap items-center gap-1"
            >
              {vault.courses.map((course) => {
                const active = selectedCourseId === course.id;
                return (
                  <button
                    key={course.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setSelectedCourseId(course.id)}
                    className={`px-3 py-1.5 text-xs transition-colors whitespace-nowrap ${
                      active
                        ? 'bg-[#1C1B18] font-medium text-[#FFFDF9]'
                        : 'text-[#646057] hover:bg-[#EFEAE0] hover:text-[#1C1B18]'
                    }`}
                  >
                    {course.name}
                  </button>
                );
              })}
              {vault.courses.length > 1 && (
                <button
                  type="button"
                  role="tab"
                  aria-selected={selectedCourseId === 'all'}
                  onClick={() => setSelectedCourseId('all')}
                  className={`px-3 py-1.5 text-xs transition-colors whitespace-nowrap ${
                    selectedCourseId === 'all'
                      ? 'bg-[#1C1B18] font-medium text-[#FFFDF9]'
                      : 'text-[#646057] hover:bg-[#EFEAE0] hover:text-[#1C1B18]'
                  }`}
                >
                  Todas
                </button>
              )}
            </div>
          </div>

          {groupedPdfs.length === 0 ? (
            <p className="py-6 text-sm text-[#646057]">
              Nenhum PDF encontrado na pasta <code className="font-mono">materiais/</code> desta
              cadeira.
            </p>
          ) : (
            <div className="space-y-6">
              {groupedPdfs.map(([folderName, pdfs]) => (
                <div key={folderName}>
                  <h3 className="mb-2 font-mono text-[11px] font-medium text-[#646057]">
                    materiais/{folderName}
                  </h3>
                  <div className="divide-y divide-[#E5DFD3] border-y border-[#E5DFD3] bg-[#FFFDF9]">
                    {pdfs.map((pdf) => {
                      const courseExercises = Object.values(state.exercises).filter(
                        (ex) => ex.pdfPath === pdf.relativePath,
                      );
                      const doneCount = courseExercises.filter(
                        (ex) => ex.status === 'dominado',
                      ).length;
                      const openCount = courseExercises.filter(
                        (ex) => ex.status === 'ajuda' || ex.status === 'tropecei',
                      ).length;

                      return (
                        <button
                          key={pdf.relativePath}
                          type="button"
                          onClick={() =>
                            onOpenPdf(pdf, {
                              page:
                                state.lastSession?.pdfPath === pdf.relativePath
                                  ? state.lastSession.page
                                  : 1,
                              exerciseLabel:
                                state.lastSession?.pdfPath === pdf.relativePath
                                  ? state.lastSession.exerciseLabel
                                  : 'Ex. 1.1',
                            })
                          }
                          className="group flex w-full items-center justify-between gap-4 px-4 py-3 text-left transition-colors hover:bg-[#F7F4EE]"
                        >
                          <div className="flex min-w-0 items-center gap-3">
                            <FileText className="h-4 w-4 shrink-0 text-[#8E897E] transition-colors group-hover:text-[#9C3535]" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-medium text-[#1C1B18]">
                                {pdf.title}
                              </p>
                              {selectedCourseId === 'all' && (
                                <p className="text-xs text-[#646057]">{pdf.courseId}</p>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center gap-3 text-xs text-[#646057]">
                            {(doneCount > 0 || openCount > 0) && (
                              <span className="font-mono text-[11px] tabular-nums">
                                {doneCount > 0 && (
                                  <span className="text-[#3F6A4B]">✓ {doneCount}</span>
                                )}
                                {doneCount > 0 && openCount > 0 && ' · '}
                                {openCount > 0 && (
                                  <span className="text-[#A63A3A]">{openCount} por rever</span>
                                )}
                              </span>
                            )}
                            <ArrowRight className="h-3.5 w-3.5 text-[#BFB6A4] transition-transform group-hover:translate-x-0.5 group-hover:text-[#9C3535]" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
