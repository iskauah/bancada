export type PdfKind = 'ficha' | 'solucao' | 'referencia' | 'outro';

export interface VaultPdf {
  /** Relative path from vault root using forward slashes */
  relativePath: string;
  /** Display filename without extension */
  title: string;
  /** Original filename with extension */
  fileName: string;
  /** Course folder name */
  courseId: string;
  /** Subfolder inside materiais/, e.g. "fichas", "soluções", "modelos SNC" or "" */
  subfolder: string;
  kind: PdfKind;
  sizeBytes: number;
  modifiedAt: string;
}

export interface VaultAssessment {
  id: string;
  courseId: string;
  title: string;
  date: string; // YYYY-MM-DD
  weight: string | null;
  daysRemaining: number;
  sourceFile: string;
}

export interface VaultCourse {
  id: string;
  name: string;
  pdfs: VaultPdf[];
  assessments: VaultAssessment[];
}

export interface VaultResponse {
  vaultPath: string;
  configuredPath: string;
  isDemoVault: boolean;
  scannedAt: string;
  courses: VaultCourse[];
  upcomingAssessments: VaultAssessment[];
}

export type ExerciseStatus = 'dominado' | 'ajuda' | 'tropecei';

export interface ExerciseRecord {
  /** Composite key: `${pdfPath}::${exerciseLabel}` */
  key: string;
  courseId: string;
  pdfPath: string;
  pdfTitle: string;
  page: number;
  exerciseLabel: string;
  status: ExerciseStatus | null;
  workText: string;
  pastedImages: string[];
  sketchDataUrl?: string;
  updatedAt: string;
}

export interface VaccineExerciseRef {
  pdfPath: string;
  pdfTitle: string;
  page: number;
  exerciseLabel: string;
}

export interface VaccineEntry {
  id: string;
  courseId: string;
  text: string;
  normalizedKey: string;
  count: number;
  exerciseRefs: VaccineExerciseRef[];
  createdAt: string;
  lastTriggeredAt: string;
}

export interface LastSession {
  courseId: string;
  pdfPath: string;
  pdfTitle: string;
  page: number;
  exerciseLabel: string;
  updatedAt: string;
}

export interface SessionLogItem {
  id: string;
  timestamp: string;
  courseId: string;
  pdfTitle: string;
  page: number;
  exerciseLabel: string;
  status: ExerciseStatus;
  vaccineNote?: string;
}

export interface BancadaState {
  version: 1;
  lastSession: LastSession | null;
  exercises: Record<string, ExerciseRecord>;
  vaccines: VaccineEntry[];
  sessionLog: SessionLogItem[];
  uiPrefs?: {
    splitRatio?: number;
    defaultSolutionByCourse?: Record<string, string>;
    defaultRefByCourse?: Record<string, string>;
  };
}
