package cli

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/spf13/cobra"

	"tinto/internal/api"
	"tinto/internal/mcp"
)

func newServeCmd() *cobra.Command {
	var (
		addr  string
		token string
		cors  string
	)
	cmd := &cobra.Command{
		Use:   "serve",
		Short: "Run the tinto MCP server over Streamable HTTP (for remote agents)",
		Long: `Run the tinto MCP server over Streamable HTTP, protected by a static
bearer token. TLS is expected to terminate at a reverse proxy in front
(Caddy, nginx, ...).

Environment: TINTO_ADDR, TINTO_TOKEN, TINTO_DB_PATH, TINTO_CORS_ORIGIN (flags take precedence).
The server refuses to start without a token.`,
		RunE: func(cmd *cobra.Command, args []string) error {
			if token == "" {
				return errors.New("a bearer token is required: set --token or TINTO_TOKEN (generate one with: openssl rand -hex 32)")
			}
			if addr == "" {
				addr = ":8080"
			}
			s, err := openStore()
			if err != nil {
				return err
			}
			defer s.Close()

			// Root mux: the REST API for the web front under /api/, the MCP
			// server (which also serves /healthz) everywhere else.
			root := http.NewServeMux()
			root.Handle("/api/", api.NewHandler(s, token, cors))
			root.Handle("/", mcp.NewHTTPHandler(s, token))

			srv := &http.Server{
				Addr:              addr,
				Handler:           root,
				ReadHeaderTimeout: 10 * time.Second,
			}

			ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
			defer stop()

			errCh := make(chan error, 1)
			go func() {
				if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
					errCh <- err
				}
			}()
			fmt.Fprintf(cmd.OutOrStdout(), "tinto MCP server listening on %s\n", addr)
			select {
			case err := <-errCh:
				return err
			case <-ctx.Done():
				shutdownCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
				defer cancel()
				return srv.Shutdown(shutdownCtx)
			}
		},
	}
	cmd.Flags().StringVar(&addr, "addr", envOr("TINTO_ADDR", ":8080"), "listen address")
	cmd.Flags().StringVar(&token, "token", os.Getenv("TINTO_TOKEN"), "bearer token required by API and MCP clients")
	cmd.Flags().StringVar(&cors, "cors-origin", envOr("TINTO_CORS_ORIGIN", "*"), "Access-Control-Allow-Origin for the REST API (empty disables CORS)")
	return cmd
}

func envOr(key, fallback string) string {
	if v := os.Getenv(key); v != "" {
		return v
	}
	return fallback
}
