// Package mcp exposes tinto as an MCP server over stdio for AI agents.
package mcp

import (
	"context"
	"encoding/json"
	"fmt"

	"github.com/modelcontextprotocol/go-sdk/mcp"

	"tinto/internal/store"
)

// serverInstructions is the guide given to agents through the MCP
// instructions field.
const serverInstructions = `Antes de ejecutar tareas técnicas, depurar o preparar 1:1s, consulta get_context en tinto usando repo:<nombre> o person:<nombre>. Revisa open_questions, incidentes y acuerdos. Si falta contexto importante, haz 2-3 preguntas concretas al usuario antes de empezar y propón mejoras o advertencias basadas en lo guardado. No cargues get_note_payload a menos que has_payload sea true y necesites el código o transcript exacto.`

// ---- tool input types ----

type saveNoteIn struct {
	Title         string `json:"title" jsonschema:"short note title (required)"`
	Content       string `json:"content" jsonschema:"light summary or markdown body of the note"`
	Type          *string `json:"type,omitempty" jsonschema:"note type: note, 1on1, incident, meeting or snippet (default note)"`
	Entity        *string `json:"entity,omitempty" jsonschema:"related entity, e.g. repo:pagos-api or person:nombre"`
	Tags          *string `json:"tags,omitempty" jsonschema:"comma-separated tags"`
	OpenQuestions *string `json:"open_questions,omitempty" jsonschema:"open questions or points pending validation"`
	Status        *string `json:"status,omitempty" jsonschema:"initial status: inbox (default), pinned or archived"`
	PayloadBody   *string `json:"payload_body,omitempty" jsonschema:"heavyweight content: full transcript, raw snippet or output"`
	PayloadKind   *string `json:"payload_kind,omitempty" jsonschema:"payload kind: transcript, snippet_raw or output (required with payload_body)"`
	PayloadLang   *string `json:"payload_lang,omitempty" jsonschema:"payload language, e.g. sql, bash, json, text"`
}

type searchNotesIn struct {
	Query  string  `json:"query" jsonschema:"full-text search query (required)"`
	Type   *string `json:"type,omitempty" jsonschema:"filter by note type"`
	Entity *string `json:"entity,omitempty" jsonschema:"filter by exact entity, e.g. repo:pagos-api"`
	Status *string `json:"status,omitempty" jsonschema:"filter by status: inbox, pinned or archived"`
	Tag    *string `json:"tag,omitempty" jsonschema:"filter by tag"`
	Limit  *int    `json:"limit,omitempty" jsonschema:"max results (default 20)"`
}

type listNotesIn struct {
	Type   *string `json:"type,omitempty" jsonschema:"filter by note type"`
	Entity *string `json:"entity,omitempty" jsonschema:"filter by exact entity"`
	Status *string `json:"status,omitempty" jsonschema:"filter by status: inbox, pinned or archived"`
	Tag    *string `json:"tag,omitempty" jsonschema:"filter by tag"`
	Limit  *int    `json:"limit,omitempty" jsonschema:"max results (default 20)"`
}

type updateNoteIn struct {
	ID            int64   `json:"id" jsonschema:"note id to update (required)"`
	Title         *string `json:"title,omitempty" jsonschema:"new title"`
	Content       *string `json:"content,omitempty" jsonschema:"new summary content"`
	Type          *string `json:"type,omitempty" jsonschema:"new note type"`
	Entity        *string `json:"entity,omitempty" jsonschema:"new entity"`
	Tags          *string `json:"tags,omitempty" jsonschema:"new comma-separated tags"`
	OpenQuestions *string `json:"open_questions,omitempty" jsonschema:"new open questions"`
	Status        *string `json:"status,omitempty" jsonschema:"new status: inbox, pinned or archived"`
	PayloadBody   *string `json:"payload_body,omitempty" jsonschema:"replacement payload body (requires payload_kind)"`
	PayloadKind   *string `json:"payload_kind,omitempty" jsonschema:"payload kind: transcript, snippet_raw or output"`
	PayloadLang   *string `json:"payload_lang,omitempty" jsonschema:"payload language"`
}

type idIn struct {
	ID int64 `json:"id" jsonschema:"note id (required)"`
}

type noteIDIn struct {
	NoteID int64 `json:"note_id" jsonschema:"note id whose payload to fetch (required)"`
}

type getContextIn struct {
	Entity string `json:"entity" jsonschema:"entity to recall, e.g. repo:pagos-api or person:nombre (required)"`
	Days   *int   `json:"days,omitempty" jsonschema:"lookback window in days (default 30)"`
}

type getDigestIn struct {
	Days *int `json:"days,omitempty" jsonschema:"lookback window in days (default 7)"`
}

// ---- result helpers ----

func textResult(v any) (*mcp.CallToolResult, any, error) {
	b, err := json.MarshalIndent(v, "", "  ")
	if err != nil {
		b = []byte(fmt.Sprintf("%+v", v))
	}
	return &mcp.CallToolResult{Content: []mcp.Content{&mcp.TextContent{Text: string(b)}}}, nil, nil
}

func errResult(err error) (*mcp.CallToolResult, any, error) {
	return &mcp.CallToolResult{
		IsError: true,
		Content: []mcp.Content{&mcp.TextContent{Text: err.Error()}},
	}, nil, nil
}

func notFound(err error) bool { return err == store.ErrNotFound }

// Serve runs the tinto MCP server over stdio until ctx is cancelled.
func Serve(ctx context.Context, s *store.Store) error {
	server := newServer(s)
	return server.Run(ctx, &mcp.StdioTransport{})
}

// newServer builds the tinto MCP server: instructions, tools and handlers.
func newServer(s *store.Store) *mcp.Server {
	server := mcp.NewServer(&mcp.Implementation{Name: "tinto", Version: "0.1.0"},
		&mcp.ServerOptions{Instructions: serverInstructions})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "save_note",
		Description: "Save a note (summary + optional heavyweight payload). Use entity like repo:<name> or person:<name> so get_context can recall it later.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in saveNoteIn) (*mcp.CallToolResult, any, error) {
		var status, kind, lang string
		if in.Status != nil {
			status = *in.Status
		}
		if in.PayloadKind != nil {
			kind = *in.PayloadKind
		}
		if in.PayloadLang != nil {
			lang = *in.PayloadLang
		}
		id, err := s.AddNote(in.Title, in.Content, deref(in.Type), status, deref(in.Entity), deref(in.Tags),
			deref(in.OpenQuestions), status == store.StatusPinned, deref(in.PayloadBody), kind, lang)
		if err != nil {
			return errResult(err)
		}
		return textResult(map[string]any{"saved": true, "id": id})
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "search_notes",
		Description: "Full-text search (FTS5) across titles, content, entity, tags and open questions.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in searchNotesIn) (*mcp.CallToolResult, any, error) {
		notes, err := s.SearchNotes(in.Query, filter(in.Type, in.Entity, in.Status, in.Tag, in.Limit))
		if err != nil {
			return errResult(err)
		}
		return textResult(notes)
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "list_notes",
		Description: "List notes newest first with structural filters. Returns metadata only; payload bodies are never included.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in listNotesIn) (*mcp.CallToolResult, any, error) {
		notes, err := s.ListNotes(filter(in.Type, in.Entity, in.Status, in.Tag, in.Limit))
		if err != nil {
			return errResult(err)
		}
		return textResult(notes)
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "update_note",
		Description: "Update note fields; only provided fields change. Provide payload_body and payload_kind together to replace the payload.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in updateNoteIn) (*mcp.CallToolResult, any, error) {
		if err := s.UpdateNote(in.ID, in.Title, in.Content, in.Type, in.Entity, in.Tags, in.OpenQuestions,
			in.Status, in.PayloadBody, in.PayloadKind, in.PayloadLang); err != nil {
			if notFound(err) {
				return errResult(fmt.Errorf("note %d not found", in.ID))
			}
			return errResult(err)
		}
		return textResult(map[string]any{"updated": true, "id": in.ID})
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "delete_note",
		Description: "Delete a note and its payload permanently.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in idIn) (*mcp.CallToolResult, any, error) {
		if err := s.DeleteNote(in.ID); err != nil {
			if notFound(err) {
				return errResult(fmt.Errorf("note %d not found", in.ID))
			}
			return errResult(err)
		}
		return textResult(map[string]any{"deleted": true, "id": in.ID})
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "get_context",
		Description: "Recall the context stored for an entity (repo:<name> or person:<name>): recent notes, incidents, agreements and open questions. Consult this before technical tasks, debugging or 1:1 prep.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in getContextIn) (*mcp.CallToolResult, any, error) {
		notes, err := s.ContextByEntity(in.Entity, derefInt(in.Days))
		if err != nil {
			return errResult(err)
		}
		return textResult(notes)
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "get_digest",
		Description: "Aggregate summary of recent activity: counts by type and status, incidents, notes with open questions.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in getDigestIn) (*mcp.CallToolResult, any, error) {
		d, err := s.Digest(derefInt(in.Days))
		if err != nil {
			return errResult(err)
		}
		return textResult(d)
	})

	mcp.AddTool(server, &mcp.Tool{
		Name:        "get_note_payload",
		Description: "Return the full heavyweight payload body for a note (transcript, raw snippet or output). Load it only when has_payload is true and you need the exact code or transcript.",
	}, func(ctx context.Context, req *mcp.CallToolRequest, in noteIDIn) (*mcp.CallToolResult, any, error) {
		p, err := s.GetPayload(in.NoteID)
		if err != nil {
			if notFound(err) {
				return errResult(fmt.Errorf("no payload for note %d", in.NoteID))
			}
			return errResult(err)
		}
		return textResult(p)
	})

	return server
}

func deref(p *string) string {
	if p == nil {
		return ""
	}
	return *p
}

func derefInt(p *int) int {
	if p == nil {
		return 0
	}
	return *p
}

func filter(typ, entity, status, tag *string, limit *int) store.Filter {
	f := store.Filter{
		Type:   deref(typ),
		Entity: deref(entity),
		Status: deref(status),
		Tag:    deref(tag),
		Limit:  derefInt(limit),
	}
	return f
}
