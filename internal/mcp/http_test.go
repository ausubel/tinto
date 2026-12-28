package mcp

import (
	"context"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"tinto/internal/store"
)

// newTestStore opens a store on a temporary database.
func newTestStore(t *testing.T) *store.Store {
	t.Helper()
	s, err := store.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	t.Cleanup(func() { s.Close() })
	return s
}

// authClient returns an MCP client whose requests carry the bearer token.
func authClient(t *testing.T, baseURL, token string) *mcp.ClientSession {
	t.Helper()
	httpClient := &http.Client{Transport: &bearerTransport{token: token, base: http.DefaultTransport}}
	client := mcp.NewClient(&mcp.Implementation{Name: "test-client", Version: "0.0.1"}, nil)
	cs, err := client.Connect(context.Background(),
		&mcp.StreamableClientTransport{Endpoint: baseURL + "/mcp", HTTPClient: httpClient}, nil)
	if err != nil {
		t.Fatalf("client connect: %v", err)
	}
	t.Cleanup(func() { cs.Close() })
	return cs
}

type bearerTransport struct {
	token string
	base  http.RoundTripper
}

func (b *bearerTransport) RoundTrip(req *http.Request) (*http.Response, error) {
	r := req.Clone(req.Context())
	r.Header.Set("Authorization", "Bearer "+b.token)
	return b.base.RoundTrip(r)
}

func TestHTTPAuthRejectsMissingAndWrongToken(t *testing.T) {
	s := newTestStore(t)
	h := NewHTTPHandler(s, "sekrit")
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)

	for _, tc := range []struct {
		name  string
		token string
	}{
		{"missing token", ""},
		{"wrong token", "nope"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			httpClient := &http.Client{Transport: &bearerTransport{token: tc.token, base: http.DefaultTransport}}
			client := mcp.NewClient(&mcp.Implementation{Name: "c", Version: "0"}, nil)
			_, err := client.Connect(context.Background(),
				&mcp.StreamableClientTransport{Endpoint: srv.URL + "/mcp", HTTPClient: httpClient}, nil)
			if err == nil {
				t.Fatal("expected connection to be rejected, got nil error")
			}
		})
	}
}

func TestHTTPEndToEndTools(t *testing.T) {
	s := newTestStore(t)
	h := NewHTTPHandler(s, "sekrit")
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)

	cs := authClient(t, srv.URL, "sekrit")

	// listTools must expose exactly the 8 contract tools.
	tools, err := cs.ListTools(context.Background(), nil)
	if err != nil {
		t.Fatalf("list tools: %v", err)
	}
	got := map[string]bool{}
	for _, tl := range tools.Tools {
		got[tl.Name] = true
	}
	want := []string{"save_note", "search_notes", "list_notes", "update_note",
		"delete_note", "get_context", "get_digest", "get_note_payload"}
	for _, w := range want {
		if !got[w] {
			t.Errorf("tool %q missing", w)
		}
	}
	if len(got) != len(want) {
		t.Errorf("tool count = %d, want %d", len(got), len(want))
	}

	// save_note with payload, then recall via search and payload fetch.
	res, err := cs.CallTool(context.Background(), &mcp.CallToolParams{
		Name: "save_note",
		Arguments: map[string]any{
			"title": "bug fts", "content": "resumen", "type": "incident",
			"entity": "repo:pagos-api", "tags": "sqlite",
			"open_questions": "¿trigger AU?",
			"payload_body":   "SELECT 1;", "payload_kind": "snippet_raw", "payload_lang": "sql",
		},
	})
	if err != nil {
		t.Fatalf("save_note: %v", err)
	}
	if res.IsError {
		t.Fatalf("save_note returned tool error: %v", res.Content[0])
	}

	res, err = cs.CallTool(context.Background(), &mcp.CallToolParams{
		Name: "search_notes", Arguments: map[string]any{"query": "fts"},
	})
	if err != nil || res.IsError {
		t.Fatalf("search_notes: err=%v isError=%v", err, res.IsError)
	}
	if txt := res.Content[0].(*mcp.TextContent).Text; len(txt) == 0 || txt == "null" {
		t.Errorf("search_notes returned empty result: %q", txt)
	}

	res, err = cs.CallTool(context.Background(), &mcp.CallToolParams{
		Name: "get_note_payload", Arguments: map[string]any{"note_id": 1},
	})
	if err != nil || res.IsError {
		t.Fatalf("get_note_payload: err=%v isError=%v", err, res.IsError)
	}
	if txt := res.Content[0].(*mcp.TextContent).Text; !contains(txt, "SELECT 1;") {
		t.Errorf("payload body missing, got %q", txt)
	}

	// get_context on the entity must find the note.
	res, err = cs.CallTool(context.Background(), &mcp.CallToolParams{
		Name: "get_context", Arguments: map[string]any{"entity": "repo:pagos-api"},
	})
	if err != nil || res.IsError {
		t.Fatalf("get_context: err=%v isError=%v", err, res.IsError)
	}
	if txt := res.Content[0].(*mcp.TextContent).Text; !contains(txt, "bug fts") {
		t.Errorf("get_context missing note, got %q", txt)
	}
}

func contains(s, sub string) bool {
	return len(s) >= len(sub) && (s == sub || indexOf(s, sub) >= 0)
}

func indexOf(s, sub string) int {
	for i := 0; i+len(sub) <= len(s); i++ {
		if s[i:i+len(sub)] == sub {
			return i
		}
	}
	return -1
}

func TestHealthzNoAuth(t *testing.T) {
	s := newTestStore(t)
	h := NewHTTPHandler(s, "sekrit")
	srv := httptest.NewServer(h)
	t.Cleanup(srv.Close)

	resp, err := http.Get(srv.URL + "/healthz")
	if err != nil {
		t.Fatalf("healthz: %v", err)
	}
	defer resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Errorf("healthz status = %d, want 200", resp.StatusCode)
	}
}

func TestNewHTTPHandlerRejectsEmptyToken(t *testing.T) {
	s := newTestStore(t)
	defer s.Close()
	defer func() {
		if recover() == nil {
			t.Error("NewHTTPHandler with empty token should panic (fail closed)")
		}
	}()
	NewHTTPHandler(s, "")
}
