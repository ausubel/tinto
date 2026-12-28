---
name: tinto-memory
description: Consult and update tinto, the personal technical memory MCP server, before starting technical work, debugging, or 1:1 prep, and after resolving incidents, fixing bugs, or making decisions. Use whenever context about a repo, person, or past incident might exist, or when something worth remembering was just learned.
---

# tinto — personal technical memory

tinto is an MCP server at `https://tinto.dpdns.org/mcp` (bearer token required).
It stores lightweight notes with FTS5 search and keeps heavyweight payloads
(transcripts, raw snippets, outputs) attached but separate.

## Before starting technical work

1. Call `get_context` with the entity of the task: `repo:<repo-name>` for
   code work, `person:<first-name>` for people (1:1s, reviews).
2. Skim `open_questions`, incidents (`type=incident`), and agreements in the
   results. For a general state check use `get_digest` (default 7 days).
3. If important context is missing, ask the user 2–3 concrete questions
   before starting. Propose improvements or warnings based on what is stored.

## After learning something worth remembering

Save it with `save_note` immediately — a resolved bug, a design decision, an
incident's root cause, a useful snippet, a 1:1 agreement. Rules:

- `entity`: always use `repo:<repo-name>` or `person:<first-name>` so the note
  is recallable by `get_context`.
- `tags`: lowercase, comma-separated, few (`sqlite,fts`, not `SQLite FTS5 bug`).
- `content`: the light summary. Keep it readable markdown; do not paste long
  bodies here.
- `payload_body` + `payload_kind` (transcript | snippet_raw | output): only
  for heavyweight artifacts (full transcript, raw query, command output).
  Both parameters are required together. Use `payload_lang` for code.
- `open_questions`: anything pending validation. If a note resolves an open
  question from another note, `update_note` that note to clear or answer it.
- `status`: `pinned` only for references you want always on top; `inbox` is
  the default.

## Search and retrieval discipline

- Prefer `get_context(entity)` over free-text search when the entity is known.
- `search_notes(query)` matches title, content, entity, tags and
  open_questions. Use narrow queries (`fts trigger`, `1:1 sofia`).
- `list_notes` supports filters (`type`, `entity`, `status`, `tag`) and
  returns metadata only.
- Never call `get_note_payload` unless `has_payload` is true and you need the
  exact code or transcript; it returns the full body.
- Notes returned by any tool include `id`; use it for `update_note` and
  `delete_note`. Deleting is permanent.

## Conventions summary

| Field | Convention |
|---|---|
| entity | `repo:<name>` or `person:<name>` — always |
| type | `note` (default), `1on1`, `incident`, `meeting`, `snippet` |
| tags | lowercase, comma-separated |
| status | `inbox` (default), `pinned`, `archived` |
| payload | only with `payload_kind`; never in `content` |
