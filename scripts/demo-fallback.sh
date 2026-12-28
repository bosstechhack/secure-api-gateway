#!/usr/bin/env bash
# Shows the backup model taking over. Usage: bash scripts/demo-fallback.sh
source "$(dirname "$0")/demo-common.sh"
trap cleanup EXIT

login
echo "1. Everything works. The user asks a question."
ask "Say hello in five words"
echo "   Status $STATUS, answered by: ${MODEL:-nobody}"
echo "   Answer: $(answer_text)"
echo
echo "2. Now the main model breaks: the gateway gets a port where nothing is running."
AI_SERVICE_URL=http://mock-llm:9999/v1 restart_gateway
ask "Say hello in five words"
echo "   Status $STATUS, answered by: ${MODEL:-nobody}"
if [[ "$STATUS" != 200 ]]; then
    echo "   No backup answered. Check AI_BACKUP_SERVICE_URL and AI_BACKUP_MODEL in .env."
    exit 1
fi
echo "   Answer: $(answer_text)"
echo
echo "3. The reason is in the gateway log:"
docker compose logs --no-log-prefix gateway | grep '"message":"Model failed"' | tail -n 1 |
    jq -r '"   \(.model) failed: \(.cause // .error | split("\n")[0])"'
echo
echo "What this shows: the user still gets an answer and does not see an error. The gateway"
echo "switches only before the first word, because two half answers would be mixed together."
