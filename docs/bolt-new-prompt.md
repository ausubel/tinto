# tinto web — prototype brief for bolt.new

Build a responsive web app called **tinto web**: a read/search dashboard for a
personal technical memory store. It shows notes (bug fixes, incident reports,
1:1 meeting notes, code snippets) with full-text search, filters, entity
context views, and a digest dashboard. Data comes from a REST API that is
specified below — for now, implement a mock data layer with the exact response
shapes so the real API can be swapped in later without UI changes.

## Product concept

"tinto" is a single-user personal memory of technical work: incident notes,
1:1 agreements, useful snippets, decisions. Every note is anchored to an
entity (`repo:<name>` for code work, `person:<first-name>` for people).
Notes are lightweight summaries; heavyweight payloads (full transcripts, raw
SQL, command output) are attached separately and loaded on demand only.

Tone: developer tool. Information-dense but calm. Dark theme by default with
a light toggle. Monospace accents for code, entities and tags. No marketing
flair — this is a personal instrument panel.

## Data model (exact)

Note:

```ts
interface Note {
  id: number;
  title: string;
  content: string;          // light summary / markdown
  status: "inbox" | "pinned" | "archived";
  type: "note" | "1on1" | "incident" | "meeting" | "snippet";
  entity: string;           // e.g. "repo:pagos-api", "person:sofia"; may be ""
  tags: string;             // comma-separated, e.g. "sqlite,fts"
  open_questions: string;   // pending validation points; may be ""
  created_at: string;       // RFC3339 UTC
  updated_at: string;       // RFC3339 UTC
  has_payload: boolean;     // true = a payload body exists (never included in lists)
  payload_kind: "transcript" | "snippet_raw" | "output" | null;
  payload_lang: string | null;  // e.g. "sql", "bash", "json", "text"
}
```

Payload (loaded only on explicit request):

```ts
interface Payload {
  note_id: number;
  kind: "transcript" | "snippet_raw" | "output";
  language: string;
  body: string;
  byte_size: number;
  created_at: string;
}
```

## API contract (mock it with this shape)

```
GET /api/notes?query=&status=&type=&entity=&tag=&limit=20
  → Note[]          // full-text search when query is present; filters combine;
                    // pinned first, then updated_at desc
GET /api/notes/:id
  → Note
GET /api/notes/:id/payload
  → Payload         // 404 when has_payload is false
GET /api/context?entity=repo:tinto&days=30
  → Note[]          // recent notes for an entity (recents + pinned + incidents)
GET /api/digest?days=7
  → {
      since: string, total: number,
      by_type: Record<string, number>,
      by_status: Record<string, number>,
      incidents: number,
      notes_with_open_questions: Note[],
      recent: Note[]
    }
```

Keep the API layer isolated in one module (`lib/api.ts`) returning these
shapes, so swapping mocks for fetch calls later is a one-file change.

## Views

1. **Notes list (home)** — search bar (full text, debounced), filter chips:
   status (inbox/pinned/archived/all), type dropdown, entity filter,
   tag filter. Rows show: status icon (📌 pinned / 📥 inbox / 🗄 archived),
   type badge (distinct color per type: incident=red, 1on1=blue,
   meeting=violet, snippet=amber, note=gray), title, entity monospace chip,
   tags as `#tag` chips, 📎 + payload kind when `has_payload`. Relative dates
   ("hace 3 días"). Click opens the detail panel.

2. **Note detail** (side panel on desktop, full page on mobile) — title,
   badges, metadata (entity, tags, created/updated), `content` rendered as
   markdown, `open_questions` in a highlighted callout (⚠️ style, amber),
   and if `has_payload`: a "load payload" button that fetches
   `/api/notes/:id/payload` and renders the body in a language-aware code
   block (syntax highlighting when possible) with byte size shown.

3. **Entity context** — clicking an entity chip anywhere opens a view with
   all notes for that entity (days selector: 7/30/90), pinned first,
   incidents highlighted. Header: entity name + note count.

4. **Digest dashboard** — cards: total notes in period, incidents count,
   by-type bar chart, by-status breakdown, a list of notes with open
   questions (prominent — these need attention), and recent activity. Days
   selector 7/30.

5. **New note (mock)** — a form: title, content (markdown textarea),
   type select, entity, tags, open_questions, payload body + kind + lang
   (collapsible section). POST shape mirrors `save_note`; just log to console
   in the prototype.

## Design guidelines

- Dark default (`#0f1115` background range), light mode toggle persisted.
- Accent color: warm amber/copper (the app is "tinto" — wine red / copper
  tones fit; avoid blue/purple SaaS look).
- Monospace (JetBrains Mono or similar) for: entity chips, tags, code, IDs.
- Sans-serif for content (Inter or system).
- Density: comfortable list rows (~56px), keyboard-friendly.
- Empty states: friendly, show example query suggestions.
- Responsive: mobile gets stacked list → full-page detail; desktop gets a
  two-pane layout (list left ~45%, detail right).
- Spanish UI copy (labels like "Bandeja", "Fijadas", "Archivadas", "Buscar…").

## Sample mock data (use this, keep Spanish content)

```json
[
  {
    "id": 4, "title": "Deploy de producción de tinto",
    "content": "tinto desplegado en VPS 217.77.0.120: systemd + Caddy con TLS.\nBackups diarios 03:30, retención 14 días.",
    "status": "pinned", "type": "note", "entity": "repo:tinto",
    "tags": "deploy,prod", "open_questions": "verificar backups diarios desde mañana",
    "created_at": "2026-12-28T12:29:13Z", "updated_at": "2026-12-28T12:29:13Z",
    "has_payload": false, "payload_kind": null, "payload_lang": null
  },
  {
    "id": 1, "title": "Bug FTS en pagos-api",
    "content": "El índice notes_fts no se actualizaba en UPDATE.\nCausa: faltaba el trigger `notes_au` (delete+insert).",
    "status": "inbox", "type": "incident", "entity": "repo:pagos-api",
    "tags": "sqlite,fts", "open_questions": "¿Los triggers sobreviven un VACUUM FULL?",
    "created_at": "2026-12-27T10:48:45Z", "updated_at": "2026-12-27T11:02:10Z",
    "has_payload": true, "payload_kind": "snippet_raw", "payload_lang": "sql",
    "payload": { "note_id": 1, "kind": "snippet_raw", "language": "sql",
      "body": "CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN\n  INSERT INTO notes_fts(notes_fts, rowid, ...) VALUES ('delete', old.id, ...);\n  INSERT INTO notes_fts(rowid, ...) VALUES (new.id, ...);\nEND;",
      "byte_size": 214, "created_at": "2026-12-27T10:50:00Z" }
  },
  {
    "id": 2, "title": "Query lenta en dashboard",
    "content": "Full scan en `dispatch.batch_pallets` por índice faltante en (site_id, created_at).",
    "status": "inbox", "type": "snippet", "entity": "repo:pagos-api",
    "tags": "sql,performance", "open_questions": "",
    "created_at": "2026-12-20T15:10:00Z", "updated_at": "2026-12-20T15:10:00Z",
    "has_payload": true, "payload_kind": "snippet_raw", "payload_lang": "sql",
    "payload": { "note_id": 2, "kind": "snippet_raw", "language": "sql",
      "body": "SELECT id, title FROM notes WHERE status = 1;",
      "byte_size": 47, "created_at": "2026-12-20T15:10:00Z" }
  },
  {
    "id": 3, "title": "1:1 con Sofia",
    "content": "Acuerdos: migrar a WAL, revisar índices de dispatch la semana próxima.\nSofia pide documentar el runbook de deploy.",
    "status": "inbox", "type": "1on1", "entity": "person:sofia",
    "tags": "planeamiento", "open_questions": "Confirmar fecha de migración WAL",
    "created_at": "2026-12-18T16:33:35Z", "updated_at": "2026-12-18T16:33:35Z",
    "has_payload": false, "payload_kind": null, "payload_lang": null
  },
  {
    "id": 5, "title": "Output del pg_dump de decommission",
    "content": "Backup final de Calibra antes de eliminar el stack: 24 tablas con datos.",
    "status": "archived", "type": "note", "entity": "repo:tinto",
    "tags": "ops,backup", "open_questions": "",
    "created_at": "2026-12-28T12:48:58Z", "updated_at": "2026-12-28T12:48:58Z",
    "has_payload": true, "payload_kind": "output", "payload_lang": "text",
    "payload": { "note_id": 5, "kind": "output", "language": "text",
      "body": "3728; 0 16573 TABLE DATA classification batch_pallets calibra\n3727; 0 16543 TABLE DATA classification batches calibra",
      "byte_size": 120, "created_at": "2026-12-28T12:48:58Z" }
  }
]
```

## Out of scope (do not build)

Auth/login screens, multi-user, editing existing notes (only the mock
"new note" form), settings pages. Single user, token-authenticated API later.

## Success criteria for the prototype

- All five views navigable from the list and from entity chips.
- Search filters the mock data live (implement simple client-side matching
  over title/content/tags/entity/open_questions).
- Payload loads only on click, showing kind/language/size.
- open_questions are visually prominent everywhere they appear.
- Looks intentional in dark mode; light mode is coherent.
