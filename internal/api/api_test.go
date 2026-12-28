package api

import (
	"bytes"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"testing"

	"tinto/internal/store"
)

func newTestServer(t *testing.T) *httptest.Server {
	t.Helper()
	s, err := store.Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatalf("open store: %v", err)
	}
	t.Cleanup(func() { s.Close() })
	if _, err := s.AddNote("Bug FTS", "resumen", "incident", "", "repo:pagos-api",
		"sqlite,fts", "¿trigger AU?", false, "SELECT 1;", "snippet_raw", "sql"); err != nil {
		t.Fatalf("seed note: %v", err)
	}
	srv := httptest.NewServer(NewHandler(s, "sekrit", "*"))
	t.Cleanup(srv.Close)
	return srv
}

func get(t *testing.T, srv *httptest.Server, path, token string) (int, []byte) {
	t.Helper()
	req, _ := http.NewRequest("GET", srv.URL+path, nil)
	if token != "" {
		req.Header.Set("Authorization", "Bearer "+token)
	}
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("GET %s: %v", path, err)
	}
	defer res.Body.Close()
	buf := make([]byte, 0, 4096)
	tmp := make([]byte, 4096)
	for {
		n, err := res.Body.Read(tmp)
		buf = append(buf, tmp[:n]...)
		if err != nil {
			break
		}
	}
	return res.StatusCode, buf
}

func TestAuthRejectsMissingAndWrongToken(t *testing.T) {
	srv := newTestServer(t)
	if code, _ := get(t, srv, "/api/notes", ""); code != http.StatusUnauthorized {
		t.Errorf("no token: status = %d, want 401", code)
	}
	if code, _ := get(t, srv, "/api/notes", "wrong"); code != http.StatusUnauthorized {
		t.Errorf("wrong token: status = %d, want 401", code)
	}
}

func TestListNotes(t *testing.T) {
	srv := newTestServer(t)
	code, body := get(t, srv, "/api/notes?entity=repo:pagos-api", "sekrit")
	if code != http.StatusOK {
		t.Fatalf("status = %d", code)
	}
	var notes []store.Note
	if err := json.Unmarshal(body, &notes); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if len(notes) != 1 {
		t.Fatalf("len(notes) = %d, want 1", len(notes))
	}
	n := notes[0]
	if n.Title != "Bug FTS" || !n.HasPayload || n.PayloadKind == nil || *n.PayloadKind != "snippet_raw" {
		t.Errorf("note fields wrong: %+v", n)
	}
}

func TestSearchNotes(t *testing.T) {
	srv := newTestServer(t)
	code, body := get(t, srv, "/api/notes?query=fts", "sekrit")
	if code != http.StatusOK {
		t.Fatalf("status = %d", code)
	}
	var notes []store.Note
	if err := json.Unmarshal(body, &notes); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if len(notes) != 1 || notes[0].ID != 1 {
		t.Errorf("search result = %d notes, want note 1", len(notes))
	}
}

func TestGetNoteAndPayload(t *testing.T) {
	srv := newTestServer(t)
	code, body := get(t, srv, "/api/notes/1", "sekrit")
	if code != http.StatusOK {
		t.Fatalf("note status = %d", code)
	}
	var n store.Note
	if err := json.Unmarshal(body, &n); err != nil || n.ID != 1 {
		t.Fatalf("decode note: %v", err)
	}

	code, body = get(t, srv, "/api/notes/1/payload", "sekrit")
	if code != http.StatusOK {
		t.Fatalf("payload status = %d", code)
	}
	var p store.Payload
	if err := json.Unmarshal(body, &p); err != nil || p.Body != "SELECT 1;" {
		t.Fatalf("payload body wrong: %s (%v)", body, err)
	}

	if code, _ := get(t, srv, "/api/notes/99", "sekrit"); code != http.StatusNotFound {
		t.Errorf("missing note: status = %d, want 404", code)
	}
	if code, _ := get(t, srv, "/api/notes/99/payload", "sekrit"); code != http.StatusNotFound {
		t.Errorf("missing payload: status = %d, want 404", code)
	}
	if code, _ := get(t, srv, "/api/notes/abc", "sekrit"); code != http.StatusBadRequest {
		t.Errorf("bad id: status = %d, want 400", code)
	}
}

func TestContextAndDigest(t *testing.T) {
	srv := newTestServer(t)
	code, body := get(t, srv, "/api/context?entity=repo:pagos-api&days=30", "sekrit")
	if code != http.StatusOK {
		t.Fatalf("context status = %d", code)
	}
	var notes []store.Note
	if err := json.Unmarshal(body, &notes); err != nil || len(notes) != 1 {
		t.Fatalf("context: %d notes (%v)", len(notes), err)
	}

	if code, _ = get(t, srv, "/api/context", "sekrit"); code != http.StatusBadRequest {
		t.Errorf("context without entity: status = %d, want 400", code)
	}

	code, body = get(t, srv, "/api/digest?days=7", "sekrit")
	if code != http.StatusOK {
		t.Fatalf("digest status = %d", code)
	}
	var d store.DigestSummary
	if err := json.Unmarshal(body, &d); err != nil || d.Total != 1 || d.Incidents != 1 {
		t.Fatalf("digest wrong: total=%d incidents=%d (%v)", d.Total, d.Incidents, err)
	}
}

func TestCreateNote(t *testing.T) {
	srv := newTestServer(t)
	req, _ := http.NewRequest("POST", srv.URL+"/api/notes", jsonBody(map[string]any{
		"title": "Desde el front", "content": "probando", "type": "snippet",
		"entity": "repo:tinto", "tags": "web",
		"payload": map[string]any{"kind": "output", "language": "json", "body": "{\"ok\":1}"},
	}))
	req.Header.Set("Authorization", "Bearer sekrit")
	req.Header.Set("Content-Type", "application/json")
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatalf("POST: %v", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusCreated {
		t.Fatalf("status = %d, want 201", res.StatusCode)
	}
	var created store.Note
	if err := json.NewDecoder(res.Body).Decode(&created); err != nil {
		t.Fatalf("decode: %v", err)
	}
	if created.ID == 0 || created.Type != "snippet" || !created.HasPayload {
		t.Errorf("created note wrong: %+v", created)
	}

	// validation error surfaces as 400
	req2, _ := http.NewRequest("POST", srv.URL+"/api/notes", jsonBody(map[string]any{"title": "sin payload", "content": "", "payload": map[string]any{"kind": "output"}}))
	req2.Header.Set("Authorization", "Bearer sekrit")
	req2.Header.Set("Content-Type", "application/json")
	res2, err := http.DefaultClient.Do(req2)
	if err != nil {
		t.Fatalf("POST invalid: %v", err)
	}
	defer res2.Body.Close()
	if res2.StatusCode != http.StatusBadRequest {
		t.Errorf("invalid note: status = %d, want 400", res2.StatusCode)
	}
}

func jsonBody(v map[string]any) *bytes.Reader {
	b, _ := json.Marshal(v)
	return bytes.NewReader(b)
}
