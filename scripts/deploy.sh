#!/usr/bin/env bash
# Build and (re)start Grove with Docker. Creates .env with random secrets on first run.
set -euo pipefail
cd "$(dirname "$0")/.."

if [ ! -f .env ]; then
  umask 077
  sed -e "s|^APP_PASSWORD=.*|APP_PASSWORD=$(openssl rand -base64 12 | tr -d '/+=' | cut -c1-14)|" \
      -e "s|^API_TOKEN=.*|API_TOKEN=$(openssl rand -hex 24)|" \
      -e "s|^SESSION_SECRET=.*|SESSION_SECRET=$(openssl rand -hex 32)|" \
      .env.example > .env
  echo "Created .env with fresh secrets."
fi
mkdir -p data
docker compose up -d --build
echo "Waiting for health…"
for _ in $(seq 1 30); do
  [ "$(docker inspect -f '{{.State.Health.Status}}' grove 2>/dev/null)" = healthy ] && { echo "Grove is up on port $(grep -E '^GROVE_PORT=' .env | cut -d= -f2 || echo 8088)"; exit 0; }
  sleep 2
done
echo "Grove did not become healthy; check: docker logs grove" >&2; exit 1
