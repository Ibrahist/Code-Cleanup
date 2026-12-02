# Operations Guide

## Database Backup & Restore (SQLite)

### Backup

When running with Docker Compose (`docker/docker-compose.yml`), the SQLite database lives inside the `cleanup_data` volume at `/app/data/code-cleanup.db`.

```bash
mkdir -p backups
docker compose -f docker/docker-compose.yml exec -T web \
  sqlite3 /app/data/code-cleanup.db ".backup '/tmp/backup.db'" && \
docker compose -f docker/docker-compose.yml cp web:/tmp/backup.db \
  "./backups/code-cleanup-$(date -u +%Y%m%dT%H%M%SZ).db"
```

### Restore

```bash
docker compose -f docker/docker-compose.yml stop web worker
docker compose -f docker/docker-compose.yml cp \
  ./backups/code-cleanup-YYYYMMDDTHHMMSSZ.db web:/app/data/code-cleanup.db
docker compose -f docker/docker-compose.yml up -d web worker
```

## Rollback Procedure

`scripts/deploy.sh` records the last healthy image tag in `/tmp/code-cleanup-last-good-image` and backs up the database before pulling the new image.

If `GET /api/health` fails to return HTTP 200 within `MAX_WAIT_SECONDS` (default 120s), `deploy.sh` automatically restores the previous image tag and exits non-zero.

### Manual Rollback

```bash
./scripts/deploy.sh ghcr.io/<org>/code-cleanup:<previous-version> docker/docker-compose.yml
```

### Rollback Rehearsal Checklist

1. Deploy a known-good image (`tag-a`) and verify `GET /api/health` returns `{"status":"ok","db":"connected"}`.
2. Trigger a deployment with a broken health endpoint or invalid startup environment (`tag-bad`).
3. Confirm `scripts/deploy.sh` polls `/api/health`, times out cleanly, reverts `CODE_CLEANUP_IMAGE` to `tag-a`, restarts `web` and `worker`, and exits with code `1`.
4. Verify `GET /api/health` is healthy again and SQLite data from before the failed deploy is intact.

## Hosted vs Local Mode

- **Local mode (`CODE_CLEANUP_MODE=local`)**: No login required. Local directories are restricted to `ALLOWED_SCAN_ROOT`.
- **Hosted mode (`CODE_CLEANUP_MODE=hosted`)**: Requires `AUTH_SECRET`, `AUTH_GITHUB_ID`, `AUTH_GITHUB_SECRET`, and `SCAN_SANDBOX_MODE=docker` so untrusted repositories run inside `Dockerfile.sandbox` with `--network none`, `--read-only`, and CPU/memory caps.
