# Project memory

## Product intent & audience

- **tinto web**: personal note-keeping prototype for a developer's technical memory — notes, 1:1s, incidents, meetings, snippets — with full-text search, entity context, and a periodic digest.
- Single-user tool (no auth UI, no multi-user, no note editing, no settings pages). Real token-authenticated API comes later; prototype is mock-only.
- Note statuses: inbox / pinned / archived. Types: note, 1on1, incident, meeting, snippet. Notes may carry entities (`repo:…`, `person:…`), tags, open_questions, and an optional payload (loaded only on demand).

## Brand personality & voice

- Personal, warm, ops-flavored tool — "tinto" (wine red/copper) identity, deliberately avoiding blue/purple SaaS look.
- Spanish UI copy throughout ("Bandeja", "Fijadas", "Archivadas", "Buscar…", "hace 3 días").
- Friendly empty states with example query suggestions.

## Visual design & UX direction

- Dark-first (`#0f1115` range) with persisted light-mode toggle; accent = warm amber/copper.
- JetBrains Mono (or similar) for entity chips, tags, code, IDs; Inter/system sans for content.
- Comfortable list rows (~56px), keyboard-friendly (Escape closes detail / returns from sub-views).
- Desktop: two-pane layout (list ~45% left, detail panel right). Mobile: stacked list → full-page detail.
- Distinct type badge colors: incident=red, 1on1=blue, meeting=violet, snippet=amber, note=gray. Status icons: 📌 pinned, 📥 inbox, 🗄 archived.
- open_questions rendered prominently as amber ⚠️ callouts everywhere they appear (rows, detail, digest).
- Relative dates; 📎 + payload kind indicator when a note has a payload.

## Decisions, constraints & rationale

- API isolated in one module (`lib/api.ts`) returning the brief's exact shapes (Note, Payload, /api/context, /api/digest), so swapping mocks for real fetches is a one-file change. Mock `POST` just logs to console and saves to memory.
- Full-text search implemented client-side (debounced) over title/content/tags/entity/open_questions; list order: pinned first, then updated_at desc.
- Payloads fetched only on explicit click ("Cargar payload"), showing kind/language/byte size with language-aware highlighting.
- Five views: notes list (home, filter chips + status tabs + type dropdown + entity/tag filters), note detail, entity context (7/30/90-day selector, incidents highlighted), digest dashboard (cards, by-type bar chart, by-status breakdown, open-questions section, 7/30-day selector), mock new-note form (collapsible payload section).
- Mock dataset kept as provided (Spanish content: notes 1–5 covering incident, snippets, 1:1, deploy note, archived output).
- Prototype scope done; editing existing notes is out of scope.

## Open questions & assumptions

- Does the FTS trigger survive a VACUUM FULL? (open question from mock data; also pending: WAL migration date, daily backup verification, deploy runbook documentation.)
- Syntax highlighting is "when possible" — exact library choice/level of highlighting not fixed.
- Real API auth (token-based) deferred; payload fetch will need to swap from mock to authenticated fetch later.