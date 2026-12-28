#!/usr/bin/env bash
# Backup tinto's SQLite database safely (online, WAL-aware).
# Install as a daily cron/systemd timer on the server:
#   crontab:  30 3 * * * /usr/local/bin/backup-tinto.sh /var/lib/tinto /var/backups/tinto 14
set -euo pipefail

DB_DIR="${1:-/var/lib/tinto}"
BACKUP_DIR="${2:-/var/backups/tinto}"
KEEP_DAYS="${3:-14}"
DB="$DB_DIR/tinto.db"

mkdir -p "$BACKUP_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"
TMP="$(mktemp "$BACKUP_DIR/.tinto-$STAMP.XXXXXX")"

# sqlite3 .backup uses SQLite's online backup API: safe while the server runs.
if command -v sqlite3 >/dev/null 2>&1; then
	sqlite3 "$DB" ".backup '$TMP'"
else
	# Fallback: wal_checkpoint(TRUNCATE) then copy. Good enough for a small DB.
	sqlite3 "$DB" "PRAGMA wal_checkpoint(TRUNCATE);" >/dev/null
	cp "$DB" "$TMP"
fi

mv "$TMP" "$BACKUP_DIR/tinto-$STAMP.db"
gzip -f "$BACKUP_DIR/tinto-$STAMP.db"

# Retention
find "$BACKUP_DIR" -name 'tinto-*.db.gz' -mtime "+$KEEP_DAYS" -delete

echo "backup written: $BACKUP_DIR/tinto-$STAMP.db.gz"
