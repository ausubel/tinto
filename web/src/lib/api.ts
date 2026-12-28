import { payloadStore, seedNotes } from './mockData';
import type {
  Digest,
  NewNoteInput,
  Note,
  NoteFilters,
  NoteType,
  Payload,
} from './types';

// ---------------------------------------------------------------------------
// Mock API layer. Replace these function bodies with real `fetch` calls to
// the REST API without touching the UI:
//   listNotes        → GET /api/notes?query=&status=&type=&entity=&tag=&limit=
//   getNote          → GET /api/notes/:id
//   getPayload       → GET /api/notes/:id/payload
//   getEntityContext → GET /api/context?entity=&days=
//   getDigest        → GET /api/digest?days=
//   createNote       → POST /api/notes
// ---------------------------------------------------------------------------

let notes: Note[] = seedNotes.map((n) => ({ ...n }));

const TYPE_KEYS: NoteType[] = ['note', '1on1', 'incident', 'meeting', 'snippet'];
const TYPE_ALIASES: Record<string, NoteType> = {
  onetoone: '1on1',
  one_on_one: '1on1',
  'one-on-one': '1on1',
};

function norm(s: string): string {
  return s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function parseTypes(type?: string): NoteType[] {
  if (!type || type === 'all') return TYPE_KEYS;
  return type
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .map((t) => (TYPE_ALIASES[t.replace(/[^a-z0-9-]/g, '')] ?? (TYPE_KEYS as string[]).includes(t) ? (t as NoteType) : t))
    .filter((t): t is NoteType => (TYPE_KEYS as string[]).includes(t));
}

function fullTextMatch(note: Note, q: string): boolean {
  const haystack = norm(
    [note.title, note.content, note.tags, note.entity, note.open_questions].join(' ')
  );
  return q
    .split(/\s+/)
    .filter(Boolean)
    .every((term) => haystack.includes(norm(term)));
}

export function orderNotes(list: Note[]): Note[] {
  return [...list].sort((a, b) => {
    if (a.status === 'pinned' && b.status !== 'pinned') return -1;
    if (b.status === 'pinned' && a.status !== 'pinned') return 1;
    return b.updated_at.localeCompare(a.updated_at);
  });
}

export async function listNotes(filters: NoteFilters = {}): Promise<Note[]> {
  const { query = '', status = 'all', type, entity = '', tag = '', limit } = filters;
  await tick(120);

  let result = notes.filter((n) => {
    if (status !== 'all' && n.status !== status) return false;
    if (entity && n.entity !== entity) return false;
    if (tag && !n.tags.split(',').map((t) => t.trim()).includes(tag)) return false;
    const types = parseTypes(type);
    if (!types.includes(n.type)) return false;
    if (query && !fullTextMatch(n, query)) return false;
    return true;
  });

  result = orderNotes(result);
  return limit != null ? result.slice(0, limit) : result;
}

export async function getNote(id: number): Promise<Note> {
  await tick(80);
  const note = notes.find((n) => n.id === id);
  if (!note) throw new ApiError(404, 'Nota no encontrada');
  return { ...note };
}

export async function getPayload(noteId: number): Promise<Payload> {
  await tick(250);
  const p = payloadStore[noteId];
  if (!p) throw new ApiError(404, 'Sin payload');
  return { ...p };
}

export async function getEntityContext(entity: string, days = 30): Promise<Note[]> {
  await tick(120);
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  return orderNotes(notes.filter((n) => n.entity === entity && n.updated_at >= since));
}

export async function getDigest(days = 7): Promise<Digest> {
  await tick(150);
  const since = new Date(Date.now() - days * 86400_000).toISOString();
  const period = notes.filter((n) => n.updated_at >= since);

  const by_type: Record<string, number> = {};
  for (const t of TYPE_KEYS) by_type[t] = 0;
  const by_status: Record<string, number> = { inbox: 0, pinned: 0, archived: 0 };
  for (const n of period) {
    by_type[n.type] = (by_type[n.type] ?? 0) + 1;
    by_status[n.status] = (by_status[n.status] ?? 0) + 1;
  }

  return {
    since,
    total: period.length,
    by_type,
    by_status,
    incidents: period.filter((n) => n.type === 'incident').length,
    notes_with_open_questions: orderNotes(period.filter((n) => n.open_questions.trim() !== '')),
    recent: orderNotes(period).slice(0, 10),
  };
}

export async function createNote(input: NewNoteInput): Promise<Note> {
  await tick(200);
  const now = new Date().toISOString();
  const id = Math.max(0, ...notes.map((n) => n.id)) + 1;
  const hasPayload = !!input.payload && input.payload.body.trim() !== '';
  const note: Note = {
    id,
    title: input.title,
    content: input.content,
    status: 'inbox',
    type: input.type,
    entity: input.entity.trim(),
    tags: input.tags.trim(),
    open_questions: input.open_questions.trim(),
    created_at: now,
    updated_at: now,
    has_payload: hasPayload,
    payload_kind: hasPayload ? input.payload!.kind : null,
    payload_lang: hasPayload ? input.payload!.language : null,
  };
  notes = [note, ...notes];
  if (hasPayload) {
    payloadStore[id] = {
      note_id: id,
      kind: input.payload!.kind,
      language: input.payload!.language,
      body: input.payload!.body,
      byte_size: new TextEncoder().encode(input.payload!.body).length,
      created_at: now,
    };
  }
  return { ...note };
}

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function tick(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}
