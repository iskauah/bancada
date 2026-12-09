import fs from 'node:fs';
import path from 'node:path';
import type { BancadaState } from '../types';

export function createEmptyState(): BancadaState {
  return {
    version: 1,
    lastSession: null,
    exercises: {},
    vaccines: [],
    sessionLog: [],
    uiPrefs: {
      splitRatio: 0.52,
      defaultSolutionByCourse: {},
      defaultRefByCourse: {},
    },
  };
}

/**
 * Creates deterministic, realistic initial state ONLY when running on the demo vault
 * and no ./data/bancada.json exists yet, so the user immediately sees "Continuar de onde parei"
 * and a populated Folha de Vacina ready for cold review.
 */
export function createDemoSeedState(): BancadaState {
  const now = new Date().toISOString();
  const earlier = new Date(Date.now() - 1000 * 60 * 45).toISOString();
  const pdfPath = 'Contabilidade Financeira II/materiais/fichas/Ficha 3 - Inventários e IVA.pdf';

  return {
    version: 1,
    lastSession: {
      courseId: 'Contabilidade Financeira II',
      pdfPath,
      pdfTitle: 'Ficha 3 - Inventários e IVA',
      page: 2,
      exerciseLabel: 'Ex. 1.4',
      updatedAt: earlier,
    },
    exercises: {
      [`${pdfPath}::Ex. 1.1`]: {
        key: `${pdfPath}::Ex. 1.1`,
        courseId: 'Contabilidade Financeira II',
        pdfPath,
        pdfTitle: 'Ficha 3 - Inventários e IVA',
        page: 1,
        exerciseLabel: 'Ex. 1.1',
        status: 'dominado',
        workText:
          'Valor líquido: $200 \\times 25{,}00 \\times 0{,}95 = 4750{,}00\\,€$.\nTransporte entra no custo da mercadoria (NCRF 18).\n$$\\text{Custo unitário} = \\frac{4750 + 180}{200} = 24{,}65\\,€$$',
        pastedImages: [],
        updatedAt: earlier,
      },
      [`${pdfPath}::Ex. 1.2`]: {
        key: `${pdfPath}::Ex. 1.2`,
        courseId: 'Contabilidade Financeira II',
        pdfPath,
        pdfTitle: 'Ficha 3 - Inventários e IVA',
        page: 1,
        exerciseLabel: 'Ex. 1.2',
        status: 'ajuda',
        workText:
          'Devolução de 20 un. a $23{,}75\\,€$ (sem incluir o transporte).\nRegularização de IVA a favor do Estado na conta `24342`.',
        pastedImages: [],
        updatedAt: earlier,
      },
      [`${pdfPath}::Ex. 1.3`]: {
        key: `${pdfPath}::Ex. 1.3`,
        courseId: 'Contabilidade Financeira II',
        pdfPath,
        pdfTitle: 'Ficha 3 - Inventários e IVA',
        page: 2,
        exerciseLabel: 'Ex. 1.3',
        status: 'tropecei',
        workText:
          'Desconto financeiro de pronto pagamento (2%) sobre $4620{,}00\\,€ = 92{,}40\\,€$.\nVai à conta `682` e reduz a base tributável do IVA liquidado.',
        pastedImages: [],
        updatedAt: earlier,
      },
      ['Cálculo I/materiais/fichas/Ficha 5 - Primitivas e Integrais.pdf::Ex. 1.2']: {
        key: 'Cálculo I/materiais/fichas/Ficha 5 - Primitivas e Integrais.pdf::Ex. 1.2',
        courseId: 'Cálculo I',
        pdfPath: 'Cálculo I/materiais/fichas/Ficha 5 - Primitivas e Integrais.pdf',
        pdfTitle: 'Ficha 5 - Primitivas e Integrais',
        page: 1,
        exerciseLabel: 'Ex. 1.2',
        status: 'tropecei',
        workText:
          'Em $\\int x^2 \\ln(x)\\,dx$, escolher $u = \\ln(x)$ e $v\' = x^2$ (regra LIATE).',
        pastedImages: [],
        updatedAt: earlier,
      },
    },
    vaccines: [
      {
        id: 'vac-cf-1',
        courseId: 'Contabilidade Financeira II',
        text: 'Desconto financeiro de pronto pagamento vai à conta 682 (nunca abater à 711), mas reduz a base tributável do IVA.',
        normalizedKey:
          'desconto financeiro de pronto pagamento vai a conta 682 nunca abater a 711 mas reduz a base tributavel do iva',
        count: 2,
        exerciseRefs: [
          {
            pdfPath,
            pdfTitle: 'Ficha 3 - Inventários e IVA',
            page: 2,
            exerciseLabel: 'Ex. 1.3',
          },
        ],
        createdAt: earlier,
        lastTriggeredAt: now,
      },
      {
        id: 'vac-cf-2',
        courseId: 'Contabilidade Financeira II',
        text: 'Devolução de compras regulariza IVA a favor do Estado na subconta 24342 (não na 2432).',
        normalizedKey:
          'devolucao de compras regulariza iva a favor do estado na subconta 24342 nao na 2432',
        count: 1,
        exerciseRefs: [
          {
            pdfPath,
            pdfTitle: 'Ficha 3 - Inventários e IVA',
            page: 1,
            exerciseLabel: 'Ex. 1.2',
          },
        ],
        createdAt: earlier,
        lastTriggeredAt: earlier,
      },
      {
        id: 'vac-calc-1',
        courseId: 'Cálculo I',
        text: 'Na primitivação por partes com ln(x), escolher sempre u = ln(x) e nunca v\' = ln(x).',
        normalizedKey:
          'na primitivacao por partes com ln x escolher sempre u ln x e nunca v ln x',
        count: 2,
        exerciseRefs: [
          {
            pdfPath: 'Cálculo I/materiais/fichas/Ficha 5 - Primitivas e Integrais.pdf',
            pdfTitle: 'Ficha 5 - Primitivas e Integrais',
            page: 1,
            exerciseLabel: 'Ex. 1.2',
          },
        ],
        createdAt: earlier,
        lastTriggeredAt: now,
      },
    ],
    sessionLog: [],
    uiPrefs: {
      splitRatio: 0.52,
      defaultSolutionByCourse: {},
      defaultRefByCourse: {},
    },
  };
}

export function validateIncomingState(body: unknown): BancadaState | null {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return null;
  const candidate = body as Partial<BancadaState>;
  if (candidate.version !== 1) return null;
  if (!candidate.exercises || typeof candidate.exercises !== 'object' || Array.isArray(candidate.exercises)) {
    return null;
  }
  if (!Array.isArray(candidate.vaccines)) return null;
  if (!Array.isArray(candidate.sessionLog)) return null;

  return {
    version: 1,
    lastSession: candidate.lastSession ?? null,
    exercises: candidate.exercises,
    vaccines: candidate.vaccines,
    sessionLog: candidate.sessionLog.slice(-200),
    uiPrefs: candidate.uiPrefs ?? {},
  };
}

export function readStateFile(statePath: string, isDemoVault: boolean): BancadaState {
  if (!fs.existsSync(statePath)) {
    const initial = isDemoVault ? createDemoSeedState() : createEmptyState();
    writeStateFile(statePath, initial);
    return initial;
  }
  try {
    const raw = fs.readFileSync(statePath, 'utf8');
    const parsed = JSON.parse(raw);
    const valid = validateIncomingState(parsed);
    if (valid) return valid;
  } catch {
    // Fall back to empty state if corrupted
  }
  return createEmptyState();
}

export function writeStateFile(statePath: string, state: BancadaState): void {
  fs.mkdirSync(path.dirname(statePath), { recursive: true });
  const tmpPath = `${statePath}.tmp-${process.pid}-${Date.now()}`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf8');
  fs.renameSync(tmpPath, statePath);
}
