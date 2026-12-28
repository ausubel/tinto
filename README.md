# tinto

Personal technical memory in a single Go binary: lightweight notes with FTS5
full-text search, heavyweight payloads (transcripts, raw snippets, outputs)
kept apart from the indexed summary, and an MCP server so AI agents can
recall context before doing technical work.

- Pure-Go SQLite (`modernc.org/sqlite`, no CGO) — single binary, no
  dependencies
- FTS5 virtual table `notes_fts` kept in sync by triggers (INSERT/UPDATE/DELETE)
- Payloads live in `note_payloads` and are never loaded by list/search
  (`has_payload` + `payload_kind` metadata only)
- Three ways in: CLI for humans, MCP over stdio for local agents, MCP over
  Streamable HTTP (with bearer auth) for agents on any machine

## Layout

```
cmd/tinto/main.go            entry point
internal/store/              SQLite schema, FTS5, CRUD, search, context, digest
internal/cli/                cobra subcommands (incl. serve)
internal/mcp/                MCP server: stdio transport + Streamable HTTP with auth
scripts/register-mcp-client.sh   register the MCP server in agents on any machine
skill/tinto-memory/          agent skill with usage conventions
deploy/                      systemd unit, Caddyfile example, backup script
```

## Use it from any machine (AI agents)

A remote agent needs only two things — the server URL + token, and the usage
conventions. No clone needed to *use* the memory; clone the repo only to
develop or self-host.

### 1. Register the MCP server

```bash
git clone https://github.com/ausubel/tinto.git   # for the script and skill
cd tinto

# get the token (or take it from your password manager)
ssh root@217.77.0.120 'cat /etc/tinto.env'
export TINTO_TOKEN=<token>

./scripts/register-mcp-client.sh --install claude   # or: codex | gemini | (no arg: print JSON)
```

The script installs into Claude Code, Codex and Gemini CLI when present; for
anything else it prints the generic block:

```json
{
  "mcpServers": {
    "tinto": {
      "type": "http",
      "url": "https://tinto.dpdns.org/mcp",
      "headers": {
        "Authorization": "Bearer <TINTO_TOKEN>"
      }
    }
  }
}
```

| Client | Config location |
|---|---|
| Claude Code | `claude mcp add --transport http tinto https://tinto.dpdns.org/mcp --header "Authorization: Bearer <token>"` |
| Claude Desktop | `Settings → Developer → Edit Config` (same JSON block) |
| Codex | `[mcp_servers.tinto]` in `~/.codex/config.toml` |
| Gemini CLI | `gemini mcp add tinto -t http <url> -H "Authorization: Bearer <token>"` |

### 2. Install the usage skill (recommended)

The server already sends its usage guide in the MCP handshake, but the skill
reinforces the conventions (entity naming, when to consult and save, payload
discipline) in agents that support skills:

```bash
mkdir -p ~/.claude/skills && cp -r skill/tinto-memory ~/.claude/skills/   # Claude Code, global
cp -r skill/tinto-memory .claude/skills/                                  # or per-project
cp -r skill/tinto-memory ~/.agents/skills/                                # Pi and generic agents
```

### 3. Verify

```bash
claude mcp list        # → tinto: connected
```

Then ask the agent something like *"buscá en tinto qué hay sobre el deploy de
producción"* — it should call `search_notes` / `get_context` and find stored
notes.

### Token rules

`TINTO_TOKEN` grants full read/write including `delete_note`. Keep it in your
password manager or `/etc/tinto.env` on the server; **never commit it**.

## Conventions

Every note is recallable by entity, so naming discipline pays off:

| Field | Convention |
|---|---|
| `entity` | `repo:<name>` or `person:<name>` — always |
| `type` | `note` (default), `1on1`, `incident`, `meeting`, `snippet` |
| `status` | `inbox` (default), `pinned`, `archived` |
| `tags` | lowercase, comma-separated (`sqlite,fts`) |
| `open_questions` | anything pending validation; clear it when resolved |
| payload | heavyweight content only; requires `payload_kind` |

## CLI (for humans, local database)

The CLI always uses its local SQLite database at
`~/.local/share/tinto/tinto.db` (`--db` or `TINTO_DB_PATH` to override) — it
does **not** talk to the server. Remote machines use MCP only.

```
tinto add <title> [--content "..."] [--type note|1on1|incident|meeting|snippet]
      [--entity "..."] [--tags "a,b"] [--questions "..."] [--pin]
      [--payload-file <ruta>] [--payload-kind transcript|snippet_raw|output] [--lang "..."]
      # if --content is omitted it is read from stdin

tinto ls [--pin | --inbox | --archived] [--type ...] [--entity ...] [-t <tag>] [--limit 20]
tinto find <query>              # FTS5 full-text search
tinto show <id> [--raw]         # card + metadata; --raw prints the payload body
tinto pin <id>
tinto archive <id>
tinto rm <id>
tinto mcp                       # MCP over stdio, for agents on this machine
tinto serve                     # MCP over Streamable HTTP (see deployment below)
```

Examples:

```
tinto add "Bug FTS en pagos-api" --type incident --entity repo:pagos-api \
  --tags "sqlite,fts" --questions "¿Falta trigger AU?"

cat query.sql | tinto add "Query lenta en dashboard" --type snippet \
  --entity repo:pagos-api --payload-file query.sql --payload-kind snippet_raw --lang sql
```

## MCP tools

Eight tools, identical over stdio and HTTP: `save_note`, `search_notes`,
`list_notes`, `update_note`, `delete_note`, `get_context` (recent notes for an
entity within a lookback window), `get_digest` (aggregate of recent activity),
`get_note_payload` (full body of a note's payload). The server `instructions`
tell agents to consult `get_context` before technical tasks, review
`open_questions` and incidents, ask 2–3 concrete questions when context is
missing, and avoid loading payloads unless `has_payload` is true.

Local (same machine) registration:

```json
{
  "mcpServers": {
    "tinto": {
      "command": "~/.local/bin/tinto",
      "args": ["mcp"]
    }
  }
}
```

## Server deployment (self-hosting)

`tinto serve` exposes the tools over MCP Streamable HTTP, guarded by a static
bearer token, plus an unauthenticated `GET /healthz` probe. TLS terminates at
a reverse proxy (Caddy); the server binds only localhost. A missing or empty
token prevents startup (fail closed). Current production:
`https://tinto.dpdns.org/mcp` on VPS 217.77.0.120.

```
# 1. build and install
CGO_ENABLED=0 go build -o tinto ./cmd/tinto
sudo install -m 755 tinto /usr/local/bin/tinto
sudo useradd --system --home /var/lib/tinto --shell /usr/sbin/nologin tinto || true
sudo install -m 600 /dev/null /etc/tinto.env
sudo sh -c 'echo "TINTO_TOKEN=$(openssl rand -hex 32)" > /etc/tinto.env'

# 2. systemd service
sudo cp deploy/tinto.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now tinto
curl -s http://127.0.0.1:8080/healthz   # -> ok

# 3. Caddy (TLS + exposure): copy deploy/Caddyfile.example, edit the domain
sudo cp deploy/Caddyfile.example /etc/caddy/Caddyfile && sudo systemctl reload caddy

# 4. daily backups (retention: 14 days)
sudo install -m 755 deploy/backup-tinto.sh /usr/local/bin/
# crontab -e (root):
30 3 * * * /usr/local/bin/backup-tinto.sh /var/lib/tinto /var/backups/tinto 14
```

Deployment notes (learned the hard way):

- The Caddyfile must use `handle` blocks: a top-level `respond 404` runs
  *before* `reverse_proxy` (Caddy's directive ordering) and swallows every
  request.
- The reverse proxy must rewrite the Host (`header_up Host 127.0.0.1:8080`):
  the MCP SDK rejects non-localhost Host headers on a localhost listener
  (DNS-rebinding protection) with 403.
- `compose`/config parity: keep `deploy/` as the source of truth for what the
  server runs.

## Schema

- `notes`: id, title, content, status (inbox|pinned|archived),
  type (note|1on1|incident|meeting|snippet), entity, tags (comma-separated),
  open_questions, created_at, updated_at
- `notes_fts`: FTS5 over title, content, entity, tags, open_questions
  (external-content table, kept in sync by triggers)
- `note_payloads`: note_id (PK, FK → notes.id ON DELETE CASCADE),
  kind (transcript|snippet_raw|output), language, body, byte_size, created_at
