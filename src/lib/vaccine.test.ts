import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildColdReviewQueue,
  findDefaultReferencePdf,
  findMatchingSolutionPdf,
  formatObsidianSummaryMarkdown,
  incrementExerciseLabel,
  recordVaccineError,
  sortVaccinesByRecurrence,
} from './vaccine';
import type { ExerciseRecord, VaultPdf } from '../types';

test('recordVaccineError adds new entry and increments recurrence on duplicate normalized text', () => {
  const ref1 = {
    pdfPath: 'CF/materiais/fichas/Ficha 3.pdf',
    pdfTitle: 'Ficha 3',
    page: 2,
    exerciseLabel: 'Ex. 1.3',
  };

  const first = recordVaccineError([], {
    courseId: 'Contabilidade Financeira II',
    text: 'Esqueci a subconta 24342 na devolução de compras.',
    exerciseRef: ref1,
    now: '2026-12-09T10:00:00.000Z',
  });

  assert.equal(first.incremented, false);
  assert.equal(first.vaccines.length, 1);
  assert.equal(first.entry.count, 1);

  const ref2 = {
    pdfPath: 'CF/materiais/fichas/Ficha 4.pdf',
    pdfTitle: 'Ficha 4',
    page: 1,
    exerciseLabel: 'Ex. 2.1',
  };

  // Different casing, missing accents/punctuation -> should match and increment to x2
  const second = recordVaccineError(first.vaccines, {
    courseId: 'Contabilidade Financeira II',
    text: 'esqueci a subconta 24342 na devolucao de compras',
    exerciseRef: ref2,
    now: '2026-12-09T11:00:00.000Z',
  });

  assert.equal(second.incremented, true);
  assert.equal(second.vaccines.length, 1);
  assert.equal(second.entry.count, 2);
  assert.equal(second.entry.exerciseRefs.length, 2);

  // Explicit existingVaccineId increments to x3
  const third = recordVaccineError(second.vaccines, {
    courseId: 'Contabilidade Financeira II',
    text: second.entry.text,
    existingVaccineId: second.entry.id,
    now: '2026-12-09T12:00:00.000Z',
  });

  assert.equal(third.incremented, true);
  assert.equal(third.entry.count, 3);
});

test('sortVaccinesByRecurrence orders by count desc and isolates by course', () => {
  const step1 = recordVaccineError([], {
    courseId: 'Cálculo I',
    text: 'Troquei sinal na integração por partes',
    now: '2026-12-09T09:00:00.000Z',
  });
  const step2 = recordVaccineError(step1.vaccines, {
    courseId: 'Cálculo I',
    text: 'Esqueci de mudar limites na substituição',
    now: '2026-12-09T10:00:00.000Z',
  });
  const step3 = recordVaccineError(step2.vaccines, {
    courseId: 'Cálculo I',
    text: 'Esqueci de mudar limites na substituição',
    now: '2026-12-09T11:00:00.000Z',
  });
  const step4 = recordVaccineError(step3.vaccines, {
    courseId: 'Microeconomia',
    text: 'Inverter px/py na TMS',
    now: '2026-12-09T12:00:00.000Z',
  });

  const sorted = sortVaccinesByRecurrence(step4.vaccines, 'Cálculo I');
  assert.equal(sorted.length, 2);
  assert.equal(sorted[0].count, 2);
  assert.equal(sorted[0].text, 'Esqueci de mudar limites na substituição');
  assert.equal(sorted[1].count, 1);
});

test('incrementExerciseLabel handles decimal, integer, and lettered exercises', () => {
  assert.equal(incrementExerciseLabel('Ex. 1.4'), 'Ex. 1.5');
  assert.equal(incrementExerciseLabel('Ex. 9'), 'Ex. 10');
  assert.equal(incrementExerciseLabel('Ex. 2.1a'), 'Ex. 2.1b');
  assert.equal(incrementExerciseLabel('Grupo II - 3'), 'Grupo II - 4');
});

test('buildColdReviewQueue selects only tropecei and ajuda exercises with tropecei prioritized', () => {
  const exercises: Record<string, ExerciseRecord> = {
    a: {
      key: 'a',
      courseId: 'Cálculo I',
      pdfPath: 'p1.pdf',
      pdfTitle: 'Ficha 1',
      page: 1,
      exerciseLabel: 'Ex. 1.1',
      status: 'dominado',
      workText: '',
      pastedImages: [],
      updatedAt: '2026-12-09T10:00:00Z',
    },
    b: {
      key: 'b',
      courseId: 'Cálculo I',
      pdfPath: 'p1.pdf',
      pdfTitle: 'Ficha 1',
      page: 2,
      exerciseLabel: 'Ex. 1.2',
      status: 'ajuda',
      workText: '',
      pastedImages: [],
      updatedAt: '2026-12-09T11:00:00Z',
    },
    c: {
      key: 'c',
      courseId: 'Cálculo I',
      pdfPath: 'p1.pdf',
      pdfTitle: 'Ficha 1',
      page: 3,
      exerciseLabel: 'Ex. 1.3',
      status: 'tropecei',
      workText: '',
      pastedImages: [],
      updatedAt: '2026-12-09T09:00:00Z',
    },
    d: {
      key: 'd',
      courseId: 'Microeconomia',
      pdfPath: 'm1.pdf',
      pdfTitle: 'Ficha 4',
      page: 1,
      exerciseLabel: 'Ex. 1.1',
      status: 'tropecei',
      workText: '',
      pastedImages: [],
      updatedAt: '2026-12-09T12:00:00Z',
    },
  };

  const queue = buildColdReviewQueue(exercises, 'Cálculo I');
  assert.equal(queue.length, 2);
  assert.equal(queue[0].exerciseLabel, 'Ex. 1.3');
  assert.equal(queue[1].exerciseLabel, 'Ex. 1.2');
});

test('findMatchingSolutionPdf and findDefaultReferencePdf select the right course PDFs', () => {
  const pdfs: VaultPdf[] = [
    {
      relativePath: 'CF/materiais/fichas/Ficha 3 - IVA.pdf',
      title: 'Ficha 3 - IVA',
      fileName: 'Ficha 3 - IVA.pdf',
      courseId: 'CF',
      subfolder: 'fichas',
      kind: 'ficha',
      sizeBytes: 1000,
      modifiedAt: '',
    },
    {
      relativePath: 'CF/materiais/soluções/Ficha 2 - Soluções.pdf',
      title: 'Ficha 2 - Soluções',
      fileName: 'Ficha 2 - Soluções.pdf',
      courseId: 'CF',
      subfolder: 'soluções',
      kind: 'solucao',
      sizeBytes: 1000,
      modifiedAt: '',
    },
    {
      relativePath: 'CF/materiais/soluções/Ficha 3 - Soluções.pdf',
      title: 'Ficha 3 - Soluções',
      fileName: 'Ficha 3 - Soluções.pdf',
      courseId: 'CF',
      subfolder: 'soluções',
      kind: 'solucao',
      sizeBytes: 1000,
      modifiedAt: '',
    },
    {
      relativePath: 'CF/materiais/modelos SNC/código de contas.pdf',
      title: 'código de contas',
      fileName: 'código de contas.pdf',
      courseId: 'CF',
      subfolder: 'modelos SNC',
      kind: 'referencia',
      sizeBytes: 1000,
      modifiedAt: '',
    },
  ];

  const matched = findMatchingSolutionPdf(pdfs, pdfs[0]);
  assert.equal(matched?.title, 'Ficha 3 - Soluções');

  const ref = findDefaultReferencePdf(pdfs);
  assert.equal(ref?.title, 'código de contas');
});

test('formatObsidianSummaryMarkdown produces clean pt-PT Markdown with exercises and vaccine traps', () => {
  const { vaccines } = recordVaccineError([], {
    courseId: 'Contabilidade Financeira II',
    text: 'Quebra anormal nunca vai a CMVMC (61), vai a 6842.',
    now: '2026-12-09T10:00:00Z',
  });
  const md = formatObsidianSummaryMarkdown({
    courseName: 'Contabilidade Financeira II',
    pdfTitle: 'Ficha 3 - Inventários e IVA',
    sessionLog: [
      {
        id: '1',
        timestamp: '2026-12-09T10:00:00Z',
        courseId: 'Contabilidade Financeira II',
        pdfTitle: 'Ficha 3 - Inventários e IVA',
        page: 2,
        exerciseLabel: 'Ex. 1.4',
        status: 'tropecei',
        vaccineNote: 'Quebra anormal nunca vai a CMVMC (61), vai a 6842.',
      },
    ],
    vaccines,
    pendingExercises: [],
    date: new Date('2026-12-09T12:00:00Z'),
  });

  assert.match(md, /## Sessão Bancada — Contabilidade Financeira II/);
  assert.match(md, /Ex\. 1\.4/);
  assert.match(md, /### Folha de Vacina/);
  assert.match(md, /Quebra anormal nunca vai a CMVMC/);
});
