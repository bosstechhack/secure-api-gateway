# Demo script (about 3 minutes)

**Before you start**

- Open `/demo` in the browser and a terminal in the project folder. On a server, the terminal is your SSH window.
- With Ollama, check that `docker compose ps ollama` says `healthy`, and ask one question to warm it up.
- Reload the page, so that it starts with a new user.

| Time | Click | Say |
|---|---|---|
| 0:00 | Nothing yet | "This is an API gateway that I turned into a small gateway for AI models. Every request goes through it: it checks who you are, limits how much you use, and only then calls the service or the model." |
| 0:20 | **Ask** (not logged in) | "Without a login I get a 401. The model was never called." |
| 0:30 | **Register**, then **Log in** | "The login gives a token that is valid for 15 minutes. The session is in Redis, so a logout works at once." |
| 0:45 | **Get my profile**, twice | "The second answer says `X-Cache: HIT`. It came from Redis, not from the database." |
| 1:00 | **Ask** | "The answer streams in word by word. The gateway passes on each piece as it arrives. My question had an email and a phone number, but the model only got `[EMAIL]` and `[PHONE]`. On my 100 test sentences the masker finds about 87% of them, so it lowers the risk but is not a guarantee." |
| 1:30 | In the terminal: `docker compose stop ollama`, then **Ask** | "I just stopped the main model. The user still gets an answer, and `Answered by` shows the backup. The gateway only switches before the first word, because two half answers would be mixed together." |
| 2:00 | Nothing | "Each user has 20,000 tokens per day. I reserve the highest possible cost in Redis before the call and correct it afterwards. So 50 requests at once cannot get past the limit." |
| 2:20 | **Fake an ADMIN header** | "I claim to be an admin in a header. The gateway ignores it and answers 403, because the role comes from the signed token." |
| 2:35 | **Log out**, then **Reuse the token after logout** | "The same token is dead right after the logout." |
| 2:45 | **Send 120 quick requests** (always last: it blocks you for up to a minute) | "The rate limit answers 429 after 100 requests a minute." |

**After the demo:** `docker compose --profile ollama up -d --wait`

With the mock model only, skip the row at 1:30 and run `bash scripts/demo-fallback.sh` instead.

## Two scripts for the terminal

Each one logs in a new user, shows one feature with an explanation, and puts the gateway back to normal. They work on the computer where the project runs, at port 5000. They restart the gateway, so do not run them while someone else uses the link.

| Command | What it shows |
|---|---|
| `bash scripts/demo-token-limit.sh` | The first question is answered. The next two get a 429, because too few tokens are left. |
| `bash scripts/demo-fallback.sh` | The main model gets a wrong port, and the backup model answers. |

## Questions you may get

- **Why reserve tokens before the call?** The real number is only known at the end. If I only counted afterwards, many requests at the same moment would all see the old number and pass.
- **Why cut the connection when a model dies in the middle?** The status 200 is already sent. A cut connection is the only honest sign that the answer is incomplete.
- **What happens if Redis is down?** Requests fail with a logged error and do not hang. Sessions and limits live in Redis, so letting requests through would switch the security off.
- **What would you improve?** Detect names and addresses, not only emails and phones. Limit by IP as well as by account, so several accounts do not get several limits. Run more than one gateway behind a load balancer.
