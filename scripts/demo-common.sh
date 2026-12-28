# Shared by the demo scripts. Do not run this file directly.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

G=http://localhost:5000
JSON='Content-Type: application/json'
ANSWER=$(mktemp -d) # a folder for the headers and the body of the last chat

# Restarts only the gateway. A setting in front of the call wins over .env for this one start.
restart_gateway() {
    docker compose up -d --wait gateway > "$ANSWER/docker" 2>&1 || { cat "$ANSWER/docker"; return 1; }
}

# Runs at the end, also after an error or Ctrl+C, so the demo settings never stay active.
cleanup() {
    echo
    echo "Putting the gateway back to its normal settings..."
    if restart_gateway; then echo "Done."; else echo "That failed. Run: docker compose up -d --wait gateway"; fi
    rm -rf "$ANSWER"
}

# Creates a new user for every run, so tokens spent earlier do not matter.
login() {
    local user
    user="{\"name\":\"Demo\",\"email\":\"demo$(date +%s)$RANDOM@example.com\",\"password\":\"password123\"}"
    curl -sf -o /dev/null -X POST "$G/api/v1/auth/register" -H "$JSON" -d "$user"
    TOKEN=$(curl -sf -X POST "$G/api/v1/auth/login" -H "$JSON" -d "$user" | jq -r '.data.accessToken')
}

# Sends one question and sets STATUS and MODEL.
ask() {
    STATUS=$(curl -s -D "$ANSWER/headers" -o "$ANSWER/body" -w '%{http_code}' -X POST "$G/api/ai/chat" \
        -H "Authorization: Bearer $TOKEN" -H "$JSON" -d "{\"messages\":[{\"role\":\"user\",\"content\":\"$1\"}]}")
    MODEL=$(tr -d '\r' < "$ANSWER/headers" | awk -F': ' 'tolower($1) == "x-ai-model" {print $2}')
}

# The answer is a stream of "data: {...}" lines. This joins the words again.
answer_text() { sed -n 's/^data: {/{/p' "$ANSWER/body" | jq -rj '.choices[0].delta.content // empty'; }

if ! curl -sf -o /dev/null "$G/health/ready"; then
    echo "The gateway is not running. Start it with: docker compose up -d --build --wait"
    exit 1
fi
