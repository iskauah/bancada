import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import type { PdfKind, VaultAssessment, VaultCourse, VaultPdf } from '../types';

export const IGNORED_TOP_FOLDERS = new Set([
  '.obsidian',
  'templates',
  'excalidraw',
  'metodos de estudo',
  '.git',
  '.trash',
]);

/**
 * Normalizes a folder name by stripping diacritics and lowercasing so
 * "métodos de estudo", "Métodos de Estudo", etc. are reliably matched.
 */
export function normalizeName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

export function isIgnoredTopFolder(folderName: string): boolean {
  if (folderName.startsWith('.')) return true;
  return IGNORED_TOP_FOLDERS.has(normalizeName(folderName));
}

export interface ParsedFrontmatter {
  data_avaliacao?: string;
  peso?: string | number;
  titulo?: string;
  nome?: string;
  [key: string]: unknown;
}

/**
 * Extracts YAML frontmatter from a Markdown file content safely.
 */
export function parseFrontmatter(markdown: string): ParsedFrontmatter | null {
  const match = markdown.match(/^\uFEFF?---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) return null;
  try {
    const parsed = YAML.parse(match[1]);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as ParsedFrontmatter;
    }
    return null;
  } catch {
    return null;
  }
}

export function normalizeDateString(raw: unknown): string | null {
  if (!raw) return null;
  if (raw instanceof Date && !Number.isNaN(raw.getTime())) {
    const y = raw.getFullYear();
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const d = String(raw.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
  const str = String(raw).trim();
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  }
  // Support DD/MM/YYYY or DD-MM-YYYY
  const ptMatch = str.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/);
  if (ptMatch) {
    const d = ptMatch[1].padStart(2, '0');
    const m = ptMatch[2].padStart(2, '0');
    return `${ptMatch[3]}-${m}-${d}`;
  }
  return null;
}

export function computeDaysRemaining(dateIso: string, referenceDate = new Date()): number {
  const [y, m, d] = dateIso.split('-').map(Number);
  const target = new Date(y, m - 1, d, 12, 0, 0, 0);
  const today = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0,
  );
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

export function classifyPdfKind(subfolder: string, fileName: string): PdfKind {
  const sub = normalizeName(subfolder);
  const name = normalizeName(fileName);

  if (sub.includes('soluc') || name.includes('soluc') || name.includes('resoluc')) {
    return 'solucao';
  }
  if (
    sub.includes('modelo') ||
    sub.includes('snc') ||
    sub.includes('formul') ||
    sub.includes('referen') ||
    name.includes('codigo de contas') ||
    name.includes('tabela') ||
    name.includes('formulario') ||
    name.includes('leigos')
  ) {
    return 'referencia';
  }
  if (
    sub.includes('ficha') ||
    sub.includes('exame') ||
    sub.includes('frequenc') ||
    sub.includes('exercic') ||
    name.includes('ficha') ||
    name.includes('exame') ||
    name.includes('frequencia') ||
    name.includes('teste')
  ) {
    return 'ficha';
  }
  return 'outro';
}

function toForwardSlashes(p: string): string {
  return p.split(path.sep).join('/');
}

function walkPdfs(
  dirPath: string,
  vaultRoot: string,
  materiaisRoot: string,
  courseId: string,
  out: VaultPdf[],
): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      walkPdfs(fullPath, vaultRoot, materiaisRoot, courseId, out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.pdf')) {
      try {
        const stat = fs.statSync(fullPath);
        const relFromVault = toForwardSlashes(path.relative(vaultRoot, fullPath));
        const relFromMateriais = toForwardSlashes(path.relative(materiaisRoot, dirPath));
        const subfolder = relFromMateriais === '.' ? '' : relFromMateriais;
        const title = entry.name.replace(/\.pdf$/i, '');
        out.push({
          relativePath: relFromVault,
          title,
          fileName: entry.name,
          courseId,
          subfolder,
          kind: classifyPdfKind(subfolder, entry.name),
          sizeBytes: stat.size,
          modifiedAt: stat.mtime.toISOString(),
        });
      } catch {
        // Ignore unreadable file entries
      }
    }
  }
}

function walkMarkdownAssessments(
  dirPath: string,
  vaultRoot: string,
  courseId: string,
  referenceDate: Date,
  out: VaultAssessment[],
): void {
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(dirPath, { withFileTypes: true });
  } catch {
    return;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue;
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      // Skip materiais folder when scanning markdown notes for speed
      if (normalizeName(entry.name) === 'materiais') continue;
      walkMarkdownAssessments(fullPath, vaultRoot, courseId, referenceDate, out);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith('.md')) {
      try {
        const content = fs.readFileSync(fullPath, 'utf8');
        const fm = parseFrontmatter(content);
        if (!fm || !fm.data_avaliacao) continue;
        const dateIso = normalizeDateString(fm.data_avaliacao);
        if (!dateIso) continue;
        const daysRemaining = computeDaysRemaining(dateIso, referenceDate);
        const weightRaw = fm.peso;
        const weight =
          weightRaw !== undefined && weightRaw !== null && String(weightRaw).trim() !== ''
            ? String(weightRaw).trim()
            : null;
        const title =
          (typeof fm.titulo === 'string' && fm.titulo.trim()) ||
          (typeof fm.nome === 'string' && fm.nome.trim()) ||
          entry.name.replace(/\.md$/i, '');
        const sourceFile = toForwardSlashes(path.relative(vaultRoot, fullPath));
        out.push({
          id: `${courseId}::${sourceFile}`,
          courseId,
          title,
          date: dateIso,
          weight,
          daysRemaining,
          sourceFile,
        });
      } catch {
        // Skip unreadable markdown files
      }
    }
  }
}

export function scanVault(
  vaultRoot: string,
  referenceDate = new Date(),
): { courses: VaultCourse[]; upcomingAssessments: VaultAssessment[] } {
  const courses: VaultCourse[] = [];
  const allUpcoming: VaultAssessment[] = [];

  if (!fs.existsSync(vaultRoot)) {
    return { courses, upcomingAssessments: allUpcoming };
  }

  const entries = fs.readdirSync(vaultRoot, { withFileTypes: true });

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    if (isIgnoredTopFolder(entry.name)) continue;

    const courseId = entry.name;
    const courseDir = path.join(vaultRoot, courseId);
    const pdfs: VaultPdf[] = [];

    // Locate materiais folder (case-insensitive to be friendly across Windows/Linux)
    try {
      const courseChildren = fs.readdirSync(courseDir, { withFileTypes: true });
      const materiaisEntry = courseChildren.find(
        (c) => c.isDirectory() && normalizeName(c.name) === 'materiais',
      );
      if (materiaisEntry) {
        const materiaisPath = path.join(courseDir, materiaisEntry.name);
        walkPdfs(materiaisPath, vaultRoot, materiaisPath, courseId, pdfs);
      }
    } catch {
      // Ignore unreadable course directory
    }

    pdfs.sort((a, b) => {
      if (a.subfolder !== b.subfolder) return a.subfolder.localeCompare(b.subfolder, 'pt-PT');
      return a.title.localeCompare(b.title, 'pt-PT', { numeric: true });
    });

    const assessments: VaultAssessment[] = [];
    walkMarkdownAssessments(courseDir, vaultRoot, courseId, referenceDate, assessments);

    // Keep upcoming evaluations (today or future)
    const upcomingForCourse = assessments
      .filter((a) => a.daysRemaining >= 0)
      .sort((a, b) => a.daysRemaining - b.daysRemaining);

    courses.push({
      id: courseId,
      name: courseId,
      pdfs,
      assessments: upcomingForCourse,
    });

    allUpcoming.push(...upcomingForCourse);
  }

  courses.sort((a, b) => a.name.localeCompare(b.name, 'pt-PT'));
  allUpcoming.sort((a, b) => a.daysRemaining - b.daysRemaining);

  return { courses, upcomingAssessments: allUpcoming };
}

/**
 * Resolves a relative PDF path inside the vault root strictly preventing path traversal,
 * null-byte injection, symlink escapes, and non-PDF file reads.
 */
export function resolveSafeVaultPdfPath(vaultRoot: string, requestedRelPath: string): string | null {
  if (!requestedRelPath || typeof requestedRelPath !== 'string') return null;
  if (requestedRelPath.includes('\0')) return null;

  const cleaned = requestedRelPath.replace(/^\/+/, '');
  if (!cleaned.toLowerCase().endsWith('.pdf')) return null;

  const resolvedRoot = path.resolve(vaultRoot);
  const resolvedTarget = path.resolve(resolvedRoot, cleaned);

  if (!resolvedTarget.startsWith(resolvedRoot + path.sep)) {
    return null;
  }

  if (!fs.existsSync(resolvedTarget)) {
    return null;
  }

  try {
    const realRoot = fs.realpathSync(resolvedRoot);
    const realTarget = fs.realpathSync(resolvedTarget);
    if (!realTarget.startsWith(realRoot + path.sep)) {
      return null;
    }
    const stat = fs.statSync(realTarget);
    if (!stat.isFile()) return null;
    return realTarget;
  } catch {
    return null;
  }
}
