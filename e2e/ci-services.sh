#!/usr/bin/env bash
# Startet in der CI die Dienste für die Ende-zu-Ende-Tests: PostgreSQL 17 mit logischer Replikation,
# den Test-Anmeldedienst, die echte API aus dem Backend-Job (build/api) und PowerSync als Docker-Image.
# Erwartet DB_PASSWORD, TEST_LOGIN_SECRET, LOGS und POWERSYNC_IMAGE aus der Umgebung des Jobs.
set -euo pipefail
mkdir -p "$LOGS"

docker run -d --name postgres --network host -e POSTGRES_DB=shinka -e POSTGRES_USER=shinka \
  -e POSTGRES_PASSWORD="$DB_PASSWORD" postgres:17 -c wal_level=logical 2>&1 | tee "$LOGS/start-postgres.log"
for _ in $(seq 1 60); do docker exec postgres pg_isready -U shinka -d shinka -h localhost && break; sleep 1; done
docker exec postgres psql -U shinka -d shinka -v ON_ERROR_STOP=1 \
  -c "CREATE ROLE powersync_repl LOGIN REPLICATION PASSWORD 'repl-e2e'" -c "CREATE DATABASE powersync_storage" \
  2>&1 | tee -a "$LOGS/start-postgres.log"

TEST_LOGIN_PORT=6061 TEST_LOGIN_PUBLIC_URL=http://localhost:6061 \
  nohup node infra/test-login/server.mjs > "$LOGS/test-login.log" 2>&1 &
SHINKA_DB_URL=jdbc:postgresql://localhost:5432/shinka SHINKA_DB_USER=shinka SHINKA_DB_PASSWORD="$DB_PASSWORD" \
SHINKA_AUTH_JWKS_URI=http://localhost:6061/auth/v1/.well-known/jwks.json \
SHINKA_AUTH_ISSUER=http://localhost:6061/auth/v1 SHINKA_SUPABASE_SECRET_KEY="$TEST_LOGIN_SECRET" \
SHINKA_SYNC_AUDIENCE=http://powersync.shinka.test:8090 SHINKA_SYNC_ISSUER=http://api.shinka.test:8080 \
SHINKA_SYNC_SIGNING_KEY="$(node tools/generate-sync-key.mjs)" SHINKA_WEB_ORIGINS=http://localhost:8081 \
SHINKA_MAINTENANCE_CRON=- \
  nohup java -jar build/api/shinka-app-*.jar > "$LOGS/api.log" 2>&1 &
node e2e/wait-for.mjs http://localhost:8080/actuator/health 120

docker exec -i postgres psql -U shinka -d shinka -v ON_ERROR_STOP=1 -v replication_role=powersync_repl \
  < infra/powersync/source-setup.sql 2>&1 | tee "$LOGS/start-powersync.log"
docker run -d --name powersync --network host \
  -v "$PWD/infra/powersync/service.yaml:/config/service.yaml:ro" \
  -v "$PWD/sync/sync-config.yaml:/config/sync-config.yaml:ro" \
  -e PS_SOURCE_URI=postgresql://powersync_repl:repl-e2e@localhost:5432/shinka \
  -e PS_STORAGE_URI="postgresql://shinka:$DB_PASSWORD@localhost:5432/powersync_storage" \
  -e PS_PORT=8090 -e PS_JWKS_URI=http://localhost:8080/.well-known/jwks.json \
  -e PS_AUDIENCE=http://powersync.shinka.test:8090 \
  "$POWERSYNC_IMAGE" start -r unified -c /config/service.yaml 2>&1 | tee -a "$LOGS/start-powersync.log"
node e2e/wait-for.mjs http://localhost:8090/probes/liveness 120
