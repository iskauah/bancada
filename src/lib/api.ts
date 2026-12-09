import type { BancadaState, VaultResponse } from '../types';

export async function fetchVault(): Promise<VaultResponse> {
  const res = await fetch('/api/vault', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Não foi possível ler o vault local.');
  }
  return res.json() as Promise<VaultResponse>;
}

export async function fetchState(): Promise<BancadaState> {
  const res = await fetch('/api/state', { cache: 'no-store' });
  if (!res.ok) {
    throw new Error('Não foi possível carregar o estado da Bancada.');
  }
  return res.json() as Promise<BancadaState>;
}

export async function saveState(state: BancadaState): Promise<void> {
  const res = await fetch('/api/state', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  });
  if (!res.ok) {
    throw new Error('Não foi possível guardar o estado local.');
  }
}

export function getPdfStreamUrl(relativePath: string): string {
  return `/api/pdf?path=${encodeURIComponent(relativePath)}`;
}
