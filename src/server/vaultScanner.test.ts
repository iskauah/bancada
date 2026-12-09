import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  classifyPdfKind,
  isIgnoredTopFolder,
  parseFrontmatter,
  resolveSafeVaultPdfPath,
  scanVault,
} from './vaultScanner';
import { ensureSampleVault } from './sampleVault';

test('isIgnoredTopFolder filters Obsidian metadata and non-course folders', () => {
  assert.equal(isIgnoredTopFolder('.obsidian'), true);
  assert.equal(isIgnoredTopFolder('Templates'), true);
  assert.equal(isIgnoredTopFolder('Excalidraw'), true);
  assert.equal(isIgnoredTopFolder('métodos de estudo'), true);
  assert.equal(isIgnoredTopFolder('Métodos de Estudo'), true);
  assert.equal(isIgnoredTopFolder('Contabilidade Financeira II'), false);
  assert.equal(isIgnoredTopFolder('Cálculo I'), false);
});

test('parseFrontmatter reads data_avaliacao and peso from YAML frontmatter', () => {
  const md = `---
titulo: 1ª Frequência
data_avaliacao: 2026-12-20
peso: 40%
---
# Notas
`;
  const fm = parseFrontmatter(md);
  assert.ok(fm);
  assert.equal(fm.data_avaliacao, '2026-12-20');
  assert.equal(fm.peso, '40%');
  assert.equal(fm.titulo, '1ª Frequência');
});

test('classifyPdfKind categorizes fichas, soluções, and modelos SNC accurately', () => {
  assert.equal(classifyPdfKind('fichas', 'Ficha 3.pdf'), 'ficha');
  assert.equal(classifyPdfKind('soluções', 'Ficha 3 - Soluções.pdf'), 'solucao');
  assert.equal(classifyPdfKind('modelos SNC', 'código de contas.pdf'), 'referencia');
  assert.equal(classifyPdfKind('slides', 'Aula 04.pdf'), 'outro');
});

test('scanVault discovers courses, upcoming assessments, and preserves subfolders while ignoring excluded dirs', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bancada-vault-test-'));
  try {
    ensureSampleVault(tmpDir);
    const { courses, upcomingAssessments } = scanVault(tmpDir);

    const courseNames = courses.map((c) => c.name);
    assert.ok(courseNames.includes('Contabilidade Financeira II'));
    assert.ok(courseNames.includes('Cálculo I'));
    assert.ok(courseNames.includes('Microeconomia'));
    assert.equal(courseNames.includes('Templates'), false);
    assert.equal(courseNames.includes('Excalidraw'), false);
    assert.equal(courseNames.includes('métodos de estudo'), false);
    assert.equal(courseNames.includes('.obsidian'), false);

    assert.equal(upcomingAssessments.length, 3);
    assert.ok(upcomingAssessments[0].daysRemaining <= upcomingAssessments[1].daysRemaining);

    const cf = courses.find((c) => c.name === 'Contabilidade Financeira II');
    assert.ok(cf);
    assert.ok(cf.pdfs.some((p) => p.subfolder === 'fichas'));
    assert.ok(cf.pdfs.some((p) => p.subfolder === 'soluções'));
    assert.ok(cf.pdfs.some((p) => p.subfolder === 'modelos SNC'));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('resolveSafeVaultPdfPath prevents path traversal and non-PDF access', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bancada-sec-test-'));
  try {
    ensureSampleVault(tmpDir);

    const validRel = 'Contabilidade Financeira II/materiais/modelos SNC/código de contas.pdf';
    const resolved = resolveSafeVaultPdfPath(tmpDir, validRel);
    assert.ok(resolved);
    assert.ok(resolved.endsWith('código de contas.pdf'));

    // Traversal attempts
    assert.equal(resolveSafeVaultPdfPath(tmpDir, '../../../etc/passwd'), null);
    assert.equal(resolveSafeVaultPdfPath(tmpDir, '../../../etc/passwd.pdf'), null);
    assert.equal(
      resolveSafeVaultPdfPath(tmpDir, 'Contabilidade Financeira II/1ª Frequência - Inventários e IVA.md'),
      null,
    );
    assert.equal(resolveSafeVaultPdfPath(tmpDir, 'file\0.pdf'), null);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
