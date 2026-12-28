// Package store provides the SQLite-backed storage layer for tinto:
// notes with FTS5 full-text search and heavyweight payloads kept apart
// from the indexed summary.
package store

import (
	"database/sql"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	_ "modernc.org/sqlite" // pure-Go SQLite driver, no CGO
)

// Status and Type values for notes.
const (
	StatusInbox    = "inbox"
	StatusPinned   = "pinned"
	StatusArchived = "archived"
)

// Valid note types.
var ValidTypes = []string{"note", "1on1", "incident", "meeting", "snippet"}

// Valid payload kinds.
var ValidPayloadKinds = []string{"transcript", "snippet_raw", "output"}

// Note is a lightweight, indexed summary of something worth remembering.
// Payload fields are metadata only; the body lives in note_payloads.
type Note struct {
	ID            int64  `json:"id"`
	Title         string `json:"title"`
	Content       string `json:"content"`
	Status        string `json:"status"`
	Type          string `json:"type"`
	Entity        string `json:"entity"`
	Tags          string `json:"tags"`
	OpenQuestions string `json:"open_questions"`
	CreatedAt     string `json:"created_at"`
	UpdatedAt     string `json:"updated_at"`

	HasPayload  bool    `json:"has_payload"`
	PayloadKind *string `json:"payload_kind"`
	PayloadLang *string `json:"payload_lang"`
}

// Payload is heavyweight content (full transcript, raw snippet, command output)
// kept separate from the indexed summary.
type Payload struct {
	NoteID   int64  `json:"note_id"`
	Kind     string `json:"kind"`
	Language string `json:"language"`
	Body     string `json:"body"`
	ByteSize int    `json:"byte_size"`
	CreatedAt string `json:"created_at"`
}

// Filter constrains list and search queries.
type Filter struct {
	Status string // inbox | pinned | archived; empty = all
	Type   string // note type; empty = all
	Entity string // exact entity match; empty = all
	Tag    string // tag membership; empty = all
	Limit  int    // default 20
}

// Store wraps the SQLite database.
type Store struct {
	db *sql.DB
}

// ErrNotFound is returned when a note or payload does not exist.
var ErrNotFound = errors.New("note not found")

// DefaultDBPath returns the standard database location under
// ~/.local/share/tinto/tinto.db.
func DefaultDBPath() (string, error) {
	home, err := os.UserHomeDir()
	if err != nil {
		return "", fmt.Errorf("resolve home directory: %w", err)
	}
	return filepath.Join(home, ".local", "share", "tinto", "tinto.db"), nil
}

// Open opens (creating if needed) the database at path and applies the schema.
func Open(path string) (*Store, error) {
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return nil, fmt.Errorf("create data directory: %w", err)
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, fmt.Errorf("open database: %w", err)
	}
	// modernc/sqlite supports a single writer; serialize access and wait briefly.
	db.SetMaxOpenConns(1)
	if _, err := db.Exec(`PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;`); err != nil {
		db.Close()
		return nil, fmt.Errorf("configure database: %w", err)
	}
	s := &Store{db: db}
	if err := s.migrate(); err != nil {
		db.Close()
		return nil, err
	}
	return s, nil
}

// Close closes the underlying database.
func (s *Store) Close() error { return s.db.Close() }

func (s *Store) migrate() error {
	const schema = `
CREATE TABLE IF NOT EXISTS notes (
	id             INTEGER PRIMARY KEY AUTOINCREMENT,
	title          TEXT NOT NULL,
	content        TEXT NOT NULL DEFAULT '',
	status         TEXT NOT NULL DEFAULT 'inbox' CHECK (status IN ('inbox','pinned','archived')),
	type           TEXT NOT NULL DEFAULT 'note' CHECK (type IN ('note','1on1','incident','meeting','snippet')),
	entity         TEXT NOT NULL DEFAULT '',
	tags           TEXT NOT NULL DEFAULT '',
	open_questions TEXT NOT NULL DEFAULT '',
	created_at     TEXT NOT NULL,
	updated_at     TEXT NOT NULL
);

CREATE VIRTUAL TABLE IF NOT EXISTS notes_fts USING fts5(
	title, content, entity, tags, open_questions,
	content='notes', content_rowid='id'
);

CREATE TRIGGER IF NOT EXISTS notes_ai AFTER INSERT ON notes BEGIN
	INSERT INTO notes_fts(rowid, title, content, entity, tags, open_questions)
	VALUES (new.id, new.title, new.content, new.entity, new.tags, new.open_questions);
END;

CREATE TRIGGER IF NOT EXISTS notes_ad AFTER DELETE ON notes BEGIN
	INSERT INTO notes_fts(notes_fts, rowid, title, content, entity, tags, open_questions)
	VALUES ('delete', old.id, old.title, old.content, old.entity, old.tags, old.open_questions);
END;

CREATE TRIGGER IF NOT EXISTS notes_au AFTER UPDATE ON notes BEGIN
	INSERT INTO notes_fts(notes_fts, rowid, title, content, entity, tags, open_questions)
	VALUES ('delete', old.id, old.title, old.content, old.entity, old.tags, old.open_questions);
	INSERT INTO notes_fts(rowid, title, content, entity, tags, open_questions)
	VALUES (new.id, new.title, new.content, new.entity, new.tags, new.open_questions);
END;

CREATE TABLE IF NOT EXISTS note_payloads (
	note_id    INTEGER PRIMARY KEY REFERENCES notes(id) ON DELETE CASCADE,
	kind       TEXT NOT NULL CHECK (kind IN ('transcript','snippet_raw','output')),
	language   TEXT NOT NULL DEFAULT '',
	body       TEXT NOT NULL,
	byte_size  INTEGER NOT NULL,
	created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notes_entity ON notes(entity);
CREATE INDEX IF NOT EXISTS idx_notes_status ON notes(status);
CREATE INDEX IF NOT EXISTS idx_notes_type ON notes(type);
`
	if _, err := s.db.Exec(schema); err != nil {
		return fmt.Errorf("apply schema: %w", err)
	}
	return nil
}

func now() string { return time.Now().UTC().Format(time.RFC3339) }

func normalizeType(t string) string {
	if t == "" {
		return "note"
	}
	return t
}

func normalizeStatus(st string, pinned bool) string {
	if pinned {
		return StatusPinned
	}
	if st == "" {
		return StatusInbox
	}
	return st
}

func validateTypeAndKind(t, kind string) error {
	if t != "" && !contains(ValidTypes, t) {
		return fmt.Errorf("invalid type %q (want: %s)", t, strings.Join(ValidTypes, ", "))
	}
	if kind != "" && !contains(ValidPayloadKinds, kind) {
		return fmt.Errorf("invalid payload kind %q (want: %s)", kind, strings.Join(ValidPayloadKinds, ", "))
	}
	return nil
}

func contains(list []string, v string) bool {
	for _, e := range list {
		if e == v {
			return true
		}
	}
	return false
}

// AddNote inserts a note and, if body is non-empty, its payload.
func (s *Store) AddNote(title, content, typ, status, entity, tags, questions string, pinned bool, body, kind, lang string) (int64, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return 0, errors.New("title is required")
	}
	if err := validateTypeAndKind(normalizeType(typ), kind); err != nil {
		return 0, err
	}
	if body != "" && kind == "" {
		return 0, errors.New("payload_kind is required when payload_body is provided")
	}
	if kind != "" && body == "" {
		return 0, errors.New("payload_body is required when payload_kind is provided")
	}
	ts := now()
	tx, err := s.db.Begin()
	if err != nil {
		return 0, err
	}
	defer tx.Rollback()
	res, err := tx.Exec(`INSERT INTO notes (title, content, status, type, entity, tags, open_questions, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		title, content, normalizeStatus(status, pinned), normalizeType(typ), entity, tags, questions, ts, ts)
	if err != nil {
		return 0, fmt.Errorf("insert note: %w", err)
	}
	id, err := res.LastInsertId()
	if err != nil {
		return 0, err
	}
	if body != "" {
		if _, err := tx.Exec(`INSERT INTO note_payloads (note_id, kind, language, body, byte_size, created_at)
			VALUES (?, ?, ?, ?, ?, ?)`, id, kind, lang, body, len(body), ts); err != nil {
			return 0, fmt.Errorf("insert payload: %w", err)
		}
	}
	return id, tx.Commit()
}

// UpdateNote updates the note columns and replaces the payload when
// body is non-empty. Only non-nil arguments are applied.
func (s *Store) UpdateNote(id int64, title, content, typ, entity, tags, questions, status *string, body, kind, lang *string) error {
	if typ != nil && !contains(ValidTypes, *typ) {
		return fmt.Errorf("invalid type %q (want: %s)", *typ, strings.Join(ValidTypes, ", "))
	}
	if kind != nil && !contains(ValidPayloadKinds, *kind) {
		return fmt.Errorf("invalid payload kind %q (want: %s)", *kind, strings.Join(ValidPayloadKinds, ", "))
	}
	if status != nil && !contains([]string{StatusInbox, StatusPinned, StatusArchived}, *status) {
		return fmt.Errorf("invalid status %q (want: inbox, pinned, archived)", *status)
	}
	if (body != nil && *body != "" && (kind == nil || *kind == "")) || (kind != nil && *kind != "" && (body == nil || *body == "")) {
		return errors.New("payload_body and payload_kind must be provided together")
	}

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var exists bool
	if err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM notes WHERE id = ?)`, id).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return ErrNotFound
	}

	sets, args := []string{"updated_at = ?"}, []any{now()}
	set := func(col string, v *string) {
		if v != nil {
			sets = append(sets, col+" = ?")
			args = append(args, *v)
		}
	}
	set("title", title)
	set("content", content)
	set("type", typ)
	set("entity", entity)
	set("tags", tags)
	set("open_questions", questions)
	set("status", status)
	args = append(args, id)
	if _, err := tx.Exec(`UPDATE notes SET `+strings.Join(sets, ", ")+` WHERE id = ?`, args...); err != nil {
		return fmt.Errorf("update note: %w", err)
	}

	if body != nil && *body != "" {
		if _, err := tx.Exec(`INSERT INTO note_payloads (note_id, kind, language, body, byte_size, created_at)
			VALUES (?, ?, ?, ?, ?, ?)
			ON CONFLICT(note_id) DO UPDATE SET kind = excluded.kind, language = excluded.language,
				body = excluded.body, byte_size = excluded.byte_size`,
			id, *kind, orEmpty(lang), *body, len(*body), now()); err != nil {
			return fmt.Errorf("upsert payload: %w", err)
		}
	}
	return tx.Commit()
}

func orEmpty(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

// DeleteNote removes a note and cascades to its payload.
func (s *Store) DeleteNote(id int64) error {
	res, err := s.db.Exec(`DELETE FROM notes WHERE id = ?`, id)
	if err != nil {
		return fmt.Errorf("delete note: %w", err)
	}
	n, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// SetStatus moves a note between inbox, pinned and archived.
func (s *Store) SetStatus(id int64, status string) error {
	if !contains([]string{StatusInbox, StatusPinned, StatusArchived}, status) {
		return fmt.Errorf("invalid status %q (want: inbox, pinned, archived)", status)
	}
	res, err := s.db.Exec(`UPDATE notes SET status = ?, updated_at = ? WHERE id = ?`, status, now(), id)
	if err != nil {
		return fmt.Errorf("set status: %w", err)
	}
	n, _ := res.RowsAffected()
	if n == 0 {
		return ErrNotFound
	}
	return nil
}

// GetNote returns one note with payload metadata.
func (s *Store) GetNote(id int64) (*Note, error) {
	return scanNote(s.db.QueryRow(noteQuery+` WHERE n.id = ?`, id))
}

// GetPayload returns the full payload body for a note.
func (s *Store) GetPayload(id int64) (*Payload, error) {
	var p Payload
	var lang string
	err := s.db.QueryRow(`SELECT note_id, kind, language, body, byte_size, created_at FROM note_payloads WHERE note_id = ?`, id).
		Scan(&p.NoteID, &p.Kind, &lang, &p.Body, &p.ByteSize, &p.CreatedAt)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("get payload: %w", err)
	}
	p.Language = lang
	return &p, nil
}

const noteQuery = `
SELECT n.id, n.title, n.content, n.status, n.type, n.entity, n.tags, n.open_questions,
	n.created_at, n.updated_at,
	EXISTS(SELECT 1 FROM note_payloads p WHERE p.note_id = n.id) AS has_payload,
	(SELECT p.kind FROM note_payloads p WHERE p.note_id = n.id),
	(SELECT p.language FROM note_payloads p WHERE p.note_id = n.id)
FROM notes n`

func scanNote(row *sql.Row) (*Note, error) {
	var n Note
	var kind, lang sql.NullString
	err := row.Scan(&n.ID, &n.Title, &n.Content, &n.Status, &n.Type, &n.Entity, &n.Tags, &n.OpenQuestions,
		&n.CreatedAt, &n.UpdatedAt, &n.HasPayload, &kind, &lang)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("scan note: %w", err)
	}
	if kind.Valid {
		n.PayloadKind = &kind.String
	}
	if lang.Valid {
		n.PayloadLang = &lang.String
	}
	return &n, nil
}

func scanNotes(rows *sql.Rows) ([]*Note, error) {
	defer rows.Close()
	var out []*Note
	for rows.Next() {
		var n Note
		var kind, lang sql.NullString
		if err := rows.Scan(&n.ID, &n.Title, &n.Content, &n.Status, &n.Type, &n.Entity, &n.Tags, &n.OpenQuestions,
			&n.CreatedAt, &n.UpdatedAt, &n.HasPayload, &kind, &lang); err != nil {
			return nil, err
		}
		if kind.Valid {
			n.PayloadKind = &kind.String
		}
		if lang.Valid {
			n.PayloadLang = &lang.String
		}
		out = append(out, &n)
	}
	return out, rows.Err()
}

func (f *Filter) limit() int {
	if f.Limit <= 0 {
		return 20
	}
	return f.Limit
}

func (f *Filter) wheres() ([]string, []any) {
	var conds []string
	var args []any
	if f.Status != "" {
		conds = append(conds, "n.status = ?")
		args = append(args, f.Status)
	}
	if f.Type != "" {
		conds = append(conds, "n.type = ?")
		args = append(args, f.Type)
	}
	if f.Entity != "" {
		conds = append(conds, "n.entity = ?")
		args = append(args, f.Entity)
	}
	if f.Tag != "" {
		conds = append(conds, "(',' || n.tags || ',') LIKE ?")
		args = append(args, "%,"+f.Tag+",%")
	}
	return conds, args
}

const listOrder = ` ORDER BY (n.status = 'pinned') DESC, n.updated_at DESC, n.id DESC LIMIT ?`

// ListNotes returns notes matching the filter, newest first, pinned on top.
func (s *Store) ListNotes(f Filter) ([]*Note, error) {
	conds, args := f.wheres()
	q := noteQuery
	if len(conds) > 0 {
		q += " WHERE " + strings.Join(conds, " AND ")
	}
	q += listOrder
	args = append(args, f.limit())
	rows, err := s.db.Query(q, args...)
	if err != nil {
		return nil, fmt.Errorf("list notes: %w", err)
	}
	return scanNotes(rows)
}

// SearchNotes runs an FTS5 match query combined with the structural filter.
// The query is tokenized into a safe AND match expression.
func (s *Store) SearchNotes(query string, f Filter) ([]*Note, error) {
	match, err := matchExpr(query)
	if err != nil {
		return nil, err
	}
	conds, args := f.wheres()
	q := noteQuery + " JOIN notes_fts ON notes_fts.rowid = n.id WHERE notes_fts MATCH ?"
	args = append([]any{match}, args...)
	if len(conds) > 0 {
		q += " AND " + strings.Join(conds, " AND ")
	}
	q += ` ORDER BY bm25(notes_fts) ASC, n.updated_at DESC LIMIT ?`
	args = append(args, f.limit())
	rows, err := s.db.Query(q, args...)
	if err != nil {
		return nil, fmt.Errorf("search notes: %w", err)
	}
	return scanNotes(rows)
}

// matchExpr tokenizes a user query into an FTS5 AND expression:
// each token becomes a quoted prefix term ("term*"), with special
// FTS syntax characters stripped so user input can never break the query.
func matchExpr(query string) (string, error) {
	fields := strings.Fields(query)
	if len(fields) == 0 {
		return "", errors.New("empty search query")
	}
	var terms []string
	for _, f := range fields {
		var b strings.Builder
		for _, r := range f {
			if r == '"' {
				continue // drop quotes; never allow raw FTS5 syntax
			}
			b.WriteRune(r)
		}
		t := b.String()
		if t == "" {
			continue
		}
		terms = append(terms, `"`+t+`"*`)
	}
	if len(terms) == 0 {
		return "", errors.New("empty search query")
	}
	return strings.Join(terms, " "), nil
}

// contextCutoff returns the RFC3339 cutoff string for now - days.
func contextCutoff(days int) string {
	if days <= 0 {
		days = 30
	}
	return time.Now().UTC().AddDate(0, 0, -days).Format(time.RFC3339)
}

// ContextByEntity returns recent notes for an entity (within days) plus
// pinned notes for it, ordered newest first.
func (s *Store) ContextByEntity(entity string, days int) ([]*Note, error) {
	if entity == "" {
		return nil, errors.New("entity is required")
	}
	cutoff := contextCutoff(days)
	rows, err := s.db.Query(noteQuery+`
		WHERE (n.entity = ? OR (',' || n.tags || ',') LIKE ?)
			AND ((n.created_at >= ?) OR n.status = 'pinned' OR n.type = 'incident')
		ORDER BY n.updated_at DESC, n.id DESC LIMIT 50`,
		entity, "%,"+entity+",%", cutoff)
	if err != nil {
		return nil, fmt.Errorf("context by entity: %w", err)
	}
	return scanNotes(rows)
}

// DigestSummary aggregates the recent activity for get_digest.
type DigestSummary struct {
	Since      string   `json:"since"`
	Total      int      `json:"total"`
	ByType     map[string]int `json:"by_type"`
	ByStatus   map[string]int `json:"by_status"`
	Incidents  int      `json:"incidents"`
	WithQuestions []*Note `json:"notes_with_open_questions"`
	Recent     []*Note  `json:"recent"`
}

// Digest returns an aggregate view of the notes created in the last days.
func (s *Store) Digest(days int) (*DigestSummary, error) {
	if days <= 0 {
		days = 7
	}
	cutoff := contextCutoff(days)
	d := &DigestSummary{
		Since:    cutoff,
		ByType:   map[string]int{},
		ByStatus: map[string]int{},
	}
	var openIDs []int64
	rows, err := s.db.Query(`SELECT id, type, status, open_questions FROM notes WHERE created_at >= ? ORDER BY updated_at DESC`, cutoff)
	if err != nil {
		return nil, fmt.Errorf("digest: %w", err)
	}
	type mini struct {
		id      int64
		q       string
	}
	var minis []mini
	for rows.Next() {
		var id int64
		var typ, status, q string
		if err := rows.Scan(&id, &typ, &status, &q); err != nil {
			rows.Close()
			return nil, err
		}
		d.Total++
		d.ByType[typ]++
		d.ByStatus[status]++
		if typ == "incident" {
			d.Incidents++
		}
		minis = append(minis, mini{id: id, q: q})
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return nil, err
	}
	for _, m := range minis {
		if strings.TrimSpace(m.q) != "" {
			openIDs = append(openIDs, m.id)
		}
	}
	for _, id := range openIDs {
		n, err := s.GetNote(id)
		if err == nil {
			d.WithQuestions = append(d.WithQuestions, n)
		}
	}
	recent, err := s.ListNotes(Filter{Limit: 10})
	if err != nil {
		return nil, err
	}
	d.Recent = recent
	return d, nil
}
