import type { NoteStatus, NoteType } from './types';

export const TYPE_META: Record<NoteType, { label: string; cls: string; dot: string }> = {
  incident: {
    label: 'Incidente',
    cls: 'bg-red-500/15 text-red-600 dark:text-red-400 border-red-500/30',
    dot: 'bg-red-500',
  },
  '1on1': {
    label: '1:1',
    cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-400 border-sky-500/30',
    dot: 'bg-sky-500',
  },
  meeting: {
    label: 'Reunión',
    cls: 'bg-violet-500/15 text-violet-700 dark:text-violet-400 border-violet-500/30',
    dot: 'bg-violet-500',
  },
  snippet: {
    label: 'Snippet',
    cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30',
    dot: 'bg-amber-500',
  },
  note: {
    label: 'Nota',
    cls: 'bg-ink-500/15 text-ink-600 dark:text-ink-300 border-ink-500/30',
    dot: 'bg-ink-400',
  },
};

export const STATUS_META: Record<NoteStatus, { label: string; icon: string }> = {
  pinned: { label: 'Fijada', icon: '📌' },
  inbox: { label: 'Bandeja', icon: '📥' },
  archived: { label: 'Archivada', icon: '🗄️' },
};

export function parseTags(tags: string): string[] {
  return tags
    .split(',')
    .map((t) => t.trim())
    .filter(Boolean);
}

export function parseEntity(entity: string): { kind: 'repo' | 'person' | 'none'; label: string } | null {
  if (!entity) return null;
  const [kind, ...rest] = entity.split(':');
  if (kind !== 'repo' && kind !== 'person') return { kind: 'none', label: entity };
  return { kind, label: rest.join(':') || entity };
}

export function relativeDate(iso: string): string {
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return iso;
  const diffMs = then - Date.now();
  const abs = Math.abs(diffMs);
  const mins = Math.round(abs / 60_000);
  const hours = Math.round(abs / 3_600_000);
  const days = Math.round(abs / 86_400_000);
  const future = diffMs > 0;
  let out: string;
  if (mins < 1) return 'ahora mismo';
  if (mins < 60) out = `${mins} min`;
  else if (hours < 24) out = `${hours} h`;
  else if (days < 30) out = `${days} día${days === 1 ? '' : 's'}`;
  else {
    const months = Math.round(days / 30);
    out = `${months} mes${months === 1 ? '' : 'es'}`;
  }
  return future ? `en ${out}` : `hace ${out}`;
}

export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('es-ES', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  return `${(n / 1024).toFixed(1)} KB`;
}

const KNOWN_ENTITIES = ['repo:tinto', 'repo:pagos-api', 'person:sofia'];

export function knownEntities(): string[] {
  return KNOWN_ENTITIES;
}
