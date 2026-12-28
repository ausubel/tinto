package mcp

import (
	"crypto/subtle"
	"net/http"
	"strings"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"tinto/internal/store"
)

// NewHTTPHandler returns an HTTP handler exposing the tinto MCP server
// over the Streamable HTTP transport:
//
//	POST/GET/DELETE /mcp      MCP protocol (requires bearer token)
//	GET             /healthz  liveness probe (no auth, no data)
//
// token must be non-empty: a caller presenting "Authorization: Bearer <token>"
// with a constant-time match gets through; everything else gets 401.
// It panics on an empty token so a misconfigured deployment fails at startup,
// never by silently serving unauthenticated access.
func NewHTTPHandler(s *store.Store, token string) http.Handler {
	if token == "" {
		panic("mcp.NewHTTPHandler: empty auth token (refusing unauthenticated serve)")
	}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/plain; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("ok\n"))
	})
	streamable := mcp.NewStreamableHTTPHandler(func(*http.Request) *mcp.Server {
		return newServer(s)
	}, nil)
	mux.Handle("POST /mcp", requireBearer(token, streamable))
	mux.Handle("GET /mcp", requireBearer(token, streamable))
	mux.Handle("DELETE /mcp", requireBearer(token, streamable))
	return mux
}

// requireBearer wraps next with static bearer-token authentication.
// Comparison is constant-time to avoid timing oracles.
func requireBearer(token string, next http.Handler) http.Handler {
	want := "Bearer " + token
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got := r.Header.Get("Authorization")
		if subtle.ConstantTimeCompare([]byte(got), []byte(want)) != 1 || !strings.HasPrefix(got, "Bearer ") {
			w.Header().Set("WWW-Authenticate", `Bearer realm="tinto"`)
			w.Header().Set("Content-Type", "application/json")
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"error":"unauthorized"}`))
			return
		}
		next.ServeHTTP(w, r)
	})
}
