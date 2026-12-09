import type {
  BancadaState,
  ExerciseRecord,
  SessionLogItem,
  VaccineEntry,
  VaccineExerciseRef,
  VaultPdf,
} from '../types';

export function makeExerciseKey(pdfPath: string, exerciseLabel: string): string {
  return `${pdfPath}::${exerciseLabel.trim()}`;
}

export function normalizeVaccineKey(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export interface RecordVaccineParams {
  courseId: string;
  text: string;
  existingVaccineId?: string;
  exerciseRef?: VaccineExerciseRef;
  now?: string;
}

function mergeExerciseRef(
  refs: VaccineExerciseRef[],
  nextRef?: VaccineExerciseRef,
): VaccineExerciseRef[] {
  if (!nextRef) return refs;
  const exists = refs.some(
    (r) => r.pdfPath === nextRef.pdfPath && r.exerciseLabel === nextRef.exerciseLabel,
  );
  if (exists) return refs;
  return [...refs, nextRef];
}

/**
 * Adds a new trap to the Folha de Vacina or increments the recurrence counter (x2, x3...)
 * when matching an existing entry by explicit ID or normalized text within the same course.
 */
export function recordVaccineError(
  vaccines: VaccineEntry[],
  params: RecordVaccineParams,
): { vaccines: VaccineEntry[]; entry: VaccineEntry; incremented: boolean } {
  const now = params.now ?? new Date().toISOString();
  const trimmedText = params.text.trim();
  const normalizedKey = normalizeVaccineKey(trimmedText);

  const matchIndex = vaccines.findIndex((v) => {
    if (v.courseId !== params.courseId) return false;
    if (params.existingVaccineId && v.id === params.existingVaccineId) return true;
    return normalizedKey.length > 0 && v.normalizedKey === normalizedKey;
  });

  if (matchIndex >= 0) {
    const existing = vaccines[matchIndex];
    const updated: VaccineEntry = {
      ...existing,
      count: existing.count + 1,
      exerciseRefs: mergeExerciseRef(existing.exerciseRefs, params.exerciseRef),
      lastTriggeredAt: now,
    };
    const nextList = [...vaccines];
    nextList[matchIndex] = updated;
    return { vaccines: nextList, entry: updated, incremented: true };
  }

  const created: VaccineEntry = {
    id: `vac-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    courseId: params.courseId,
    text: trimmedText,
    normalizedKey,
    count: 1,
    exerciseRefs: params.exerciseRef ? [params.exerciseRef] : [],
    createdAt: now,
    lastTriggeredAt: now,
  };

  return {
    vaccines: [created, ...vaccines],
    entry: created,
    incremented: false,
  };
}

export function incrementVaccineRecurrence(
  vaccines: VaccineEntry[],
  vaccineId: string,
  now = new Date().toISOString(),
): VaccineEntry[] {
  return vaccines.map((v) =>
    v.id === vaccineId ? { ...v, count: v.count + 1, lastTriggeredAt: now } : v,
  );
}

export function removeVaccineEntry(vaccines: VaccineEntry[], vaccineId: string): VaccineEntry[] {
  return vaccines.filter((v) => v.id !== vaccineId);
}

/**
 * Returns vaccine entries for a course sorted by highest recurrence first, then most recent.
 */
export function sortVaccinesByRecurrence(
  vaccines: VaccineEntry[],
  courseId: string,
): VaccineEntry[] {
  return vaccines
    .filter((v) => v.courseId === courseId)
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return b.lastTriggeredAt.localeCompare(a.lastTriggeredAt);
    });
}

/**
 * Returns exercises for a course still needing cold review ("tropecei" first, then "ajuda").
 */
export function buildColdReviewQueue(
  exercises: Record<string, ExerciseRecord>,
  courseId: string,
): ExerciseRecord[] {
  return Object.values(exercises)
    .filter((ex) => ex.courseId === courseId && (ex.status === 'tropecei' || ex.status === 'ajuda'))
    .sort((a, b) => {
      if (a.status !== b.status) {
        return a.status === 'tropecei' ? -1 : 1;
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
}

export function countCourseOpenItems(
  state: BancadaState,
  courseId: string,
): { pendingExercises: number; vaccineNotes: number; totalAlerts: number } {
  const pendingExercises = buildColdReviewQueue(state.exercises, courseId).length;
  const vaccineNotes = state.vaccines.filter((v) => v.courseId === courseId).length;
  return {
    pendingExercises,
    vaccineNotes,
    totalAlerts: pendingExercises,
  };
}

/**
 * Predicts the next exercise label cleanly when closing an exercise.
 * Examples:
 * - "Ex. 1.4" -> "Ex. 1.5"
 * - "Ex. 3" -> "Ex. 4"
 * - "Ex. 2.1a" -> "Ex. 2.1b"
 * - "Grupo II - 3" -> "Grupo II - 4"
 */
export function incrementExerciseLabel(label: string): string {
  const trimmed = label.trim();
  if (!trimmed) return 'Ex. 1.1';

  // Case 1: ends with a single lowercase letter after a digit (e.g., "Ex. 1.2a" -> "Ex. 1.2b")
  const letterSuffix = trimmed.match(/^(.*\d)([a-y])$/);
  if (letterSuffix) {
    const nextChar = String.fromCharCode(letterSuffix[2].charCodeAt(0) + 1);
    return `${letterSuffix[1]}${nextChar}`;
  }

  // Case 2: ends with digits (e.g., "Ex. 1.4" -> "Ex. 1.5")
  const numSuffix = trimmed.match(/^(.*?)(\d+)$/);
  if (numSuffix) {
    const nextNum = Number.parseInt(numSuffix[2], 10) + 1;
    return `${numSuffix[1]}${nextNum}`;
  }

  return `${trimmed} (seg.)`;
}

/**
 * Finds the best matching solution PDF for a given worksheet PDF within the same course.
 */
export function findMatchingSolutionPdf(
  coursePdfs: VaultPdf[],
  currentPdf: VaultPdf | null,
): VaultPdf | null {
  const solutions = coursePdfs.filter((p) => p.kind === 'solucao');
  if (solutions.length === 0) return null;
  if (!currentPdf) return solutions[0];

  const currentNorm = normalizeVaccineKey(currentPdf.title);
  // Look for shared number tokens like "ficha 3" or "3"
  const fichaNumMatch = currentNorm.match(/ficha\s+(\d+)/) ?? currentNorm.match(/\b(\d+)\b/);
  if (fichaNumMatch) {
    const num = fichaNumMatch[1];
    const matched = solutions.find((s) => {
      const sNorm = normalizeVaccineKey(s.title);
      return sNorm.includes(`ficha ${num}`) || new RegExp(`\\b${num}\\b`).test(sNorm);
    });
    if (matched) return matched;
  }

  return solutions[0];
}

/**
 * Finds the default reference PDF (Formulário / Código de Contas / SNC) for a course.
 */
export function findDefaultReferencePdf(coursePdfs: VaultPdf[]): VaultPdf | null {
  const refs = coursePdfs.filter((p) => p.kind === 'referencia');
  if (refs.length > 0) return refs[0];
  const others = coursePdfs.filter((p) => p.kind !== 'solucao');
  return others[0] ?? coursePdfs[0] ?? null;
}

export function formatDaysRemainingPt(days: number): string {
  if (days <= 0) return 'Hoje';
  if (days === 1) return 'Amanhã';
  return `Faltam ${days} dias`;
}

export function formatShortDatePt(isoDate: string): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  const dt = new Date(y, m - 1, d);
  return new Intl.DateTimeFormat('pt-PT', {
    day: 'numeric',
    month: 'short',
  }).format(dt);
}

export interface ObsidianSummaryParams {
  courseName: string;
  pdfTitle?: string;
  sessionLog: SessionLogItem[];
  vaccines: VaccineEntry[];
  pendingExercises: ExerciseRecord[];
  date?: Date;
}

/**
 * Generates clean pt-PT Markdown ready to paste into an Obsidian session note or tutor chat.
 */
export function formatObsidianSummaryMarkdown(params: ObsidianSummaryParams): string {
  const dt = params.date ?? new Date();
  const dateStr = new Intl.DateTimeFormat('pt-PT', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(dt);

  const courseLogs = params.sessionLog.filter((item) => item.courseId === params.courseName);
  const statusSymbol: Record<string, string> = {
    dominado: '[x] Fechei sozinho',
    ajuda: '[-] Com ajuda',
    tropecei: '[!] Tropecei',
  };

  const lines: string[] = [];
  lines.push(`## Sessão Bancada — ${params.courseName} (${dateStr})`);
  if (params.pdfTitle) {
    lines.push(`**Ficha:** ${params.pdfTitle}`);
  }
  lines.push('');

  lines.push('### Exercícios trabalhados');
  if (courseLogs.length > 0) {
    for (const item of courseLogs) {
      const note = item.vaccineNote ? ` — *Armadilha:* ${item.vaccineNote}` : '';
      lines.push(
        `- ${statusSymbol[item.status]} **${item.exerciseLabel}** (${item.pdfTitle}, pág. ${item.page})${note}`,
      );
    }
  } else if (params.pendingExercises.length > 0) {
    for (const ex of params.pendingExercises) {
      const sym = ex.status ? statusSymbol[ex.status] : '[-] Em curso';
      lines.push(
        `- ${sym} **${ex.exerciseLabel}** (${ex.pdfTitle}, pág. ${ex.page})`,
      );
    }
  } else {
    lines.push('- *(Nenhum exercício fechado nesta sessão)*');
  }

  const courseVaccines = sortVaccinesByRecurrence(params.vaccines, params.courseName);
  lines.push('');
  lines.push('### Folha de Vacina (não repetir no exame)');
  if (courseVaccines.length > 0) {
    for (const v of courseVaccines) {
      const mult = v.count > 1 ? ` (×${v.count})` : '';
      lines.push(`- ${v.text}${mult}`);
    }
  } else {
    lines.push('- *(Sem erros registados para esta cadeira)*');
  }

  return lines.join('\n');
}
