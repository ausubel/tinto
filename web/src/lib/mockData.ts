import type { Note, Payload } from './types';

// payload bodies live apart from notes; served only by getPayload
export const payloadStore: Record<number, Payload> = {
  1: {
    note_id: 1,
    kind: 'snippet_raw',
    language: 'sql',
    body: `CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
  INSERT INTO notes_fts(notes_fts, rowid, title, content) VALUES ('delete', old.id, old.title, old.content);
  INSERT INTO notes_fts(rowid, title, content) VALUES (new.id, new.title, new.content);
END;`,
    byte_size: 214,
    created_at: '2026-12-27T10:50:00Z',
  },
  2: {
    note_id: 2,
    kind: 'snippet_raw',
    language: 'sql',
    body: `SELECT id, title FROM notes WHERE status = 1;`,
    byte_size: 47,
    created_at: '2026-12-20T15:10:00Z',
  },
  5: {
    note_id: 5,
    kind: 'output',
    language: 'text',
    body: `3728; 0 16573 TABLE DATA classification batch_pallets calibra
3727; 0 16543 TABLE DATA classification batches calibra`,
    byte_size: 120,
    created_at: '2026-12-28T12:48:58Z',
  },
};

export const seedNotes: Note[] = [
  {
    id: 4,
    title: 'Deploy de producción de tinto',
    content:
      'tinto desplegado en VPS 217.77.0.120: systemd + Caddy con TLS.\nBackups diarios 03:30, retención 14 días.',
    status: 'pinned',
    type: 'note',
    entity: 'repo:tinto',
    tags: 'deploy,prod',
    open_questions: 'verificar backups diarios desde mañana',
    created_at: '2026-12-28T12:29:13Z',
    updated_at: '2026-12-28T12:29:13Z',
    has_payload: false,
    payload_kind: null,
    payload_lang: null,
  },
  {
    id: 1,
    title: 'Bug FTS en pagos-api',
    content:
      'El índice notes_fts no se actualizaba en UPDATE.\nCausa: faltaba el trigger `notes_au` (delete+insert).',
    status: 'inbox',
    type: 'incident',
    entity: 'repo:pagos-api',
    tags: 'sqlite,fts',
    open_questions: '¿Los triggers sobreviven un VACUUM FULL?',
    created_at: '2026-12-27T10:48:45Z',
    updated_at: '2026-12-27T11:02:10Z',
    has_payload: true,
    payload_kind: 'snippet_raw',
    payload_lang: 'sql',
  },
  {
    id: 2,
    title: 'Query lenta en dashboard',
    content:
      'Full scan en `dispatch.batch_pallets` por índice faltante en (site_id, created_at).',
    status: 'inbox',
    type: 'snippet',
    entity: 'repo:pagos-api',
    tags: 'sql,performance',
    open_questions: '',
    created_at: '2026-12-20T15:10:00Z',
    updated_at: '2026-12-20T15:10:00Z',
    has_payload: true,
    payload_kind: 'snippet_raw',
    payload_lang: 'sql',
  },
  {
    id: 3,
    title: '1:1 con Sofia',
    content:
      'Acuerdos: migrar a WAL, revisar índices de dispatch la semana próxima.\nSofia pide documentar el runbook de deploy.',
    status: 'inbox',
    type: '1on1',
    entity: 'person:sofia',
    tags: 'planeamiento',
    open_questions: 'Confirmar fecha de migración WAL',
    created_at: '2026-12-18T16:33:35Z',
    updated_at: '2026-12-18T16:33:35Z',
    has_payload: false,
    payload_kind: null,
    payload_lang: null,
  },
  {
    id: 5,
    title: 'Output del pg_dump de decommission',
    content:
      'Backup final de Calibra antes de eliminar el stack: 24 tablas con datos.',
    status: 'archived',
    type: 'note',
    entity: 'repo:tinto',
    tags: 'ops,backup',
    open_questions: '',
    created_at: '2026-12-28T12:48:58Z',
    updated_at: '2026-12-28T12:48:58Z',
    has_payload: true,
    payload_kind: 'output',
    payload_lang: 'text',
  },
];
