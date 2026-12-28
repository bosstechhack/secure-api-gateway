#!/usr/bin/env bash
# Shows the daily token limit. Usage: bash scripts/demo-token-limit.sh
source "$(dirname "$0")/demo-common.sh"
trap cleanup EXIT

LIMIT=115
MAX_ANSWER=100

echo "1. Starting the gateway with a tiny limit: $LIMIT tokens per user per day."
AI_DAILY_TOKEN_LIMIT=$LIMIT AI_MAX_ANSWER_TOKENS=$MAX_ANSWER restart_gateway
login
USER_ID=$(curl -sf "$G/api/users/me" -H "Authorization: Bearer $TOKEN" | jq -r '.data.id')

echo "2. A new user sends the same short question three times."
echo "   Each time the gateway first reserves about 108 tokens:"
echo "   about 8 for the question and $MAX_ANSWER for the longest allowed answer."
echo
for i in 1 2 3; do
    ask hi
    sleep 0.5 # the real cost is written just after the answer ends
    USED=$(docker compose exec -T redis redis-cli get "ai_tokens:$USER_ID:$(date -u +%F)" | tr -d '\r')
    if [[ "$STATUS" == 200 ]]; then
        echo "   Question $i: 200, answered. Real cost so far: $USED tokens."
    elif [[ "$STATUS" == 429 ]]; then
        echo "   Question $i: 429, refused. $USED used + 108 to reserve is more than $LIMIT."
    else
        echo "   Question $i: $STATUS, not expected in this demo: $(cat "$ANSWER/body")"
        exit 1
    fi
done

echo
echo "3. What the user sees: $(jq -r '.message' "$ANSWER/body")"
echo
echo "What this shows: the check happens before the model is called, so a refused question"
echo "costs nothing. The counter is in Redis and starts at 0 again at 00:00 UTC."
