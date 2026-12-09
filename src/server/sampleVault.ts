import fs from 'node:fs';
import path from 'node:path';

/**
 * Encodes a UTF-8 Portuguese string into a PDF literal string using WinAnsiEncoding
 * octal escapes for accented characters (á, é, í, ó, ú, ã, õ, ç, â, ê, ô, à, º, ª, € -> EUR).
 */
function encodePdfWinAnsi(input: string): string {
  const sanitized = input
    .replaceAll('€', 'EUR')
    .replaceAll('–', '-')
    .replaceAll('—', '-')
    .replaceAll('’', "'")
    .replaceAll('‘', "'")
    .replaceAll('“', '"')
    .replaceAll('”', '"')
    .replaceAll('×', 'x')
    .replaceAll('÷', '/')
    .replaceAll('→', '->')
    .replaceAll('≤', '<=')
    .replaceAll('≥', '>=');

  let out = '';
  for (let i = 0; i < sanitized.length; i++) {
    const code = sanitized.charCodeAt(i);
    const ch = sanitized[i];
    if (ch === '\\' || ch === '(' || ch === ')') {
      out += '\\' + ch;
    } else if (code >= 32 && code <= 126) {
      out += ch;
    } else if (code >= 160 && code <= 255) {
      // Latin-1 / WinAnsi 0xA0..0xFF share identical code points for Portuguese chars
      out += '\\' + code.toString(8).padStart(3, '0');
    } else {
      out += ' ';
    }
  }
  return out;
}

interface PdfPageSpec {
  heading: string;
  subheading?: string;
  lines: string[];
}

/**
 * Builds a valid, crisp, multi-page PDF 1.4 document with searchable vector Helvetica text.
 */
export function buildSimplePdfBuffer(title: string, pages: PdfPageSpec[]): Buffer {
  const objects: string[] = [];

  // Object 1: Catalog
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');

  // Placeholder for Object 2 (Pages) - filled once page object IDs are known
  objects.push('');

  // Object 3: Regular Font (Helvetica, WinAnsiEncoding)
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');

  // Object 4: Bold Font (Helvetica-Bold, WinAnsiEncoding)
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const pageIds: number[] = [];

  for (let pIndex = 0; pIndex < pages.length; pIndex++) {
    const page = pages[pIndex];
    const commands: string[] = [];

    // Header rule & running header
    commands.push('0.45 0.43 0.39 rg');
    commands.push('BT /F1 9 Tf 54 792 Td (' + encodePdfWinAnsi(title) + ') Tj ET');
    commands.push(
      'BT /F1 9 Tf 490 792 Td (' +
        encodePdfWinAnsi(`Pág. ${pIndex + 1} / ${pages.length}`) +
        ') Tj ET',
    );
    commands.push('0.84 0.81 0.76 RG 0.7 w 54 782 m 541 782 l S');

    // Page title
    let y = 752;
    commands.push('0.11 0.105 0.095 rg');
    commands.push('BT /F2 16 Tf 54 ' + y + ' Td (' + encodePdfWinAnsi(page.heading) + ') Tj ET');
    y -= 22;

    if (page.subheading) {
      commands.push('0.39 0.37 0.34 rg');
      commands.push('BT /F1 10.5 Tf 54 ' + y + ' Td (' + encodePdfWinAnsi(page.subheading) + ') Tj ET');
      y -= 24;
    } else {
      y -= 10;
    }

    // Body lines
    for (const rawLine of page.lines) {
      if (y < 64) break;
      if (rawLine === '') {
        y -= 12;
        continue;
      }
      if (rawLine.startsWith('## ')) {
        y -= 6;
        commands.push('0.61 0.21 0.21 rg');
        commands.push(
          'BT /F2 12 Tf 54 ' + y + ' Td (' + encodePdfWinAnsi(rawLine.slice(3)) + ') Tj ET',
        );
        y -= 19;
      } else if (rawLine.startsWith('**') && rawLine.endsWith('**')) {
        commands.push('0.11 0.105 0.095 rg');
        commands.push(
          'BT /F2 10.5 Tf 54 ' + y + ' Td (' + encodePdfWinAnsi(rawLine.slice(2, -2)) + ') Tj ET',
        );
        y -= 17;
      } else {
        commands.push('0.14 0.135 0.125 rg');
        commands.push('BT /F1 10.5 Tf 54 ' + y + ' Td (' + encodePdfWinAnsi(rawLine) + ') Tj ET');
        y -= 16;
      }
    }

    const stream = commands.join('\n');
    const streamObjId = objects.length + 1;
    objects.push(
      `<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`,
    );

    const pageObjId = objects.length + 1;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${streamObjId} 0 R >>`,
    );
    pageIds.push(pageObjId);
  }

  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  // Assemble PDF binary with exact byte offsets
  const chunks: string[] = ['%PDF-1.4\n'];
  const offsets: number[] = [0];
  let currentOffset = Buffer.byteLength(chunks[0], 'latin1');

  for (let i = 0; i < objects.length; i++) {
    offsets.push(currentOffset);
    const objStr = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    chunks.push(objStr);
    currentOffset += Buffer.byteLength(objStr, 'latin1');
  }

  const xrefOffset = currentOffset;
  chunks.push(`xref\n0 ${objects.length + 1}\n`);
  chunks.push('0000000000 65535 f \n');
  for (let i = 1; i <= objects.length; i++) {
    chunks.push(String(offsets[i]).padStart(10, '0') + ' 00000 n \n');
  }
  chunks.push(
    `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  return Buffer.from(chunks.join(''), 'latin1');
}

function futureIsoDate(daysAhead: number): string {
  const d = new Date();
  d.setHours(12, 0, 0, 0);
  d.setDate(d.getDate() + daysAhead);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function writeFileEnsureDir(filePath: string, content: string | Buffer): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content);
}

/**
 * Ensures a realistic Portuguese university sample vault exists at `targetDir`
 * so the application works out-of-the-box with real PDFs when VAULT_PATH is absent.
 */
export function ensureSampleVault(targetDir: string): void {
  const markerFile = path.join(targetDir, '.sample-vault-v1');
  if (fs.existsSync(markerFile)) {
    return;
  }

  fs.mkdirSync(targetDir, { recursive: true });

  // Ignored top-level folders (just like a real Obsidian vault)
  writeFileEnsureDir(path.join(targetDir, '.obsidian', 'app.json'), '{"vimMode":false}\n');
  writeFileEnsureDir(
    path.join(targetDir, 'Templates', 'Avaliação.md'),
    '---\ndata_avaliacao: 2099-01-01\npeso: 0%\n---\n',
  );
  writeFileEnsureDir(path.join(targetDir, 'Excalidraw', 'Esquema.md'), '# Desenho\n');
  writeFileEnsureDir(
    path.join(targetDir, 'métodos de estudo', 'Revisão.md'),
    '# Método de estudo\n',
  );

  // =========================================================================
  // 1. Contabilidade Financeira II
  // =========================================================================
  const cfDir = path.join(targetDir, 'Contabilidade Financeira II');
  writeFileEnsureDir(
    path.join(cfDir, '1ª Frequência - Inventários e IVA.md'),
    `---\ntitulo: 1ª Frequência — Inventários e IVA\ndata_avaliacao: ${futureIsoDate(8)}\npeso: 40%\n---\n\n# 1ª Frequência\n\nMatéria: NCRF 18 (Inventários), Sistema de Inventário Permanente, IVA dedutível e liquidado.\n`,
  );

  writeFileEnsureDir(
    path.join(cfDir, 'materiais', 'fichas', 'Ficha 3 - Inventários e IVA.pdf'),
    buildSimplePdfBuffer('Contabilidade Financeira II — Ficha 3', [
      {
        heading: 'Ficha Prática 3 — Inventários e IVA',
        subheading: 'Sistema de Inventário Permanente (SIP) · Fórmula de custeio CMP e FIFO',
        lines: [
          '## Ex. 1.1 — Compra de mercadorias com desconto comercial',
          'A sociedade Alfa, Lda. adquiriu em 04/03 a prazo (Fatura nº 412):',
          '- 200 unidades da Mercadoria A ao preço unitário de 25,00 EUR (+ IVA à taxa normal de 23%).',
          '- Desconto comercial de quantidade incluído na fatura: 5%.',
          '- Despesas de transporte a cargo do comprador (Fatura nº 88): 180,00 EUR + IVA (23%).',
          '',
          'Pedido: Efetue os lançamentos no Diário Geral em Sistema de Inventário Permanente.',
          '',
          '## Ex. 1.2 — Devolução de compras e nota de crédito',
          'Em 07/03, a Alfa, Lda. devolveu 20 unidades da Mercadoria A por defeito de fabrico,',
          'recebendo a Nota de Crédito nº 19 com regularização de IVA a favor do Estado.',
          '',
          'Pedido: Registe a devolução na conta 317 e o respetivo acerto na subconta 24342.',
        ],
      },
      {
        heading: 'Ficha Prática 3 — Continuação',
        subheading: 'Vendas, Custo das Mercadorias Vendidas e Apuramento do IVA',
        lines: [
          '## Ex. 1.3 — Venda a pronto pagamento com desconto financeiro',
          'Em 12/03, venda de 110 unidades da Mercadoria A a 42,00 EUR/unidade (+ IVA 23%),',
          'com desconto de pronto pagamento de 2% concedido na fatura.',
          'Nota: Calcule o custo unitário ponderado após a devolução do Ex. 1.2.',
          '',
          '## Ex. 1.4 — Regularização de quebras anormais e perdas por imparidade',
          'No final do mês detetou-se um sinistro não segurado que inutilizou 15 unidades',
          'da Mercadoria A. O valor realizável líquido das restantes unidades baixou para 22,50 EUR.',
          '',
          'Pedido:',
          'a) Registe a quebra anormal (conta 382 -> 6842) e analise o impacto no CMVMC.',
          'b) Determine e contabilize a perda por imparidade em inventários (NCRF 18).',
        ],
      },
      {
        heading: 'Ficha Prática 3 — Apuramento do IVA',
        subheading: 'Fecho mensal da conta 243 (IVA)',
        lines: [
          '## Ex. 2.1 — Apuramento do IVA do período',
          'Considerando exclusivamente as operações dos exercícios 1.1 a 1.4:',
          '1. Transfira os saldos das subcontas 2432, 2433 e 2434 para a conta 2435 (IVA - Apuramento).',
          '2. Determine se existe IVA a pagar (2436) ou IVA a recuperar (2437).',
          '3. Indique a data limite de entrega da Declaração Periódica do IVA.',
        ],
      },
    ]),
  );

  writeFileEnsureDir(
    path.join(cfDir, 'materiais', 'soluções', 'Ficha 3 - Soluções.pdf'),
    buildSimplePdfBuffer('Contabilidade Financeira II — Soluções Ficha 3', [
      {
        heading: 'Soluções — Ficha Prática 3',
        subheading: 'Atenção: confira apenas o exercício já tentado',
        lines: [
          '## Solução Ex. 1.1',
          '**Valor líquido da fatura:** 200 x 25,00 x (1 - 0,05) = 4.750,00 EUR',
          'IVA dedutível (23%): 1.092,50 EUR | Total Fornecedor: 5.842,50 EUR',
          'Lançamento 1: D 311 (4.750,00) + D 24321 (1.092,50) / C 2211 (5.842,50)',
          'Transporte (integra custo do inventário - NCRF 18):',
          'Lançamento 2: D 311 (180,00) + D 24323 (41,40) / C 2211 (221,40)',
          'Entrada em armazém (SIP): D 32 (4.930,00) / C 311 (4.930,00) -> Custo unit. = 24,65 EUR',
          '',
          '## Solução Ex. 1.2',
          '**Devolução de 20 unidades:** 20 x 23,75 = 475,00 EUR (sem transporte)',
          'IVA regularizado a favor do Estado (24342): 475,00 x 0,23 = 109,25 EUR',
          'Lançamento: D 2211 (584,25) / C 317 (475,00) + C 24342 (109,25)',
          'Saída de armazém: D 317 (475,00) / C 32 (475,00)',
          'Novo custo unitário (180 un.): (4.930,00 - 475,00) / 180 = 24,75 EUR/un.',
        ],
      },
      {
        heading: 'Soluções — Ficha Prática 3 (cont.)',
        subheading: 'Vendas, Quebras Anormais e Imparidade',
        lines: [
          '## Solução Ex. 1.3',
          '**Venda bruta:** 110 x 42,00 = 4.620,00 EUR | Desc. financeiro 2%: 92,40 EUR',
          'Base tributável IVA: 4.620,00 - 92,40 = 4.527,60 EUR | IVA liquidado (23%): 1.041,35 EUR',
          'Nota: Em SNC, desconto financeiro vai a 682 (não abate a 711).',
          'D 12 (5.568,95) + D 682 (92,40) / C 711 (4.620,00) + C 24331 (1.041,35)',
          'CMVMC: D 611 (2.722,50) / C 32 (2.722,50) [110 un. x 24,75 EUR]',
          '',
          '## Solução Ex. 1.4',
          '**a) Quebra anormal (15 un.):** 15 x 24,75 = 371,25 EUR',
          'D 382 (371,25) / C 32 (371,25) e D 6842 (371,25) / C 382 (371,25)',
          'Atenção: quebra anormal NUNCA vai a 61 (CMVMC).',
          '**b) Imparidade nas restantes 55 un.:** Custo 24,75 vs VRL 22,50 -> perda 2,25/un.',
          '55 x 2,25 = 123,75 EUR -> D 652 (123,75) / C 329 (123,75)',
        ],
      },
    ]),
  );

  writeFileEnsureDir(
    path.join(cfDir, 'materiais', 'modelos SNC', 'código de contas.pdf'),
    buildSimplePdfBuffer('SNC — Código de Contas (Extrato de Consulta)', [
      {
        heading: 'Código de Contas SNC — Classes 1, 2 e 3',
        subheading: 'Consulta rápida para resolução de fichas e frequências',
        lines: [
          '## Classe 1 — Meios Financeiros Líquidos',
          '11  Caixa',
          '12  Depósitos à ordem',
          '13  Outros depósitos bancários',
          '',
          '## Classe 2 — Contas a Receber e a Pagar',
          '21  Clientes (211 Clientes c/c · 212 Clientes - títulos a receber · 219 Perdas por imparidade)',
          '22  Fornecedores (221 Fornecedores c/c · 228 Adiantamentos a fornecedores)',
          '23  Pessoal (231 Remunerações a pagar · 232 Adiantamentos)',
          '24  Estado e outros entes públicos (ver página 2 para detalhe IVA)',
          '',
          '## Classe 3 — Inventários e Ativos Biológicos',
          '31  Compras (311 Mercadorias · 312 Matérias-primas · 317 Devoluções · 318 Descontos)',
          '32  Mercadorias (329 Perdas por imparidade acumuladas)',
          '38  Reclassificação e regularização de inventários (382 Mercadorias)',
        ],
      },
      {
        heading: 'Código de Contas SNC — Subcontas de IVA (243)',
        subheading: 'Imposto sobre o Valor Acrescentado — Movimento e Apuramento',
        lines: [
          '## Conta 243 — Imposto sobre o Valor Acrescentado (IVA)',
          '2431  IVA - Suportado',
          '2432  IVA - Dedutível',
          '      24321  Existências / Inventários',
          '      24322  Ativos fixos tangíveis / Investimentos',
          '      24323  Outros bens e serviços (ex.: transportes, FSE)',
          '2433  IVA - Liquidado',
          '      24331  Operações gerais',
          '      24332  Autoconsumos e operações gratuitas',
          '2434  IVA - Regularizações',
          '      24341  Mensais a favor do sujeito passivo',
          '      24342  Mensais a favor do Estado (ex.: devoluções de compras)',
          '2435  IVA - Apuramento',
          '2436  IVA - A pagar (saldo credor da 2435)',
          '2437  IVA - A recuperar (saldo devedor da 2435)',
        ],
      },
      {
        heading: 'Código de Contas SNC — Classes 6 e 7',
        subheading: 'Gastos e Rendimentos mais frequentes em frequência',
        lines: [
          '## Classe 6 — Gastos',
          '61  Custo das mercadorias vendidas e das matérias consumidas (CMVMC)',
          '62  Fornecimentos e serviços externos (FSE)',
          '63  Gastos com o pessoal',
          '65  Perdas por imparidade (652 Em inventários)',
          '68  Outros gastos (682 Descontos de pronto pagamento concedidos · 6842 Sinistros)',
          '',
          '## Classe 7 — Rendimentos',
          '71  Vendas (711 Mercadorias · 717 Devoluções de vendas · 718 Descontos comerciais)',
          '72  Prestações de serviços',
          '78  Outros rendimentos (782 Descontos de pronto pagamento obtidos)',
        ],
      },
    ]),
  );

  // =========================================================================
  // 2. Cálculo I
  // =========================================================================
  const calcDir = path.join(targetDir, 'Cálculo I');
  writeFileEnsureDir(
    path.join(calcDir, '2ª Frequência - Primitivas e Integrais.md'),
    `---\ntitulo: 2ª Frequência — Primitivas e Integrais\ndata_avaliacao: ${futureIsoDate(15)}\npeso: 35%\n---\n\n# 2ª Frequência\n\nPrimitivação imediata, por partes, substituição e Teorema Fundamental do Cálculo.\n`,
  );

  writeFileEnsureDir(
    path.join(calcDir, 'materiais', 'fichas', 'Ficha 5 - Primitivas e Integrais.pdf'),
    buildSimplePdfBuffer('Cálculo I — Ficha 5', [
      {
        heading: 'Ficha 5 — Primitivação e Cálculo Integral',
        subheading: 'Primitivação imediata, por partes e mudança de variável',
        lines: [
          '## Ex. 1.1 — Primitivas imediatas',
          'Determine uma primitiva para cada uma das seguintes funções:',
          'a) f(x) = 3x^2 - 4/x + e^(2x)',
          'b) g(x) = sen(3x) / (1 + cos(3x))',
          '',
          '## Ex. 1.2 — Primitivação por partes',
          'Calcule a primitiva indefinida de:',
          'a) P(x * e^(-x))',
          'b) P(x^2 * ln(x))',
          'Sugestão: Escolha u = ln(x) na alínea b) para simplificar a derivada.',
          '',
          '## Ex. 1.3 — Integral definido e área',
          'Calcule o integral definido de f(x) = x / sqrt(1 + x^2) no intervalo [0, sqrt(3)].',
        ],
      },
      {
        heading: 'Ficha 5 — Integrais Impróprios e Aplicações',
        subheading: 'Convergência e Teorema Fundamental do Cálculo',
        lines: [
          '## Ex. 2.1 — Derivada de função definida por integral',
          'Considere F(x) = integral de 1 até x^2 de ln(t) dt, para x > 0.',
          'Calcule F\'(x) e determine os intervalos de monotonia de F.',
          '',
          '## Ex. 2.2 — Estudo da convergência',
          'Analise a convergência do integral impróprio de 1 a +infinito de 1 / (x * (ln x)^2) dx.',
        ],
      },
    ]),
  );

  writeFileEnsureDir(
    path.join(calcDir, 'materiais', 'soluções', 'Ficha 5 - Soluções.pdf'),
    buildSimplePdfBuffer('Cálculo I — Soluções Ficha 5', [
      {
        heading: 'Soluções — Ficha 5 (Cálculo I)',
        subheading: 'Resolução abreviada passo a passo',
        lines: [
          '## Solução Ex. 1.1',
          'a) F(x) = x^3 - 4*ln|x| + (1/2)*e^(2x) + C',
          'b) Como (1 + cos(3x))\' = -3*sen(3x), vem: -(1/3)*ln|1 + cos(3x)| + C',
          '',
          '## Solução Ex. 1.2',
          'a) u = x, v\' = e^(-x) -> -x*e^(-x) - e^(-x) + C = -(x + 1)*e^(-x) + C',
          'b) u = ln(x), v\' = x^2 -> (x^3/3)*ln(x) - x^3/9 + C',
          '',
          '## Solução Ex. 1.3',
          'Substituição t = 1 + x^2 (dt = 2x dx). Novos limites: x=0 -> t=1; x=sqrt(3) -> t=4.',
          'Integral = (1/2) * [2*sqrt(t)]_1^4 = sqrt(4) - sqrt(1) = 2 - 1 = 1.',
        ],
      },
    ]),
  );

  writeFileEnsureDir(
    path.join(calcDir, 'materiais', 'formulários', 'tabela de derivadas e limites notáveis.pdf'),
    buildSimplePdfBuffer('Cálculo I — Formulário Oficial', [
      {
        heading: 'Tabela de Derivadas e Regras de Primitivação',
        subheading: 'Formulário de consulta rápida',
        lines: [
          '## Derivadas Elementares',
          '(x^a)\' = a * x^(a - 1)                (e^u)\' = u\' * e^u',
          '(ln|u|)\' = u\' / u                      (a^u)\' = u\' * a^u * ln(a)',
          '(sen u)\' = u\' * cos u                  (cos u)\' = -u\' * sen u',
          '(tg u)\' = u\' * sec^2(u)                (arctg u)\' = u\' / (1 + u^2)',
          '',
          '## Primitivação por Partes',
          'P(u * v\') = u * v - P(u\' * v)',
          'Regra LIATE para escolha de u: Logarítmica, Inversa trig., Algébrica, Trigonométrica, Exponencial.',
        ],
      },
      {
        heading: 'Limites Notáveis e Teorema Fundamental',
        subheading: 'Indeterminações frequentes em exame',
        lines: [
          '## Limites Notáveis',
          'lim (x -> 0) sen(x) / x = 1',
          'lim (x -> 0) (e^x - 1) / x = 1',
          'lim (x -> 0) ln(1 + x) / x = 1',
          'lim (x -> +inf) (1 + k/x)^x = e^k',
          'lim (x -> +inf) ln(x) / x^p = 0  (para p > 0)',
          '',
          '## Teorema Fundamental do Cálculo (Regra de Leibniz)',
          'Se F(x) = integral de a até g(x) de f(t) dt, então F\'(x) = f(g(x)) * g\'(x).',
        ],
      },
    ]),
  );

  // =========================================================================
  // 3. Microeconomia
  // =========================================================================
  const microDir = path.join(targetDir, 'Microeconomia');
  writeFileEnsureDir(
    path.join(microDir, 'Exame Época Normal.md'),
    `---\ntitulo: Exame Época Normal\ndata_avaliacao: ${futureIsoDate(23)}\npeso: 50%\n---\n\n# Exame de Microeconomia\n\nTeoria do consumidor, elasticidades, produção, custos e concorrência perfeita.\n`,
  );

  writeFileEnsureDir(
    path.join(microDir, 'materiais', 'fichas', 'Ficha 4 - Escolha Ótima do Consumidor.pdf'),
    buildSimplePdfBuffer('Microeconomia — Ficha 4', [
      {
        heading: 'Ficha 4 — Escolha Ótima do Consumidor',
        subheading: 'Utilidade Cobb-Douglas, TMS e Elasticidade-Preço da Procura',
        lines: [
          '## Ex. 1.1 — Cabaz ótimo em preferências Cobb-Douglas',
          'Um consumidor apresenta função de utilidade U(x, y) = x^(1/3) * y^(2/3).',
          'O rendimento disponível é R = 180 EUR, com preços px = 3 EUR e py = 6 EUR.',
          '',
          'a) Escreva a restrição orçamental e determine a Taxa Marginal de Substituição (TMS).',
          'b) Calcule o cabaz ótimo (x*, y*) e o nível máximo de utilidade.',
          '',
          '## Ex. 1.2 — Efeito Substituição e Efeito Rendimento (Slutsky)',
          'Suponha agora que o preço do bem x sobe para px\' = 6 EUR.',
          'Decomponha a variação total na procura de x em efeito substituição e efeito rendimento.',
        ],
      },
    ]),
  );

  writeFileEnsureDir(
    path.join(microDir, 'materiais', 'soluções', 'Ficha 4 - Soluções.pdf'),
    buildSimplePdfBuffer('Microeconomia — Soluções Ficha 4', [
      {
        heading: 'Soluções — Ficha 4 (Microeconomia)',
        subheading: 'Verificação de resultados',
        lines: [
          '## Solução Ex. 1.1',
          'a) Restrição: 3x + 6y = 180. TMS = Umg_x / Umg_y = (1/3 * y) / (2/3 * x) = y / (2x).',
          'b) Condição de tangência: y / (2x) = 3 / 6 = 1/2 -> y = x.',
          'Substituindo na restrição: 3x + 6x = 180 -> 9x = 180 -> x* = 20, y* = 20.',
          '',
          '## Solução Ex. 1.2',
          'Rendimento compensado de Slutsky: R\' = 6(20) + 6(20) = 240 EUR.',
          'Cabaz intermédio: x_s = (1/3)*(240/6) = 13,33 -> ES = 13,33 - 20 = -6,67.',
          'Cabaz final: x_f = (1/3)*(180/6) = 10 -> ER = 10 - 13,33 = -3,33.',
        ],
      },
    ]),
  );

  fs.writeFileSync(markerFile, new Date().toISOString());
}
