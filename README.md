# Secure API Gateway

An API gateway I built with Node.js. It is the one public door to a backend: it checks who you are, what you may do and how often you call, then passes the request to a private service.

![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
[![CI](https://github.com/bosstechhack/secure-api-gateway/actions/workflows/ci.yml/badge.svg)](https://github.com/bosstechhack/secure-api-gateway/actions/workflows/ci.yml)

## Highlights

- One command starts everything: gateway, private User Service, PostgreSQL and Redis (`docker compose up`).
- Real security, not a toy: JWT access and refresh tokens with rotation, instant logout, roles, rate limiting, and a secret token between services.
- Measured: about 5,400 requests per second and p99 under 20 ms on the cached profile route (4-core laptop, everything on one machine).
- Tested: 17 end-to-end checks run in GitHub Actions on every push.
- Documented: Swagger docs at `/docs`, a demo page at `/demo`, and a deploy guide.

## What is an API gateway?

A backend often has many small services. Without a gateway, each one has to check logins and be open to the internet. A gateway sits in front of them: clients only talk to the gateway, it checks the login once, and the services stay hidden. Think of a hotel desk. You show your ID at the desk, then go to your room, and the rooms never check ID.

## Architecture

Every request goes through the gateway. Nothing reaches the User Service directly.

```mermaid
flowchart LR
    C["Client<br/>(browser, app, curl)"] --> G["API Gateway<br/>checks login, role<br/>and rate limit"]
    G -->|"only if allowed"| U["User Service<br/>(private)"]
    U --> P[("PostgreSQL<br/>users")]
    G <--> R[("Redis<br/>sessions, rate limit, cache")]
```

In short:
1. The client sends a request to the gateway.
2. The gateway checks the login (JWT), the role and the rate limit. It uses Redis for sessions, rate-limit counters and cached replies. Register, login and token refresh also ask the User Service (to create a user, check a password, or look a user up).
3. If the request is allowed, the gateway forwards it to the private User Service with a secret token.
4. The User Service reads or writes the users in PostgreSQL and the answer goes back the same way.

On a real server, Caddy sits in front of the gateway and adds HTTPS.

| Part | Role | Public? |
|---|---|---|
| Gateway (Node, Express 5) | Auth, sessions, roles, rate limiting, caching, reverse proxy | Yes, through Caddy |
| User Service (Node, Express 5) | Owns the `users` table, bcrypt, profile data | No, private network only |
| PostgreSQL 16 | User data | No |
| Redis 7 | Sessions, refresh tokens, rate-limit counters, cache | No |

## Features

- **Reverse proxy:** the gateway is the only public door. It checks the token, then forwards the call to the private User Service and adds the secret token. `routes.config.js` lists every forwarded endpoint with its roles, cache time, timeout and body size. Anything not listed gets a 404.
- **JWT tokens:** access token for 15 minutes, refresh token for 7 days.
- **Refresh rotation:** each refresh gives a new pair. The old one stops working.
- **Instant logout:** the session is deleted in Redis, so the token dies at once.
- **Roles:** `USER` and `ADMIN`. Others get 403 on admin routes.
- **Rate limit:** 100 requests per minute per IP. After that, 429.
- **Cache:** your profile is cached in Redis for 30 seconds.
- **Trust between services:** fake identity headers from clients are removed.
- **Private data:** emails and phone numbers are hidden before a chat reaches the model.
- **Safe input:** input validation, parameterised SQL, bcrypt.
- **Logs:** a request id on every response and log line, plus health checks.

## Run it in 5 minutes

### What you need
- **Git**: https://git-scm.com
- **Docker with Docker Compose**: install Docker Desktop (Windows, Mac) or Docker Engine (Linux) and make sure it is **running**.
- **Node.js** (only to generate secrets in step 3): https://nodejs.org. If you prefer, `openssl rand -hex 32` does the same job.

### 1. Clone
```bash
git clone https://github.com/bosstechhack/secure-api-gateway.git
cd secure-api-gateway
```

### 2. Create your settings file
```bash
cp .env.example .env          # Windows PowerShell: copy .env.example .env
```

### 3. Fill in three secrets
Run this command **three times** and copy each result:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```
Open `.env` in any editor and paste one value after each of these:
```
JWT_SECRET=<first value>
JWT_REFRESH_SECRET=<second value>
INTERNAL_SERVICE_TOKEN=<third value>
```
Leave everything else as it is. `DOMAIN` and `CLIENT_ORIGIN` are only needed on a real server. `.env` holds secrets and is never uploaded to Git.

### 4. Start everything
```bash
docker compose up --build
```
The first run takes a few minutes while images download and build. When the logs settle and say `API Gateway listening`, it is ready.

### 5. Check that it works
Open **http://localhost:5000/health/ready** in your browser. You should see `{"status":"ready"}`.

### 6. Try it
In a second terminal (macOS, Linux or Git Bash on Windows):
```bash
# register
curl -s -X POST localhost:5000/api/v1/auth/register -H 'Content-Type: application/json' \
  -d '{"name":"Asha","email":"asha@example.com","password":"password123"}'

# log in: copy "accessToken" from the answer
curl -s -X POST localhost:5000/api/v1/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"asha@example.com","password":"password123"}'

# read your profile (paste the token)
curl -s localhost:5000/api/users/me -H "Authorization: Bearer <accessToken>"

# a normal user is not allowed to list all users: expect 403
curl -s localhost:5000/api/users -H "Authorization: Bearer <accessToken>"
```

### 7. (Optional) Make an admin
New sign-ups are always `USER`. To create an `ADMIN`:
```bash
docker compose exec \
  -e ADMIN_NAME="Admin" -e ADMIN_EMAIL="admin@example.com" -e ADMIN_PASSWORD="a-password-of-12-or-more" \
  user-service npm run create-admin
```


<details>
<summary>Something went wrong? Troubleshooting</summary>

| Problem | Fix |
|---|---|
| `Set JWT_SECRET in .env` (or another name) | That value is missing or empty in `.env`. Fill it in and run again. |
| `Cannot connect to the Docker daemon` | Start Docker Desktop and wait until it says it is running. |
| `port is already allocated` (5000 or 5001) | Another program uses that port. Stop it, or change the left-hand number in the `ports:` lines of `docker-compose.yml`. |
| Changed `.env` but nothing changed | Run `docker compose up --build --force-recreate`. |
| Secrets rejected | `JWT_SECRET` and `JWT_REFRESH_SECRET` must each be at least 32 characters. |

</details>

<details>
<summary>Run without Docker</summary>

You need Node.js 22, PostgreSQL and Redis running locally.
```bash
createdb secure_api_gateway
psql -d secure_api_gateway -f User_Service/sql/schema.sql

# terminal 1: User Service
cd User_Service && npm ci
PORT=5001 DATABASE_URL=postgres://postgres:<password>@localhost:5432/secure_api_gateway npm start

# terminal 2: Gateway
cd Secure_Api_GateWays && npm ci
PORT=5000 REDIS_URL=redis://localhost:6379 USER_SERVICE_URL=http://localhost:5001 \
JWT_SECRET=<32+ chars> JWT_REFRESH_SECRET=<other 32+ chars> npm start
```
(Without `USER_SERVICE_AUTH=shared-secret`, the services skip the secret-token check, which is fine for local use only.)

</details>

### 8. Chat
The project starts with a mock model, so this works without downloading anything (`-N` shows each word as it arrives):
```bash
curl -N localhost:5000/api/ai/chat -H "Authorization: Bearer <accessToken>" -H 'Content-Type: application/json' \
  -d '{"messages":[{"role":"user","content":"What is an API gateway?"}]}'
```

**Chat with a real model.** Ollama runs a free model on your own machine. Add this to `.env`:
```
AI_SERVICE_URL=http://ollama:11434/v1
AI_MODEL=llama3.2:1b
```
Then start Ollama. The first start downloads the model (about 1.3 GB), so it can take some minutes. The command returns when the model is loaded:
```bash
docker compose --profile ollama up -d --build --wait
```
Until the model is loaded, the backup model answers.

Run the same `curl` again. To go back to the mock model, remove the two lines and run `docker compose up -d`.

**If the model fails, a second one answers.** The gateway tries the backup model when the first one cannot be reached, answers with an error, or sends nothing for 20 seconds. The `X-AI-Model` response header shows who answered. To see it, break the address of the first model for one start and run the `curl` again with `-i`:
```bash
AI_SERVICE_URL=http://mock-llm:9999/v1 docker compose up -d gateway   # X-AI-Model: mock-backup
docker compose up -d gateway                                      # back to normal
```
Once the first words have reached the user, the gateway does not switch, because the user would get two answers mixed together. It cuts the connection instead.

**Use a real model as the backup.** By default the backup is the mock model, which only repeats your question. Set these in `.env` to change it, then run `docker compose up -d --wait gateway`:

| Backup | Settings | Good to know |
|---|---|---|
| A second Ollama model | `AI_BACKUP_SERVICE_URL=http://ollama:11434/v1`<br>`AI_BACKUP_MODEL=qwen2.5:0.5b` | Download it once: `docker compose exec ollama ollama pull qwen2.5:0.5b` (about 400 MB). It helps when one model fails, but not when Ollama itself is down. |
| A hosted model, such as Gemini | `AI_BACKUP_SERVICE_URL=https://generativelanguage.googleapis.com/v1beta/openai`<br>`AI_BACKUP_MODEL=<model name>`<br>`AI_BACKUP_API_KEY=<your key>` | It also helps when Ollama is down. Chats leave your computer, and Google may use free-tier chats to improve its products. Not tested in this project yet. |

**Each user has a daily token limit** (20,000 by default). Before each chat the gateway reserves the highest possible cost in Redis: the question plus the longest allowed answer. Afterwards it replaces that with the number the model reports. When too little is left, the answer is a 429 until 00:00 UTC. Change it with `AI_DAILY_TOKEN_LIMIT` and `AI_MAX_ANSWER_TOKENS` in `.env`.

### 9. Private data in chats
Before a chat reaches the model, `asha@example.com` becomes `[EMAIL]` and `98765 43210` becomes `[PHONE]`. The masker is a short list of patterns in `src/utils/maskPii.js`. The real value is not put back, so the answer contains `[EMAIL]` too.

`cd Secure_Api_GateWays && npm run pii-report` measures it on 100 labelled sentences:

| | Precision (of what was hidden, how much was right) | Recall (of what is there, how much was hidden) |
|---|---|---|
| Email | 93.5% (29 of 31) | 87.9% (29 of 33) |
| Phone | 85.0% (34 of 40) | 87.2% (34 of 39) |

6 of 36 clean sentences were changed by mistake. I wrote the sentences before the patterns and did not tune the patterns to them afterwards. But the set is small and made up, with many hard cases on purpose, so real chats will give other numbers.

**What the masker does not catch**
- Spelled-out or disguised values: `asha at example dot com`, `rahul[at]example[dot]com`, `nine eight seven ...`, digits of other scripts such as `९८७६५४३२१०`.
- Unusual formats: `98765.43210`, `Mob9876543210`, `1800 123 4567`. From `o'brien@example.com` it hides only `brien@example.com`.
- Any other private data: names, addresses, card, Aadhaar and account numbers, passwords.

**What it hides by mistake:** 10-digit numbers that start with 6 to 9 look like an Indian mobile number, for example an order number or a PNR. So does `git@github.com` look like an email.

It lowers the risk. It is not a guarantee that no private data reaches the model.

To stop: `docker compose down` (add `-v` to also delete the data).

## Try it in your browser

After step 5:

- http://localhost:5000/docs : Swagger page. Log in, click Authorize, paste the token, try the endpoints.
- http://localhost:5000/demo : a simple demo page with buttons. It shows a cache hit, a missing token (401), a fake admin header (403), a used-after-logout token (401), too many requests (429), and a chat whose answer streams in word by word.

## API

Base URL: `http://localhost:5000`

| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/v1/auth/register` | none | Create an account (`name`, `email`, `password` 8 to 72 characters) |
| POST | `/api/v1/auth/login` | none | Returns `accessToken` and `refreshToken` |
| POST | `/api/v1/auth/refresh` | none | Exchange a refresh token for a new pair |
| POST | `/api/v1/auth/logout` | Bearer | End the session |
| GET | `/api/v1/auth/me` | Bearer | Decoded token claims |
| GET | `/api/v1/auth/admin` | Bearer, ADMIN | Admin-only check |
| GET | `/api/users/me` | Bearer | Your profile (cached 30 s) |
| PATCH | `/api/users/me` | Bearer | Update your name |
| GET | `/api/users` | Bearer, ADMIN | List users (newest 100) |
| POST | `/api/ai/chat` | Bearer | Chat with an LLM. The answer is streamed |
| GET | `/health/live` · `/health/ready` | none | Liveness and readiness |

Errors always look like `{ "success": false, "message": "...", "requestId": "..." }`.

## Testing

`scripts/smoke-test.sh` runs 19 end-to-end checks (20 when you also pass the User Service address, as in the command below) against a running stack: register, duplicate email, wrong password, login, profile through the proxy, a Redis cache hit, cache clearing, a forged ADMIN header (blocked), a streamed chat answer, a direct call to the User Service without the secret (blocked), refresh rotation, logout and token revocation. GitHub Actions runs it on every push and pull request.

```bash
bash scripts/smoke-test.sh http://localhost:5000 http://localhost:5001
```
(Needs `bash`, `curl` and `jq`. On Windows use Git Bash. If you see `$'\r': command not found`, run `sed -i 's/\r$//' scripts/smoke-test.sh` once.)

**Failure tests** (Jest and Supertest) check how the gateway behaves when things break: Redis down, a frozen or crashing User Service, bad input, and many refreshes at once. **Route tests** check `routes.config.js`: roles, caching, body limits, and that AI answers are streamed piece by piece. Both start their own gateway and fake services, and only need a Redis on port 6379:

```bash
docker run --rm -d --name test-redis -p 6379:6379 redis:7-alpine
cd Secure_Api_GateWays
npm ci
npm test
docker stop test-redis
```

**User Service tests** need nothing running: `cd User_Service && npm ci && npm test`.

## Load test

`scripts/load-test.sh` uses [autocannon](https://github.com/mcollina/autocannon) to measure throughput and latency through the gateway. Start the stack with a high rate limit first, otherwise you only measure 429 answers:

```bash
RATE_LIMIT_MAX=1000000 docker compose up -d --build --wait
bash scripts/load-test.sh
```

Result on a 4-core test machine (gateway, User Service, PostgreSQL, Redis and the load tool all on the same machine, 50 connections, 15 seconds each, no errors):

| Endpoint | What it exercises | Requests/sec | Latency p50 / p99 |
|---|---|---|---|
| `GET /health/live` | gateway only | about 8,000 | 5 ms / 16 ms |
| `GET /api/users/me` | JWT check, Redis session check, Redis cache hit | about 5,400 | 8 ms / 19 ms |

Numbers depend on the machine. Run the script on your own server to get your own.

## Deploy

Runs on one small VM with Docker Compose. Caddy adds free HTTPS, and only ports 80 and 443 are public:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build
```

Step-by-step guide: [docs/DEPLOY.md](docs/DEPLOY.md), for a public link to your own computer or for a server. What to show and say in a 3-minute demo: [docs/DEMO.md](docs/DEMO.md).

## Project structure

```text
secure-api-gateway/
├── Secure_Api_GateWays/        # API Gateway
│   ├── src/
│   │   ├── config/             # environment and Redis setup
│   │   ├── routes/             # URL → handler mapping
│   │   ├── controllers/        # request in, response out
│   │   ├── services/           # auth logic, Redis sessions, cache, User Service and LLM clients
│   │   ├── middlewares/        # JWT, roles, rate limit, request id, logging, errors
│   │   ├── validations/        # input rules
│   │   ├── proxy/              # reverse proxy and route config
│   │   ├── utils/              # JWT helpers, errors, logger
│   │   └── openapi.yaml        # API description shown at /docs
│   └── public/                 # demo page shown at /demo
├── User_Service/               # private service
│   ├── routes/                 # /users and /internal/users
│   ├── src/                    # controllers, services, repositories (SQL), config
│   ├── sql/schema.sql          # users table
│   └── scripts/create-admin.js # create or promote an admin
├── Mock_LLM/server.js          # pretend LLM for development and tests
├── deploy/Caddyfile            # HTTPS reverse proxy
├── scripts/smoke-test.sh       # end-to-end checks
├── scripts/load-test.sh        # throughput and latency test
├── scripts/demo-*.sh           # show the token limit and the backup model
├── docs/DEPLOY.md              # public link or server, step by step
├── docs/DEMO.md                # 3-minute demo script
└── docker-compose.yml, docker-compose.prod.yml, .env.example
```

## Decisions I made and what they cost

| Decision | Why | Trade-off |
|---|---|---|
| Gateway pattern | Auth, limits and logging live in one place, not in every service | One more hop on each request |
| Sessions in Redis alongside JWTs | Logout and token revocation take effect immediately | Redis must be available |
| Shared secret between gateway and User Service | Simple, and blocks forged identity headers | Not mTLS. Fine on a private network |
| Fixed-window rate limit per IP | Simple and cheap | Allows short bursts at window edges |
| Single VM with Docker Compose | Cheap and easy to run | Not highly available |

## Known limitations

- One active session per user. Logging in on a second device logs out the first.
- The AI token limit is per account, so someone with several accounts gets several limits.
- Gmail addresses are normalised (dots removed) before storage.
- No unit tests yet. The smoke test covers the main flows and the failure tests cover the gateway; the User Service has no tests of its own.

## What I would do next

1. Unit tests, and tests for the User Service.
2. Metrics and alerts (Prometheus, Grafana).
3. Detect stolen refresh tokens, and lock accounts after many failed logins.
4. Database migrations instead of one `schema.sql`.
5. Several gateway copies behind a load balancer. The gateway keeps no state in memory, so this works. Set `TRUST_PROXY_HOPS` to the number of proxies in front.

Later: managed Redis and PostgreSQL, a sliding-window rate limit per user and route, one session per device, short-lived signed tokens or mutual TLS between services, a secrets manager, a circuit breaker with retries, tracing with OpenTelemetry, and Terraform.

## Author

Ashish Ranjan, B.Tech CSE, IIIT Kottayam
[GitHub](https://github.com/bosstechhack) · [LinkedIn](https://www.linkedin.com/in/ashish-ranjan-5556922a1)
