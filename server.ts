import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ensureSampleVault } from './src/server/sampleVault';
import { resolveSafeVaultPdfPath, scanVault } from './src/server/vaultScanner';
import { readStateFile, validateIncomingState, writeStateFile } from './src/server/stateStore';
import type { VaultResponse } from './src/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DEFAULT_VAULT_PATH = 'c:\\Users\\iskau\\Documents\\Insights\\faculdade';
const CONFIGURED_VAULT_PATH = process.env.VAULT_PATH?.trim() || DEFAULT_VAULT_PATH;
const SAMPLE_VAULT_PATH = path.resolve(__dirname, 'sample-vault');
const STATE_FILE_PATH = path.resolve(
  __dirname,
  process.env.BANCADA_STATE_PATH?.trim() || './data/bancada.json',
);
const PORT = Number(process.env.PORT || 3000);

function getActiveVault(): { vaultPath: string; isDemoVault: boolean } {
  if (fs.existsSync(CONFIGURED_VAULT_PATH) && fs.statSync(CONFIGURED_VAULT_PATH).isDirectory()) {
    return { vaultPath: path.resolve(CONFIGURED_VAULT_PATH), isDemoVault: false };
  }
  ensureSampleVault(SAMPLE_VAULT_PATH);
  return { vaultPath: SAMPLE_VAULT_PATH, isDemoVault: true };
}

async function startServer() {
  const app = express();

  // Allow pasted paper-notebook photos & canvas sketches in state payload (up to 12MB)
  app.use(express.json({ limit: '12mb' }));

  // 1. Discover courses, upcoming assessments, and PDFs directly from local Obsidian vault
  app.get('/api/vault', (_req, res) => {
    try {
      const { vaultPath, isDemoVault } = getActiveVault();
      const { courses, upcomingAssessments } = scanVault(vaultPath);
      const payload: VaultResponse = {
        vaultPath,
        configuredPath: CONFIGURED_VAULT_PATH,
        isDemoVault,
        scannedAt: new Date().toISOString(),
        courses,
        upcomingAssessments,
      };
      res.setHeader('Cache-Control', 'no-store');
      res.json(payload);
    } catch (err) {
      console.error('Erro ao ler vault:', err);
      res.status(500).json({ error: 'Não foi possível ler a pasta do vault.' });
    }
  });

  // 2. Stream local PDFs directly without copying or modifying them (with HTTP Range support)
  app.get('/api/pdf', (req, res) => {
    const relPath = typeof req.query.path === 'string' ? req.query.path : '';
    const { vaultPath } = getActiveVault();
    const safePath = resolveSafeVaultPdfPath(vaultPath, relPath);

    if (!safePath) {
      res.status(404).json({ error: 'Ficheiro PDF não encontrado ou fora do vault.' });
      return;
    }

    const stat = fs.statSync(safePath);
    const totalSize = stat.size;
    const range = req.headers.range;

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('X-Content-Type-Options', 'nosniff');

    if (range) {
      const match = range.match(/bytes=(\d*)-(\d*)/);
      if (!match) {
        res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
        return;
      }
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const end = match[2] ? Math.min(Number.parseInt(match[2], 10), totalSize - 1) : totalSize - 1;
      if (Number.isNaN(start) || Number.isNaN(end) || start > end || start >= totalSize) {
        res.status(416).setHeader('Content-Range', `bytes */${totalSize}`).end();
        return;
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${totalSize}`);
      res.setHeader('Content-Length', String(end - start + 1));
      fs.createReadStream(safePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(totalSize));
    fs.createReadStream(safePath).pipe(res);
  });

  // 3. Read & persist lightweight Bancada state outside the Obsidian vault (./data/bancada.json)
  app.get('/api/state', (_req, res) => {
    try {
      const { isDemoVault } = getActiveVault();
      const state = readStateFile(STATE_FILE_PATH, isDemoVault);
      res.setHeader('Cache-Control', 'no-store');
      res.json(state);
    } catch (err) {
      console.error('Erro ao ler estado:', err);
      res.status(500).json({ error: 'Não foi possível ler o estado local.' });
    }
  });

  app.put('/api/state', (req, res) => {
    try {
      const validated = validateIncomingState(req.body);
      if (!validated) {
        res.status(400).json({ error: 'Estrutura de estado inválida.' });
        return;
      }
      writeStateFile(STATE_FILE_PATH, validated);
      res.json({ ok: true, savedAt: new Date().toISOString() });
    } catch (err) {
      console.error('Erro ao guardar estado:', err);
      res.status(500).json({ error: 'Não foi possível guardar o estado local.' });
    }
  });

  // Mount Vite dev middleware in development or static dist/ in production
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    const { vaultPath, isDemoVault } = getActiveVault();
    console.log(
      `Bancada ativa em http://localhost:${PORT} · Vault: ${vaultPath}${isDemoVault ? ' (demonstração)' : ''}`,
    );
  });
}

startServer().catch((err) => {
  console.error('Falha ao arrancar a Bancada:', err);
  process.exit(1);
});
