// Package cli implements the tinto command line interface.
package cli

import (
	"errors"
	"fmt"
	"io"
	"os"
	"strconv"
	"strings"

	"tinto/internal/store"

	"github.com/spf13/cobra"
)

// dbPathOverride is set by the global --db flag; empty means the default
// location under ~/.local/share/tinto (or TINTO_DB_PATH).
var dbPathOverride string

// NewRoot builds the tinto root command.
func NewRoot() *cobra.Command {
	root := &cobra.Command{
		Use:   "tinto",
		Short: "Personal technical memory: notes, incidents, 1:1s and snippets",
		Long: `tinto stores lightweight notes with full-text search and keeps
heavyweight payloads (transcripts, snippets, outputs) attached but separate.

Works as a CLI for humans and as an MCP stdio server for AI agents.`,
		SilenceUsage: true,
	}
	root.PersistentFlags().StringVar(&dbPathOverride, "db", "", "database path (default ~/.local/share/tinto/tinto.db)")
	root.AddCommand(
		newAddCmd(),
		newLsCmd(),
		newFindCmd(),
		newShowCmd(),
		newPinCmd(),
		newArchiveCmd(),
		newRmCmd(),
		newMcpCmd(),
		newServeCmd(),
	)
	return root
}

func openStore() (*store.Store, error) {
	dbPath := dbPathOverride
	if dbPath == "" {
		dbPath = os.Getenv("TINTO_DB_PATH")
	}
	if dbPath == "" {
		p, err := store.DefaultDBPath()
		if err != nil {
			return nil, err
		}
		dbPath = p
	}
	return store.Open(dbPath)
}

func newAddCmd() *cobra.Command {
	var (
		content     string
		noteType    string
		entity      string
		tags        string
		questions   string
		pin         bool
		payloadFile string
		payloadKind string
		lang        string
	)
	cmd := &cobra.Command{
		Use:   "add <title>",
		Short: "Add a new note",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			title := args[0]
			if content == "" {
				data, err := io.ReadAll(cmd.InOrStdin())
				if err != nil {
					return fmt.Errorf("read content from stdin: %w", err)
				}
				content = strings.TrimSpace(string(data))
			}
			var body string
			if payloadFile != "" {
				data, err := os.ReadFile(payloadFile)
				if err != nil {
					return fmt.Errorf("read payload file: %w", err)
				}
				body = string(data)
			}
			s, err := openStore()
			if err != nil {
				return err
			}
			defer s.Close()
			id, err := s.AddNote(title, content, noteType, "", entity, tags, questions, pin, body, payloadKind, lang)
			if err != nil {
				return err
			}
			fmt.Fprintf(cmd.OutOrStdout(), "added note %d\n", id)
			return nil
		},
	}
	cmd.Flags().StringVarP(&content, "content", "c", "", "note content (summary or markdown); read from stdin if omitted")
	cmd.Flags().StringVarP(&noteType, "type", "T", "", "note type: note, 1on1, incident, meeting, snippet")
	cmd.Flags().StringVarP(&entity, "entity", "e", "", "related entity, e.g. repo:pagos-api or person:nombre")
	cmd.Flags().StringVarP(&tags, "tags", "t", "", "comma-separated tags")
	cmd.Flags().StringVarP(&questions, "questions", "q", "", "open questions or points pending validation")
	cmd.Flags().BoolVar(&pin, "pin", false, "create the note as pinned")
	cmd.Flags().StringVar(&payloadFile, "payload-file", "", "path to a file with heavyweight content (transcript, snippet, output)")
	cmd.Flags().StringVar(&payloadKind, "payload-kind", "", "payload kind: transcript, snippet_raw, output")
	cmd.Flags().StringVarP(&lang, "lang", "l", "", "payload language, e.g. sql, bash, json, text")
	return cmd
}

func filterFromFlags(cmd *cobra.Command) (store.Filter, error) {
	var f store.Filter
	statuses := 0
	for _, flag := range []string{"pin", "inbox", "archived"} {
		v, _ := cmd.Flags().GetBool(flag)
		if v {
			statuses++
			switch flag {
			case "pin":
				f.Status = store.StatusPinned
			case "inbox":
				f.Status = store.StatusInbox
			case "archived":
				f.Status = store.StatusArchived
			}
		}
	}
	if statuses > 1 {
		return f, errors.New("--pin, --inbox and --archived are mutually exclusive")
	}
	f.Type, _ = cmd.Flags().GetString("type")
	f.Entity, _ = cmd.Flags().GetString("entity")
	f.Tag, _ = cmd.Flags().GetString("tag")
	limit, _ := cmd.Flags().GetInt("limit")
	f.Limit = limit
	return f, nil
}

func addFilterFlags(cmd *cobra.Command) {
	cmd.Flags().Bool("pin", false, "list only pinned notes")
	cmd.Flags().Bool("inbox", false, "list only inbox notes")
	cmd.Flags().Bool("archived", false, "list only archived notes")
	cmd.Flags().StringP("type", "T", "", "filter by note type")
	cmd.Flags().StringP("entity", "e", "", "filter by exact entity")
	cmd.Flags().StringP("tag", "t", "", "filter by tag")
	cmd.Flags().Int("limit", 20, "maximum number of notes")
}

func printNotes(out io.Writer, notes []*store.Note) {
	if len(notes) == 0 {
		fmt.Fprintln(out, "no notes")
		return
	}
	for _, n := range notes {
		marker := map[string]string{
			store.StatusPinned:   "📌",
			store.StatusArchived: "🗄",
			store.StatusInbox:    "📥",
		}[n.Status]
		fmt.Fprintf(out, "%d %s [%s] %s", n.ID, marker, n.Type, n.Title)
		extras := []string{}
		if n.Entity != "" {
			extras = append(extras, n.Entity)
		}
		if n.Tags != "" {
			extras = append(extras, "#"+strings.ReplaceAll(n.Tags, ",", " #"))
		}
		if n.HasPayload {
			k := "payload"
			if n.PayloadKind != nil {
				k = *n.PayloadKind
			}
			extras = append(extras, "📎"+k)
		}
		if len(extras) > 0 {
			fmt.Fprintf(out, "  (%s)", strings.Join(extras, ", "))
		}
		fmt.Fprintln(out)
	}
}

func newLsCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "ls",
		Short: "List notes, newest first",
		RunE: func(cmd *cobra.Command, args []string) error {
			f, err := filterFromFlags(cmd)
			if err != nil {
				return err
			}
			s, err := openStore()
			if err != nil {
				return err
			}
			defer s.Close()
			notes, err := s.ListNotes(f)
			if err != nil {
				return err
			}
			printNotes(cmd.OutOrStdout(), notes)
			return nil
		},
	}
	addFilterFlags(cmd)
	return cmd
}

func newFindCmd() *cobra.Command {
	cmd := &cobra.Command{
		Use:   "find <query>",
		Short: "Full-text search across notes (FTS5)",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			f, err := filterFromFlags(cmd)
			if err != nil {
				return err
			}
			s, err := openStore()
			if err != nil {
				return err
			}
			defer s.Close()
			notes, err := s.SearchNotes(args[0], f)
			if err != nil {
				return err
			}
			printNotes(cmd.OutOrStdout(), notes)
			return nil
		},
	}
	addFilterFlags(cmd)
	return cmd
}

func parseID(arg string) (int64, error) {
	id, err := strconv.ParseInt(strings.TrimSpace(arg), 10, 64)
	if err != nil || id <= 0 {
		return 0, fmt.Errorf("invalid note id %q", arg)
	}
	return id, nil
}

func newShowCmd() *cobra.Command {
	var raw bool
	cmd := &cobra.Command{
		Use:   "show <id>",
		Short: "Show a note's card and metadata (--raw prints the payload body)",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			id, err := parseID(args[0])
			if err != nil {
				return err
			}
			s, err := openStore()
			if err != nil {
				return err
			}
			defer s.Close()
			n, err := s.GetNote(id)
			if err != nil {
				return err
			}
			out := cmd.OutOrStdout()
			if raw {
				p, err := s.GetPayload(id)
				if err != nil {
					return err
				}
				fmt.Fprint(out, p.Body)
				if !strings.HasSuffix(p.Body, "\n") {
					fmt.Fprintln(out)
				}
				return nil
			}
			fmt.Fprintf(out, "title:       %s\n", n.Title)
			fmt.Fprintf(out, "id:          %d\n", n.ID)
			fmt.Fprintf(out, "type:        %s\n", n.Type)
			fmt.Fprintf(out, "status:      %s\n", n.Status)
			if n.Entity != "" {
				fmt.Fprintf(out, "entity:      %s\n", n.Entity)
			}
			if n.Tags != "" {
				fmt.Fprintf(out, "tags:        %s\n", n.Tags)
			}
			if n.OpenQuestions != "" {
				fmt.Fprintf(out, "questions:   %s\n", n.OpenQuestions)
			}
			if n.HasPayload {
				kind := "?"
				if n.PayloadKind != nil {
					kind = *n.PayloadKind
				}
				lang := "text"
				if n.PayloadLang != nil && *n.PayloadLang != "" {
					lang = *n.PayloadLang
				}
				fmt.Fprintf(out, "payload:     %s (%s)\n", kind, lang)
			}
			fmt.Fprintf(out, "created_at:  %s\n", n.CreatedAt)
			fmt.Fprintf(out, "updated_at:  %s\n", n.UpdatedAt)
			if n.Content != "" {
				fmt.Fprintln(out, "\n--- content ---")
				fmt.Fprintln(out, n.Content)
			}
			return nil
		},
	}
	cmd.Flags().BoolVar(&raw, "raw", false, "print the payload body instead of the note card")
	return cmd
}

func newPinCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "pin <id>",
		Short: "Pin a note",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			return setStatusCmd(cmd, args, store.StatusPinned)
		},
	}
}

func newArchiveCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "archive <id>",
		Short: "Archive a note",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			return setStatusCmd(cmd, args, store.StatusArchived)
		},
	}
}

func setStatusCmd(cmd *cobra.Command, args []string, status string) error {
	id, err := parseID(args[0])
	if err != nil {
		return err
	}
	s, err := openStore()
	if err != nil {
		return err
	}
	defer s.Close()
	if err := s.SetStatus(id, status); err != nil {
		return err
	}
	fmt.Fprintf(cmd.OutOrStdout(), "note %d → %s\n", id, status)
	return nil
}

func newRmCmd() *cobra.Command {
	return &cobra.Command{
		Use:   "rm <id>",
		Short: "Delete a note (and its payload)",
		Args:  cobra.ExactArgs(1),
		RunE: func(cmd *cobra.Command, args []string) error {
			id, err := parseID(args[0])
			if err != nil {
				return err
			}
			s, err := openStore()
			if err != nil {
				return err
			}
			defer s.Close()
			if err := s.DeleteNote(id); err != nil {
				return err
			}
			fmt.Fprintf(cmd.OutOrStdout(), "deleted note %d\n", id)
			return nil
		},
	}
}
