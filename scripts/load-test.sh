#!/usr/bin/env bash
# Measures requests per second and latency through the gateway.
# Usage: scripts/load-test.sh [GATEWAY_URL]
# First start the stack with a high rate limit, otherwise you only measure 429 answers:
#   RATE_LIMIT_MAX=1000000 docker compose up -d --build --wait
# Needs: curl, jq, Node.js (autocannon is downloaded by npx).
set -euo pipefail

G="${1:-http://localhost:5000}"
EMAIL="load$(date +%s)@example.com"
JSON=(-H 'Content-Type: application/json')

curl -s -X POST "$G/api/v1/auth/register" "${JSON[@]}" \
    -d "{\"name\":\"Load Test\",\"email\":\"$EMAIL\",\"password\":\"password123\"}" > /dev/null
TOKEN=$(curl -s -X POST "$G/api/v1/auth/login" "${JSON[@]}" \
    -d "{\"email\":\"$EMAIL\",\"password\":\"password123\"}" | jq -r '.data.accessToken')

echo "== GET /health/live (gateway only, no auth)"
npx --yes autocannon -c 50 -d 15 "$G/health/live"

echo "== GET /api/users/me (JWT check + Redis session check + Redis cache)"
npx --yes autocannon -c 50 -d 15 -H "Authorization: Bearer $TOKEN" "$G/api/users/me"
