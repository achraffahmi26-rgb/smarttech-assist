#!/usr/bin/env bash
# SmartTech Assist database backup.
#   SQLite (dev):  DATABASE_URL="file:./dev.db"  -> consistent copy
#   MySQL (prod):  DATABASE_URL="mysql://user:pass@host:3306/db" -> mysqldump
# Usage: scripts/backup-db.sh [output-dir]   (default: ./backups, or $BACKUP_DIR)
# DATABASE_URL is read from the environment, else from backend/.env.
# The password is never printed and never passed on the command line.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(dirname "$SCRIPT_DIR")"
OUT_DIR="${1:-${BACKUP_DIR:-$REPO_ROOT/backups}}"
mkdir -p "$OUT_DIR"
STAMP="$(date +%Y%m%d-%H%M%S)"

if [ -z "${DATABASE_URL:-}" ] && [ -f "$REPO_ROOT/backend/.env" ]; then
  DATABASE_URL="$(grep -E '^DATABASE_URL=' "$REPO_ROOT/backend/.env" | tail -1 | cut -d= -f2- | tr -d '"' | tr -d "'")"
fi
if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is not set (env or backend/.env)." >&2
  exit 1
fi

case "$DATABASE_URL" in
  file:*)
    # Prisma resolves SQLite paths relative to backend/prisma/.
    REL_PATH="${DATABASE_URL#file:}"
    case "$REL_PATH" in
      /*) DB_PATH="$REL_PATH" ;;
      *) DB_PATH="$REPO_ROOT/backend/prisma/$REL_PATH" ;;
    esac
    if [ ! -f "$DB_PATH" ]; then
      echo "SQLite database not found: $DB_PATH" >&2
      exit 1
    fi
    DEST="$OUT_DIR/smarttech-$STAMP.db"
    if command -v sqlite3 >/dev/null 2>&1; then
      # Online backup: consistent even while the API is running.
      sqlite3 "$DB_PATH" ".backup '$DEST'"
    else
      cp "$DB_PATH" "$DEST"
    fi
    echo "SQLite backup written: $DEST"
    ;;
  mysql://*)
    if ! command -v mysqldump >/dev/null 2>&1; then
      echo "mysqldump not found. Install the MySQL client tools." >&2
      exit 1
    fi
    # Parse mysql://user:pass@host:port/dbname without echoing the password.
    REST="${DATABASE_URL#mysql://}"
    CREDS="${REST%@*}"
    HOSTPART="${REST##*@}"
    DB_USER="${CREDS%%:*}"
    DB_PASS=""
    case "$CREDS" in *:*) DB_PASS="${CREDS#*:}" ;; esac
    HOSTPORT="${HOSTPART%%/*}"
    DB_NAME="${HOSTPART#*/}"
    DB_NAME="${DB_NAME%%\?*}"
    DB_HOST="${HOSTPORT%%:*}"
    DB_PORT="3306"
    case "$HOSTPORT" in *:*) DB_PORT="${HOSTPORT##*:}" ;; esac
    DEST="$OUT_DIR/smarttech-$STAMP.sql"
    MYSQL_PWD="$DB_PASS" mysqldump \
      --single-transaction --routines --triggers \
      -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME" > "$DEST"
    echo "MySQL backup written: $DEST"
    ;;
  *)
    echo "Unsupported DATABASE_URL scheme (expected file: or mysql://)." >&2
    exit 1
    ;;
esac
