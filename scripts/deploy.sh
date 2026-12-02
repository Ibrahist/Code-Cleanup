#!/usr/bin/env bash
set -euo pipefail

# Zero-downtime-style deployment with database backup, health check, and automatic rollback.
# Usage: ./scripts/deploy.sh <new-image> [compose-file] [health-url]

NEW_IMAGE="${1:?Usage: deploy.sh <new-image> [compose-file] [health-url]}"
COMPOSE_FILE="${2:-docker/docker-compose.yml}"
HEALTH_URL="${3:-http://127.0.0.1:3000/api/health}"
BACKUP_DIR="${BACKUP_DIR:-/var/backups/code-cleanup}"
MAX_WAIT_SECONDS="${MAX_WAIT_SECONDS:-120}"

PREV_IMAGE="$(docker compose -f "$COMPOSE_FILE" images -q web 2>/dev/null | head -n 1 || true)"
PREV_TAG_FILE="/tmp/code-cleanup-last-good-image"
PREV_TAG=""
if [[ -f "$PREV_TAG_FILE" ]]; then
  PREV_TAG="$(cat "$PREV_TAG_FILE")"
fi

echo "Deploying image: $NEW_IMAGE"
mkdir -p "$BACKUP_DIR"

# 1. Back up SQLite database inside named volume if available
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
if docker compose -f "$COMPOSE_FILE" ps -q web >/dev/null 2>&1 && [[ -n "$(docker compose -f "$COMPOSE_FILE" ps -q web)" ]]; then
  echo "Backing up database to $BACKUP_DIR/code-cleanup-$TIMESTAMP.db"
  docker compose -f "$COMPOSE_FILE" exec -T web sh -c 'if [ -f /app/data/code-cleanup.db ]; then cat /app/data/code-cleanup.db; fi' \
    > "$BACKUP_DIR/code-cleanup-$TIMESTAMP.db" || true
fi

# 2. Pull and start the new image
export CODE_CLEANUP_IMAGE="$NEW_IMAGE"
docker compose -f "$COMPOSE_FILE" pull web worker
docker compose -f "$COMPOSE_FILE" up -d --remove-orphans web worker

# 3. Poll /api/health up to MAX_WAIT_SECONDS
DEADLINE=$(( $(date +%s) + MAX_WAIT_SECONDS ))
HEALTHY=0
while (( $(date +%s) < DEADLINE )); do
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    HEALTHY=1
    break
  fi
  sleep 3
done

if [[ "$HEALTHY" -eq 1 ]]; then
  echo "Health check succeeded at $HEALTH_URL"
  echo "$NEW_IMAGE" > "$PREV_TAG_FILE"
  exit 0
fi

# 4. Rollback automatically on failure
echo "ERROR: Health check failed after ${MAX_WAIT_SECONDS}s. Initiating automatic rollback..." >&2
if [[ -n "$PREV_TAG" ]]; then
  echo "Rolling back to previous image: $PREV_TAG"
  export CODE_CLEANUP_IMAGE="$PREV_TAG"
  docker compose -f "$COMPOSE_FILE" pull web worker || true
  docker compose -f "$COMPOSE_FILE" up -d web worker
elif [[ -n "$PREV_IMAGE" ]]; then
  echo "Rolling back to container image ID: $PREV_IMAGE"
  export CODE_CLEANUP_IMAGE="$PREV_IMAGE"
  docker compose -f "$COMPOSE_FILE" up -d web worker
fi
exit 1
