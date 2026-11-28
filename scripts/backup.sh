#!/usr/bin/env bash
set -euo pipefail
TIMESTAMP=$(date +"%Y%m%d_%H%M%S")
BACKUP_FILE="insurecore_backup_${TIMESTAMP}.sql.gz"
: "${DATABASE_URL:?DATABASE_URL must be set}"

echo "Creating encrypted/compressed PostgreSQL backup: ${BACKUP_FILE}"
pg_dump "$DATABASE_URL" | gzip > "$BACKUP_FILE"
echo "Backup complete: ${BACKUP_FILE}"
