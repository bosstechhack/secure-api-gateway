#!/usr/bin/env bash
# End-to-end check of the running stack.
# Usage: scripts/smoke-test.sh [GATEWAY_URL] [USER_SERVICE_URL]
#   GATEWAY_URL defaults to http://localhost:5000
#   USER_SERVICE_URL (optional) is only reachable in local Compose; when given,
#   the script also checks that the User Service rejects calls that skip the gateway.
set -euo pipefail

G="${1:-http://localhost:5000}"
US="${2:-}"
EMAIL="smoke$(date +%s)$RANDOM@example.com"
PASS="password123"
failures=0

check() { # name expected actual
    if [[ "$2" == "$3" ]]; then echo "PASS  $1"; else echo "FAIL  $1 (expected $2, got $3)"; failures=$((failures + 1)); fi
}
status() { curl -s -o /dev/null -w '%{http_code}' "$@"; }
cache_header() { curl -s -D - -o /dev/null "$@" | tr -d '\r' | awk -F': ' 'tolower($1)=="x-cache" {print $2}'; }

check "liveness"  200 "$(status "$G/health/live")"
check "readiness" 200 "$(status "$G/health/ready")"

check "register" 201 "$(status -X POST "$G/api/v1/auth/register" -H 'Content-Type: application/json' \
    -d "{\"name\":\"Smoke Test\",\"email\":\"$EMAIL\",\"password\":\"$PASS\"}")"
check "duplicate register" 409 "$(status -X POST "$G/api/v1/auth/register" -H 'Content-Type: application/json' \
    -d "{\"name\":\"Smoke Test\",\"email\":\"$EMAIL\",\"password\":\"$PASS\"}")"
check "wrong password" 401 "$(status -X POST "$G/api/v1/auth/login" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"password\":\"wrong-password\"}")"

LOGIN=$(curl -s -X POST "$G/api/v1/auth/login" -H 'Content-Type: application/json' \
    -d "{\"email\":\"$EMAIL\",\"password\":\"$PASS\"}")
TOKEN=$(echo "$LOGIN" | jq -r '.data.accessToken')
REFRESH=$(echo "$LOGIN" | jq -r '.data.refreshToken')
check "login returns tokens" true "$([[ "$TOKEN" != null && "$REFRESH" != null ]] && echo true || echo false)"

AUTH=(-H "Authorization: Bearer $TOKEN")
check "no token" 401 "$(status "$G/api/users/me")"
check "profile via proxy" 200 "$(status "${AUTH[@]}" "$G/api/users/me")"
check "profile served from Redis cache" HIT "$(cache_header "${AUTH[@]}" "$G/api/users/me")"
check "update name" 200 "$(status -X PATCH "${AUTH[@]}" -H 'Content-Type: application/json' -d '{"name":"Smoke Renamed"}' "$G/api/users/me")"
check "cache cleared after update" "Smoke Renamed" "$(curl -s "${AUTH[@]}" "$G/api/users/me" | jq -r '.data.name')"
check "forged role header ignored" 403 "$(status "${AUTH[@]}" -H 'x-authenticated-user-role: ADMIN' "$G/api/users")"
check "admin route blocked for USER" 403 "$(status "${AUTH[@]}" "$G/api/v1/auth/admin")"

CHAT='{"messages":[{"role":"user","content":"Say hello"}]}'
check "chat needs a login" 401 "$(status -X POST "$G/api/ai/chat" -H 'Content-Type: application/json' -d "$CHAT")"
check "chat answer arrives completely" "data: [DONE]" \
    "$(curl -sN -X POST "${AUTH[@]}" "$G/api/ai/chat" -H 'Content-Type: application/json' -d "$CHAT" | grep . | tail -n 1)"

if [[ -n "$US" ]]; then
    check "user service rejects calls without gateway token" 401 \
        "$(status -H 'x-authenticated-user-role: ADMIN' "$US/users")"
fi

NEW_REFRESH=$(curl -s -X POST "$G/api/v1/auth/refresh" -H 'Content-Type: application/json' \
    -d "{\"refreshToken\":\"$REFRESH\"}" | jq -r '.data.refreshToken')
check "refresh issues new token" true "$([[ "$NEW_REFRESH" != null && "$NEW_REFRESH" != "$REFRESH" ]] && echo true || echo false)"
check "old refresh token rejected" 401 "$(status -X POST "$G/api/v1/auth/refresh" -H 'Content-Type: application/json' \
    -d "{\"refreshToken\":\"$REFRESH\"}")"

check "logout" 200 "$(status -X POST "${AUTH[@]}" "$G/api/v1/auth/logout")"
check "token dead after logout" 401 "$(status "${AUTH[@]}" "$G/api/users/me")"

echo
if (( failures > 0 )); then echo "$failures check(s) failed"; exit 1; fi
echo "All checks passed"
