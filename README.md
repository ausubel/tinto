# tinto

Personal technical memory in a single Go binary: lightweight notes with FTS5
full-text search, heavyweight payloads (transcripts, raw snippets, outputs)
kept apart from the indexed summary, and an MCP stdio server so AI agents can
recall context before doing technical work.

- Pure-Go SQLite (`modernc.org/sqlite`, no CGO) at `~/.local/share/tinto/tinto.db`
- FTS5 virtual table `notes_fts` kept in sync by triggers (INSERT/UPDATE/DELETE)
- Payloads live in `note_payloads` and are never loaded by list/search
  (`has_payload` + `payload_kind` metadata only)
- One binary: CLI for humans, MCP server (`tinto mcp`) for agents
- Also runs as a remote MCP server over Streamable HTTP with bearer-token
  auth (`tinto serve`) for agents on other machines.

## Layout

```
cmd/tinto/main.go      entry point
internal/store/        SQLite schema, FTS5, CRUD, search, context, digest
internal/cli/          cobra subcommands (incl. serve)
internal/mcp/          MCP server: stdio transport + Streamable HTTP with auth
deploy/                systemd unit, Caddyfile example, backup script
```

## CLI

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
tinto mcp                       # run the MCP server over stdio
tinto serve                     # run the MCP server over Streamable HTTP
```

Global flag: `--db <path>` overrides the database location.
Environment: `TINTO_DB_PATH` (db path), `TINTO_ADDR` (serve listen address),
`TINTO_TOKEN` (serve bearer token). Flags take precedence.

Examples:

```
tinto add "Bug FTS en pagos-api" --type incident --entity repo:pagos-api \
  --tags "sqlite,fts" --questions "¿Falta trigger AU?"

cat query.sql | tinto add "Query lenta en dashboard" --type snippet \
  --entity repo:pagos-api --payload-file query.sql --payload-kind snippet_raw --lang sql
```

## MCP server

Registered with the exact 8 tools: `save_note`, `search_notes`, `list_notes`,
`update_note`, `delete_note`, `get_context`, `get_digest`, `get_note_payload`.
The server `instructions` tell agents to consult `get_context` (via
`repo:<name>` / `person:<name>`) before technical tasks, review
`open_questions` and incidents, ask 2–3 concrete questions when context is
missing, and avoid loading payloads unless `has_payload` is true.

### Build

```
go build -o ~/.local/bin/tinto ./cmd/tinto
```

### Register as an MCP server

Example configuration (Claude Desktop / Claude Code / generic MCP clients):

```json
{
  "mcpServers": {
    "tinto": {
      "command": "/home/YOUR_USER/.local/bin/tinto",
      "args": ["mcp"]
    }
  }
}
```

For Claude Code you can also run:

```
claude mcp add tinto -- ~/.local/bin/tinto mcp
```

## Server deployment (remote agents)

`tinto serve` exposes the same 8 tools over MCP Streamable HTTP, guarded by
a static bearer token, plus an unauthenticated `GET /healthz` probe. TLS is
terminated by a reverse proxy in front (Caddy), so the server only binds
localhost. A missing or empty token prevents startup (fail closed).

### 1. Build and install on the server

```
CGO_ENABLED=0 go build -o tinto ./cmd/tinto
sudo install -m 755 tinto /usr/local/bin/tinto
sudo useradd --system --home /var/lib/tinto --shell /usr/sbin/nologin tinto || true
sudo install -m 600 /dev/null /etc/tinto.env
sudo sh -c 'echo "TINTO_TOKEN=$(openssl rand -hex 32)" > /etc/tinto.env'
```

### 2. systemd service

```
sudo cp deploy/tinto.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now tinto
curl -s http://127.0.0.1:8080/healthz   # -> ok
```

### 3. Caddy (TLS + exposure)

```
sudo cp deploy/Caddyfile.example /etc/caddy/Caddyfile   # edit the domain
sudo systemctl reload caddy
```

### 4. Daily backups

```
sudo install -m 755 deploy/backup-tinto.sh /usr/local/bin/
# crontab -e (root):
30 3 * * * /usr/local/bin/backup-tinto.sh /var/lib/tinto /var/backups/tinto 14
```

### 5. Point your agent at the server

```json
{
  "mcpServers": {
    "tinto": {
      "type": "http",
      "url": "https://mcp.tu-dominio.com/mcp",
      "headers": {
        "Authorization": "Bearer <TINTO_TOKEN>"
      }
    }
  }
}
```

Or for Claude Code:

```
claude mcp add --transport http tinto https://mcp.tu-dominio.com/mcp \
  --header "Authorization: Bearer <TINTO_TOKEN>"
```

Security notes: keep `TINTO_TOKEN` secret (it grants full read/write,
including `delete_note`); serve only on localhost and let the proxy handle
HTTPS; the token is compared in constant time.

## Other agents and machines

Remote agents only need the MCP registration above — no binary, no local
storage. Two things make usage consistent:

1. **Registration**: on any machine run

   ```
   TINTO_TOKEN=<token> ./scripts/register-mcp-client.sh            # show configs
   TINTO_TOKEN=<token> ./scripts/register-mcp-client.sh --install  # install where supported
   ```

   It prints the generic JSON block and installs into Claude Code / Codex /
   Gemini CLI when present. Never commit the token to a repository.

2. **Skill**: `skill/tinto-memory/SKILL.md` teaches agents the usage
   conventions (entity naming, when to consult and save, payload discipline).
   Copy it into the agent's skills directory, e.g.:

   ```
   cp -r skill/tinto-memory ~/.agents/skills/        # Pi and generic agents
   cp -r skill/tinto-memory .claude/skills/          # per-project Claude Code
   ```

Note: the `tinto` CLI always uses its local SQLite database; it does not talk
to the server. Remote machines use MCP only.

## Schema

- `notes`: id, title, content, status (inbox|pinned|archived),
  type (note|1on1|incident|meeting|snippet), entity, tags (comma-separated),
  open_questions, created_at, updated_at
- `notes_fts`: FTS5 over title, content, entity, tags, open_questions
  (external-content table, kept in sync by triggers)
- `note_payloads`: note_id (PK, FK → notes.id ON DELETE CASCADE),
  kind (transcript|snippet_raw|output), language, body, byte_size, created_at
