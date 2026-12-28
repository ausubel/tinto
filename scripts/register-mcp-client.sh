#!/usr/bin/env bash
# Register the tinto MCP server in a client on any machine.
#
# Usage:
#   TINTO_TOKEN=<token> ./scripts/register-mcp-client.sh            # show configs
#   TINTO_TOKEN=<token> ./scripts/register-mcp-client.sh --install  # also install into claude code / codex / gemini when present
#   TINTO_TOKEN=<token> ./scripts/register-mcp-client.sh --install claude   # force one client
#
# The token lives on the server in /etc/tinto.env. Never commit it to a repo.
set -euo pipefail

URL="https://tinto.dpdns.org/mcp"

if [[ -z "${TINTO_TOKEN:-}" ]]; then
  echo "error: set TINTO_TOKEN (see /etc/tinto.env on the server: ssh root@217.77.0.120 'cat /etc/tinto.env')" >&2
  exit 1
fi

show_json() {
  cat <<EOF
Generic MCP client config (Claude Desktop, Pi, etc.):

{
  "mcpServers": {
    "tinto": {
      "type": "http",
      "url": "$URL",
      "headers": {
        "Authorization": "Bearer $TINTO_TOKEN"
      }
    }
  }
}
EOF
}

install_client() {
  local client="$1"
  case "$client" in
    claude)
      command -v claude >/dev/null || { echo "claude not found"; return 1; }
      claude mcp add --transport http tinto "$URL" \
        --header "Authorization: Bearer $TINTO_TOKEN" && echo "installed in claude code"
      ;;
    codex)
      command -v codex >/dev/null || { echo "codex not found"; return 1; }
      echo "codex: add to ~/.codex/config.toml manually:"
      cat <<EOF
[mcp_servers.tinto]
url = "$URL"
http_headers = { "Authorization" = "Bearer $TINTO_TOKEN" }
EOF
      ;;
    gemini)
      command -v gemini >/dev/null || { echo "gemini not found"; return 1; }
      gemini mcp add tinto -t http "$URL" -H "Authorization: Bearer $TINTO_TOKEN" && echo "installed in gemini cli"
      ;;
    *)
      echo "unknown client: $client (supported: claude, codex, gemini)" >&2
      return 1
      ;;
  esac
}

if [[ "${1:-}" == "--install" ]]; then
  target="${2:-auto}"
  if [[ "$target" == "auto" ]]; then
    for c in claude codex gemini; do
      command -v "$c" >/dev/null && install_client "$c" || true
    done
    show_json
  else
    install_client "$target"
  fi
else
  show_json
  echo
  echo "Install: TINTO_TOKEN=... $0 --install [claude|codex|gemini]"
  echo "Skill:   copy skill/tinto-memory/ into the agent's skills directory"
fi
