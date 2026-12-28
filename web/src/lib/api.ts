import type {
  Digest,
  NewNoteInput,
  Note,
  NoteFilters,
  NoteType,
  Payload,
} from './types';

// ---------------------------------------------------------------------------
// REST API layer for tinto serve.
//
//   listNotes        → GET /api/notes?query=&status=&type=&entity=&tag=&limit=
//   getNote          → GET /api/notes/:id
//   getPayload       → GET /api/notes/:id/payload
//   getEntityContext → GET /api/context?entity=&days=
//   getDigest        → GET /api/digest?days=
//   createNote       → POST /api/notes
//
// Base URL comes from VITE_API_BASE (empty = same origin, the production
// setup where Caddy serves both the front and /api). The bearer token is
// stored in localStorage under 'tinto_token'.
// ---------------------------------------------------------------------------

const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined) ?? '';
const TOKEN_KEY = 'tinto_token';

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export function getToken(): string {
  return localStorage.getItem(TOKEN_KEY) ?? '';
}

export function setToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token.trim());
}

export function clearToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export function hasToken(): boolean {
  return getToken() !== '';
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${getToken()}`,
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const data = (await res.json()) as { error?: string };
      if (data.error) msg = data.error;
    } catch {
      /* non-JSON error body */
    }
    if (res.status === 401) {
      clearToken();
      msg = 'Token inválido o vencido.';
    }
    throw new ApiError(res.status, msg);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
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
  const params = new URLSearchParams();
  if (query.trim()) params.set('query', query.trim());
  if (status !== 'all') params.set('status', status);
  if (entity) params.set('entity', entity);
  if (tag) params.set('tag', tag);
  if (type && type !== 'all') params.set('type', type);
  if (limit != null) params.set('limit', String(limit));
  const notes = await request<Note[]>('GET', `/api/notes?${params.toString()}`);
  return orderNotes(notes);
}

export async function getNote(id: number): Promise<Note> {
  return request<Note>('GET', `/api/notes/${id}`);
}

export async function getPayload(noteId: number): Promise<Payload> {
  return request<Payload>('GET', `/api/notes/${noteId}/payload`);
}

export async function getEntityContext(entity: string, days = 30): Promise<Note[]> {
  const notes = await request<Note[]>('GET', `/api/context?entity=${encodeURIComponent(entity)}&days=${days}`);
  return orderNotes(notes);
}

export async function getDigest(days = 7): Promise<Digest> {
  return request<Digest>('GET', `/api/digest?days=${days}`);
}

export async function createNote(input: NewNoteInput): Promise<Note> {
  const body: Record<string, unknown> = {
    title: input.title,
    content: input.content,
    type: input.type,
    entity: input.entity.trim(),
    tags: input.tags.trim(),
    open_questions: input.open_questions.trim(),
  };
  if (input.payload && input.payload.body.trim() !== '') {
    body.payload = {
      kind: input.payload.kind,
      language: input.payload.language,
      body: input.payload.body,
    };
  }
  return request<Note>('POST', '/api/notes', body);
}

// Client-side full-text fallback is not needed anymore: the server does FTS5
// matching. Kept out of this module on purpose.
export type { NoteType };
