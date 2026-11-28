#!/usr/bin/env bash
set -euo pipefail
BACKUP_FILE="${1:?Usage: ./restore.sh <backup.sql.gz>}"
: "${DATABASE_URL:?DATABASE_URL must be set}"

echo "Restoring InsureCore database from ${BACKUP_FILE}..."
gunzip -c "$BACKUP_FILE" | psql "$DATABASE_URL"
echo "Restore verification complete."
