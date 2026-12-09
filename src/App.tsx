import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { fetchState, fetchVault, saveState } from './lib/api';
import {
  buildColdReviewQueue,
  incrementVaccineRecurrence,
  makeExerciseKey,
  recordVaccineError,
  removeVaccineEntry,
} from './lib/vaccine';
import type {
  BancadaState,
  ExerciseRecord,
  ExerciseStatus,
  VaultCourse,
  VaultPdf,
  VaultResponse,
} from './types';
import { EntradaScreen } from './components/EntradaScreen';
import { BancadaScreen } from './components/BancadaScreen';
import type { DrawerTab } from './components/ConsultationDrawer';

type ActiveView =
  | { screen: 'entrada' }
  | {
      screen: 'bancada';
      courseId: string;
      pdfPath: string;
      page: number;
      exerciseLabel: string;
      coldReviewMode: boolean;
      initialDrawerTab?: DrawerTab | null;
    };

export default function App() {
  const [vault, setVault] = useState<VaultResponse | null>(null);
  const [state, setState] = useState<BancadaState | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshingVault, setRefreshingVault] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<ActiveView>({ screen: 'entrada' });

  const saveTimerRef = useRef<number | null>(null);

  const persistState = useCallback((next: BancadaState) => {
    setState(next);
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      void saveState(next).catch((err) => console.error('Falha ao guardar estado:', err));
    }, 250);
  }, []);

  const persistStateImmediate = useCallback((next: BancadaState) => {
    setState(next);
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
    }
    void saveState(next).catch((err) => console.error('Falha ao guardar estado:', err));
  }, []);

  const loadInitial = useCallback(async () => {
    try {
      const [vaultData, stateData] = await Promise.all([fetchVault(), fetchState()]);
      setVault(vaultData);
      setState(stateData);
      setError(null);

      // Support ?autostart=1 to jump directly into Bancada for rapid checks
      const params = new URLSearchParams(window.location.search);
      if (params.get('autostart') === '1') {
        const last = stateData.lastSession;
        const firstCourse = vaultData.courses[0];
        const firstPdf =
          firstCourse?.pdfs.find((p) => p.kind === 'ficha') ?? firstCourse?.pdfs[0];
        if (last) {
          setView({
            screen: 'bancada',
            courseId: last.courseId,
            pdfPath: last.pdfPath,
            page: last.page,
            exerciseLabel: last.exerciseLabel,
            coldReviewMode: false,
          });
        } else if (firstCourse && firstPdf) {
          setView({
            screen: 'bancada',
            courseId: firstCourse.id,
            pdfPath: firstPdf.relativePath,
            page: 1,
            exerciseLabel: 'Ex. 1.1',
            coldReviewMode: false,
          });
        }
      }
    } catch (err) {
      console.error(err);
      setError('Não foi possível ligar ao servidor local da Bancada.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInitial();
    return () => {
      if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    };
  }, [loadInitial]);

  const handleRefreshVault = async () => {
    setRefreshingVault(true);
    try {
      const vaultData = await fetchVault();
      setVault(vaultData);
    } catch (err) {
      console.error(err);
    } finally {
      setRefreshingVault(false);
    }
  };

  const coursesById = useMemo(() => {
    const map = new Map<string, VaultCourse>();
    for (const c of vault?.courses ?? []) map.set(c.id, c);
    return map;
  }, [vault]);

  const findPdf = useCallback(
    (pdfPath: string): { course: VaultCourse; pdf: VaultPdf } | null => {
      for (const c of vault?.courses ?? []) {
        const found = c.pdfs.find((p) => p.relativePath === pdfPath);
        if (found) return { course: c, pdf: found };
      }
      return null;
    },
    [vault],
  );

  const openPdfInBancada = useCallback(
    (
      pdf: VaultPdf,
      options?: {
        page?: number;
        exerciseLabel?: string;
        coldReviewMode?: boolean;
        openDrawerTab?: DrawerTab | null;
      },
    ) => {
      const targetPage = options?.page ?? 1;
      const targetLabel = options?.exerciseLabel ?? 'Ex. 1.1';
      setView({
        screen: 'bancada',
        courseId: pdf.courseId,
        pdfPath: pdf.relativePath,
        page: targetPage,
        exerciseLabel: targetLabel,
        coldReviewMode: Boolean(options?.coldReviewMode),
        initialDrawerTab: options?.openDrawerTab ?? null,
      });

      if (state) {
        persistStateImmediate({
          ...state,
          lastSession: {
            courseId: pdf.courseId,
            pdfPath: pdf.relativePath,
            pdfTitle: pdf.title,
            page: targetPage,
            exerciseLabel: targetLabel,
            updatedAt: new Date().toISOString(),
          },
        });
      }
    },
    [state, persistStateImmediate],
  );

  const handleStartColdReview = useCallback(
    (courseId: string) => {
      if (!state) return;
      const queue = buildColdReviewQueue(state.exercises, courseId);
      if (queue.length === 0) return;
      const first = queue[0];
      const located = findPdf(first.pdfPath);
      if (!located) return;
      openPdfInBancada(located.pdf, {
        page: first.page,
        exerciseLabel: first.exerciseLabel,
        coldReviewMode: true,
        openDrawerTab: null,
      });
    },
    [state, findPdf, openPdfInBancada],
  );

  const handleResumeLastSession = useCallback(() => {
    if (!state?.lastSession) return;
    const located = findPdf(state.lastSession.pdfPath);
    if (!located) return;
    openPdfInBancada(located.pdf, {
      page: state.lastSession.page,
      exerciseLabel: state.lastSession.exerciseLabel,
      coldReviewMode: false,
    });
  }, [state, findPdf, openPdfInBancada]);

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F4EE] text-sm text-[#646057]">
        A preparar a Bancada…
      </div>
    );
  }

  if (error || !vault || !state) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F7F4EE] p-6">
        <div className="max-w-md border border-[#E5DFD3] bg-[#FFFDF9] p-6 text-sm text-[#1C1B18]">
          <p className="font-serif text-lg font-medium">Bancada indisponível</p>
          <p className="mt-2 text-[#646057]">
            {error ?? 'Não foi possível carregar os dados iniciais.'}
          </p>
          <button
            type="button"
            onClick={() => void loadInitial()}
            className="mt-4 bg-[#9C3535] px-4 py-2 text-xs font-medium text-[#FFFDF9] hover:bg-[#822A2A]"
          >
            Tentar novamente
          </button>
        </div>
      </div>
    );
  }

  if (view.screen === 'bancada') {
    const activeCourse = coursesById.get(view.courseId);
    const activePdf = activeCourse?.pdfs.find((p) => p.relativePath === view.pdfPath);

    if (activeCourse && activePdf) {
      return (
        <BancadaScreen
          course={activeCourse}
          pdf={activePdf}
          page={view.page}
          exerciseLabel={view.exerciseLabel}
          state={state}
          coldReviewMode={view.coldReviewMode}
          initialDrawerTab={view.initialDrawerTab}
          onBackToEntrada={() => setView({ screen: 'entrada' })}
          onSelectPdf={(nextPdf, nextPage = 1, nextLabel = 'Ex. 1.1') => {
            openPdfInBancada(nextPdf, {
              page: nextPage,
              exerciseLabel: nextLabel,
              coldReviewMode: false,
            });
          }}
          onPageChange={(nextPage) => {
            setView((prev) =>
              prev.screen === 'bancada' ? { ...prev, page: nextPage } : prev,
            );
            persistState({
              ...state,
              lastSession: {
                courseId: activeCourse.id,
                pdfPath: activePdf.relativePath,
                pdfTitle: activePdf.title,
                page: nextPage,
                exerciseLabel: view.exerciseLabel,
                updatedAt: new Date().toISOString(),
              },
            });
          }}
          onExerciseLabelChange={(nextLabel) => {
            setView((prev) =>
              prev.screen === 'bancada' ? { ...prev, exerciseLabel: nextLabel } : prev,
            );
            persistState({
              ...state,
              lastSession: {
                courseId: activeCourse.id,
                pdfPath: activePdf.relativePath,
                pdfTitle: activePdf.title,
                page: view.page,
                exerciseLabel: nextLabel,
                updatedAt: new Date().toISOString(),
              },
            });
          }}
          onUpdateWork={(exerciseKey, patch) => {
            const existing = state.exercises[exerciseKey];
            const now = new Date().toISOString();
            const updatedRecord: ExerciseRecord = existing
              ? { ...existing, ...patch, page: view.page, updatedAt: now }
              : {
                  key: exerciseKey,
                  courseId: activeCourse.id,
                  pdfPath: activePdf.relativePath,
                  pdfTitle: activePdf.title,
                  page: view.page,
                  exerciseLabel: view.exerciseLabel,
                  status: null,
                  workText: '',
                  pastedImages: [],
                  ...patch,
                  updatedAt: now,
                };
            persistState({
              ...state,
              exercises: {
                ...state.exercises,
                [exerciseKey]: updatedRecord,
              },
            });
          }}
          onCloseExercise={({ status, vaccineText, existingVaccineId, nextExerciseLabel }) => {
            const now = new Date().toISOString();
            const key = makeExerciseKey(activePdf.relativePath, view.exerciseLabel);
            const existing = state.exercises[key];

            const closedRecord: ExerciseRecord = {
              key,
              courseId: activeCourse.id,
              pdfPath: activePdf.relativePath,
              pdfTitle: activePdf.title,
              page: view.page,
              exerciseLabel: view.exerciseLabel,
              status: status as ExerciseStatus,
              workText: existing?.workText ?? '',
              pastedImages: existing?.pastedImages ?? [],
              sketchDataUrl: existing?.sketchDataUrl,
              updatedAt: now,
            };

            let nextVaccines = state.vaccines;
            let recordedNote: string | undefined;

            if (status === 'tropecei' && vaccineText && vaccineText.trim()) {
              const res = recordVaccineError(state.vaccines, {
                courseId: activeCourse.id,
                text: vaccineText.trim(),
                existingVaccineId,
                exerciseRef: {
                  pdfPath: activePdf.relativePath,
                  pdfTitle: activePdf.title,
                  page: view.page,
                  exerciseLabel: view.exerciseLabel,
                },
                now,
              });
              nextVaccines = res.vaccines;
              recordedNote = res.entry.text;
            }

            const nextExercises = {
              ...state.exercises,
              [key]: closedRecord,
            };

            const nextSessionLog = [
              ...state.sessionLog,
              {
                id: `log-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                timestamp: now,
                courseId: activeCourse.id,
                pdfTitle: activePdf.title,
                page: view.page,
                exerciseLabel: view.exerciseLabel,
                status,
                vaccineNote: recordedNote,
              },
            ];

            // Determine next exercise target (cold review queue vs linear increment)
            let targetPdfPath = activePdf.relativePath;
            let targetPdfTitle = activePdf.title;
            let targetPage = view.page;
            let targetLabel = nextExerciseLabel;
            let stillColdReview = view.coldReviewMode;

            if (view.coldReviewMode) {
              const remaining = buildColdReviewQueue(nextExercises, activeCourse.id);
              const nextQueued =
                remaining.find((ex) => ex.key !== key) ?? remaining[0] ?? null;

              if (nextQueued) {
                const located = findPdf(nextQueued.pdfPath);
                if (located) {
                  targetPdfPath = located.pdf.relativePath;
                  targetPdfTitle = located.pdf.title;
                  targetPage = nextQueued.page;
                  targetLabel = nextQueued.exerciseLabel;
                }
              } else {
                stillColdReview = false;
              }
            }

            const nextState: BancadaState = {
              ...state,
              exercises: nextExercises,
              vaccines: nextVaccines,
              sessionLog: nextSessionLog,
              lastSession: {
                courseId: activeCourse.id,
                pdfPath: targetPdfPath,
                pdfTitle: targetPdfTitle,
                page: targetPage,
                exerciseLabel: targetLabel,
                updatedAt: now,
              },
            };

            persistStateImmediate(nextState);
            setView({
              screen: 'bancada',
              courseId: activeCourse.id,
              pdfPath: targetPdfPath,
              page: targetPage,
              exerciseLabel: targetLabel,
              coldReviewMode: stillColdReview,
            });
          }}
          onIncrementVaccine={(vaccineId) => {
            persistStateImmediate({
              ...state,
              vaccines: incrementVaccineRecurrence(state.vaccines, vaccineId),
            });
          }}
          onRemoveVaccine={(vaccineId) => {
            persistStateImmediate({
              ...state,
              vaccines: removeVaccineEntry(state.vaccines, vaccineId),
            });
          }}
          onSplitRatioChange={(ratio) => {
            persistState({
              ...state,
              uiPrefs: {
                ...state.uiPrefs,
                splitRatio: ratio,
              },
            });
          }}
          onStartColdReview={() => handleStartColdReview(activeCourse.id)}
          onExitColdReview={() =>
            setView((prev) =>
              prev.screen === 'bancada' ? { ...prev, coldReviewMode: false } : prev,
            )
          }
          onJumpToExercise={(ex) => {
            const located = findPdf(ex.pdfPath);
            if (!located) return;
            openPdfInBancada(located.pdf, {
              page: ex.page,
              exerciseLabel: ex.exerciseLabel,
              coldReviewMode: view.coldReviewMode,
            });
          }}
        />
      );
    }
  }

  return (
    <EntradaScreen
      vault={vault}
      state={state}
      refreshingVault={refreshingVault}
      onRefreshVault={() => void handleRefreshVault()}
      onOpenPdf={(pdf, options) => openPdfInBancada(pdf, options)}
      onResumeLastSession={handleResumeLastSession}
      onStartColdReview={handleStartColdReview}
    />
  );
}
