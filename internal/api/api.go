// Package api exposes tinto's store over a read/create REST API consumed by
// the web front. Same bearer token as the MCP server; GET-only endpoints plus
// POST /api/notes for new notes.
package api

import (
	"crypto/subtle"
	"encoding/json"
	"fmt"
	"net/http"
	"strconv"
	"strings"

	"tinto/internal/store"
)

// NewHandler returns an HTTP handler with the REST API:
//
//	GET  /api/notes?query=&status=&type=&entity=&tag=&limit=
//	GET  /api/notes/{id}
//	GET  /api/notes/{id}/payload
//	GET  /api/context?entity=&days=
//	GET  /api/digest?days=
//	POST /api/notes          (title, content, type?, entity?, tags?,
//	                          open_questions?, status?, pin?,
//	                          payload?: {kind, language, body})
//
// Requests must present "Authorization: Bearer <token>" (constant-time
// match). allowedOrigin sets the CORS Access-Control-Allow-Origin for GETs
// ("*" or a specific origin; "" disables CORS headers).
func NewHandler(s *store.Store, token, allowedOrigin string) http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /api/notes/{id}/payload", getPayload(s))
	mux.HandleFunc("GET /api/notes/{id}", getNote(s))
	mux.HandleFunc("GET /api/notes", listNotes(s))
	mux.HandleFunc("POST /api/notes", createNote(s))
	mux.HandleFunc("GET /api/context", getContext(s))
	mux.HandleFunc("GET /api/digest", getDigest(s))
	return withCORS(allowedOrigin, withAuth(token, mux))
}

func withAuth(token string, next http.Handler) http.Handler {
	want := "Bearer " + token
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		got := r.Header.Get("Authorization")
		if subtle.ConstantTimeCompare([]byte(got), []byte(want)) != 1 || !strings.HasPrefix(got, "Bearer ") {
			w.Header().Set("WWW-Authenticate", `Bearer realm="tinto"`)
			writeError(w, http.StatusUnauthorized, "unauthorized")
			return
		}
		next.ServeHTTP(w, r)
	})
}

func withCORS(allowedOrigin string, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if allowedOrigin != "" {
			w.Header().Set("Access-Control-Allow-Origin", allowedOrigin)
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
			w.Header().Set("Vary", "Origin")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func writeError(w http.ResponseWriter, status int, msg string) {
	writeJSON(w, status, map[string]string{"error": msg})
}

func listNotes(s *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		q := r.URL.Query()
		limit, _ := strconv.Atoi(q.Get("limit"))
		f := store.Filter{
			Status: q.Get("status"),
			Type:   q.Get("type"),
			Entity: q.Get("entity"),
			Tag:    q.Get("tag"),
			Limit:  limit,
		}
		if f.Status != "" && !validStatus(f.Status) {
			writeError(w, http.StatusBadRequest, "invalid status (want inbox, pinned, archived)")
			return
		}
		if f.Type != "" && !contains(store.ValidTypes, f.Type) {
			writeError(w, http.StatusBadRequest, "invalid type")
			return
		}
		var (
			notes []*store.Note
			err   error
		)
		if query := strings.TrimSpace(q.Get("query")); query != "" {
			notes, err = s.SearchNotes(query, f)
		} else {
			notes, err = s.ListNotes(f)
		}
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, notes)
	}
}

func getNote(s *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := parseID(w, r)
		if !ok {
			return
		}
		n, err := s.GetNote(id)
		if err == store.ErrNotFound {
			writeError(w, http.StatusNotFound, "note not found")
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, n)
	}
}

func getPayload(s *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		id, ok := parseID(w, r)
		if !ok {
			return
		}
		p, err := s.GetPayload(id)
		if err == store.ErrNotFound {
			writeError(w, http.StatusNotFound, "no payload for note")
			return
		}
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, p)
	}
}

func getContext(s *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		entity := r.URL.Query().Get("entity")
		if entity == "" {
			writeError(w, http.StatusBadRequest, "entity is required")
			return
		}
		days, _ := strconv.Atoi(r.URL.Query().Get("days"))
		notes, err := s.ContextByEntity(entity, days)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, notes)
	}
}

func getDigest(s *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		days, _ := strconv.Atoi(r.URL.Query().Get("days"))
		d, err := s.Digest(days)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		writeJSON(w, http.StatusOK, d)
	}
}

type createNoteRequest struct {
	Title         string `json:"title"`
	Content       string `json:"content"`
	Type          string `json:"type"`
	Status        string `json:"status"`
	Entity        string `json:"entity"`
	Tags          string `json:"tags"`
	OpenQuestions string `json:"open_questions"`
	Pin           bool   `json:"pin"`
	Payload       *struct {
		Kind     string `json:"kind"`
		Language string `json:"language"`
		Body     string `json:"body"`
	} `json:"payload"`
}

func createNote(s *store.Store) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		var req createNoteRequest
		if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
			writeError(w, http.StatusBadRequest, "invalid JSON body")
			return
		}
		var body, kind, lang string
		if req.Payload != nil {
			body, kind, lang = req.Payload.Body, req.Payload.Kind, req.Payload.Language
		}
		id, err := s.AddNote(req.Title, req.Content, req.Type, req.Status, req.Entity,
			req.Tags, req.OpenQuestions, req.Pin, body, kind, lang)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		n, err := s.GetNote(id)
		if err != nil {
			writeError(w, http.StatusInternalServerError, err.Error())
			return
		}
		w.Header().Set("Location", fmt.Sprintf("/api/notes/%d", id))
		writeJSON(w, http.StatusCreated, n)
	}
}

func parseID(w http.ResponseWriter, r *http.Request) (int64, bool) {
	id, err := strconv.ParseInt(r.PathValue("id"), 10, 64)
	if err != nil || id <= 0 {
		writeError(w, http.StatusBadRequest, "invalid note id")
		return 0, false
	}
	return id, true
}

func validStatus(st string) bool {
	return contains([]string{store.StatusInbox, store.StatusPinned, store.StatusArchived}, st)
}

func contains(list []string, v string) bool {
	for _, e := range list {
		if e == v {
			return true
		}
	}
	return false
}
