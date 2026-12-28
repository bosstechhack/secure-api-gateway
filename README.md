# GuardGate – Secure LLM Gateway

GuardGate is a gateway, built with Node.js, that protects an ordinary backend service and an AI model with the same login, limits and logs. Clients talk only to the gateway. It checks who you are, what you may do and how much you use, and only then calls the private service or the model.

[![CI](https://github.com/bosstechhack/secure-api-gateway/actions/workflows/ci.yml/badge.svg)](https://github.com/bosstechhack/secure-api-gateway/actions/workflows/ci.yml)
![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)

**In short**

- **Secure:** JWT login, single-use refresh tokens, instant logout, roles and rate limiting.
- **Made for AI:** streamed chat answers, a backup model, a daily token limit per user, and masking of emails and phone numbers.
- **Tested:** 101 gateway tests, 7 User Service tests and 20 end-to-end checks, all run by GitHub Actions.
- **Easy to try:** one command starts everything. The default AI model is a mock, so you need no API key and no GPU.

**Contents:** [Problem](#the-problem) · [Features](#features) · [Architecture](#architecture) · [Quick start](#quick-start) · [AI chat](#ai-chat) · [Settings](#settings) · [API](#api) · [Demo](#demo) · [Testing](#testing) · [Deployment](#deployment) · [Project structure](#project-structure) · [Design decisions](#design-decisions) · [Limitations](#known-limitations) · [Future work](#future-work)

## The problem

Without a gateway, every service has to check logins, limit its callers and be open to the internet. AI models add new problems: each question costs money or computing time, a model can fail or be slow, and users paste private data into chats.

This project solves both in one place. It works like a hotel reception: you show your ID once at the desk, and the rooms stay locked to everyone else.

## Features

**Login and access**

| Feature | How it works |
|---|---|
| Login | JWT access token (15 minutes) and refresh token (7 days). Passwords are hashed with bcrypt. |
| Refresh token rotation | Each refresh token works once. One atomic Redis step makes sure that only one of several simultaneous requests succeeds. |
| Instant logout | The session is in Redis, so a token stops working right after the logout. |
| Roles | `USER` and `ADMIN`. The role comes from the signed token, never from a header that the client sends. |
| Rate limit | 100 requests per minute per IP address, counted in Redis. |

**Gateway**

| Feature | How it works |
|---|---|
| Reverse proxy | Forwards allowed requests to the private User Service, together with a shared secret. |
| Route config | [`routes.config.js`](Secure_Api_GateWays/src/proxy/routes.config.js) lists each protected endpoint with its roles, body size, timeout and cache time. Anything not listed gets a 404. |
| Cache | Each user's profile stays in Redis for 30 seconds and is cleared when it changes. |
| Clear failures | A slow or broken service gives a 504 or 502, not a request that hangs. |
| Logs | Every API answer has a request ID. The same ID is in the logs of the gateway and the User Service. |

**AI chat**

| Feature | How it works |
|---|---|
| Streaming | `POST /api/ai/chat` passes on each piece of the answer as it arrives. |
| Backup model | If the main model fails before its first word, a second model answers. |
| Daily token limit | 20,000 tokens per user per day by default. Many requests at once cannot get past it. |
| Private data | Emails and phone numbers become `[EMAIL]` and `[PHONE]` before the model sees them. See [how well this works](#private-data-in-chats). |

## Architecture

```mermaid
flowchart LR
    C["Client<br/>(browser, app, curl)"] --> G["GuardGate<br/>Secure LLM Gateway<br/>login, roles, limits,<br/>cache, masking"]
    G <--> R[("Redis<br/>sessions, limits,<br/>cache")]
    G -->|"shared secret"| U["User Service<br/>(private)"]
    U --> P[("PostgreSQL<br/>users")]
    G -->|"masked text only"| M["Main model<br/>(mock or Ollama)"]
    G -.->|"if the main model fails"| B["Backup model"]
```

| Part | Job | Public? |
|---|---|---|
| Gateway (Node.js, Express 5) | Login, roles, limits, cache, proxy, AI chat | Yes |
| User Service (Node.js, Express 5) | Owns the user accounts and password hashes | No |
| PostgreSQL 16 | Stores the users | No |
| Redis 7 | Sessions, refresh tokens, limits, cache | No |
| Mock model or Ollama | Answers the chats | No |

For local tests, Docker Compose also opens the User Service on `127.0.0.1:5001`, which only your own computer can reach. The production setup closes that port.

### What happens to a chat request

```mermaid
sequenceDiagram
    participant C as Client
    participant G as GuardGate
    participant R as Redis
    participant M as Main model
    participant B as Backup model
    C->>G: POST /api/ai/chat with access token
    G->>R: Count the request (429 if too many)
    G->>G: Check the token signature (401)
    G->>R: Is the session still active? (401)
    G->>G: Check role, size and input, then mask private data
    G->>R: Reserve tokens (429 if too few are left)
    G->>M: Send the masked chat
    alt The main model answers
        M-->>C: Streamed through the gateway
    else It fails before the first word
        G->>B: Send the same chat
        B-->>C: Streamed through the gateway
    end
    G->>R: Replace the reservation with the real cost
```

Requests to `/api/users` take the same first steps. Then the gateway answers from the cache or forwards them to the User Service.

## Quick start

You need [Git](https://git-scm.com) and [Docker](https://docs.docker.com/get-docker/) with Docker Compose. On Windows, use Git Bash for the commands below.

**1. Get the code**

```bash
git clone https://github.com/bosstechhack/secure-api-gateway.git
cd secure-api-gateway
cp .env.example .env
```

**2. Fill in three secrets.** Run this command three times:

```bash
openssl rand -hex 32
```

Open `.env` and paste one result after each of these names. Leave everything else as it is.

```
JWT_SECRET=
JWT_REFRESH_SECRET=
INTERNAL_SERVICE_TOKEN=
```

**3. Start everything.** The first start takes a few minutes.

```bash
docker compose up -d --build --wait
```

**4. Open it**

| Address | What you see |
|---|---|
| http://localhost:5000/demo | Demo page with buttons and a chat |
| http://localhost:5000/docs | Swagger API docs |
| http://localhost:5000/health/ready | `{"status":"ready"}` |

**5. Or use the terminal**

```bash
# create an account
curl -X POST localhost:5000/api/v1/auth/register -H 'Content-Type: application/json' \
  -d '{"name":"Asha","email":"asha@example.com","password":"password123"}'

# log in, then copy the accessToken from the answer
curl -X POST localhost:5000/api/v1/auth/login -H 'Content-Type: application/json' \
  -d '{"email":"asha@example.com","password":"password123"}'
TOKEN=<accessToken>

# read your profile
curl localhost:5000/api/users/me -H "Authorization: Bearer $TOKEN"

# chat (-N shows each word as it arrives)
curl -N localhost:5000/api/ai/chat -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"messages":[{"role":"user","content":"What is an API gateway?"}]}'
```

**Stop:** `docker compose down`. Add `-v` to delete the data too.

<details>
<summary><b>Create an admin</b></summary>

New accounts are always `USER`. This creates an `ADMIN`:

```bash
docker compose exec \
  -e ADMIN_NAME="Admin" -e ADMIN_EMAIL="admin@example.com" -e ADMIN_PASSWORD="a-password-of-12-or-more" \
  user-service npm run create-admin
```

</details>

<details>
<summary><b>Troubleshooting</b></summary>

| Problem | Fix |
|---|---|
| `Set JWT_SECRET in .env` (or another name) | That value is empty in `.env`. |
| `Cannot connect to the Docker daemon` | Start Docker Desktop and wait until it is running. |
| `port is already allocated` | Another program uses port 5000 or 5001. Stop it, or change the middle number in the `ports:` lines of `docker-compose.yml`. |
| `JWT secrets must each contain at least 32 bytes` | Use the full output of `openssl rand -hex 32`. |
| A change in `.env` has no effect | Run `docker compose up -d --wait` again. |

</details>

<details>
<summary><b>Run without Docker</b></summary>

You need Node.js 22, PostgreSQL and Redis on your computer.

```bash
createdb secure_api_gateway
psql -d secure_api_gateway -f User_Service/sql/schema.sql

# terminal 1: User Service
cd User_Service && npm ci
PORT=5001 DATABASE_URL=postgres://postgres:<password>@localhost:5432/secure_api_gateway npm start

# terminal 2: mock model
node Mock_LLM/server.js

# terminal 3: gateway
cd Secure_Api_GateWays && npm ci
PORT=5000 REDIS_URL=redis://localhost:6379 USER_SERVICE_URL=http://localhost:5001 \
AI_SERVICE_URL=http://localhost:8080/v1 \
JWT_SECRET=<32 or more characters> JWT_REFRESH_SECRET=<another 32 or more> npm start
```

Here the shared secret between the two services is off, so use this only on your own computer.

</details>

## AI chat

### Chat with a real model

[Ollama](https://ollama.com) runs a free model on your own computer. Add this to `.env`:

```
AI_SERVICE_URL=http://ollama:11434/v1
AI_MODEL=llama3.2:1b
```

```bash
docker compose --profile ollama up -d --build --wait
```

The first start downloads the model (about 1.3 GB). To go back to the mock model, remove the two lines and run `docker compose up -d --wait`.

The gateway uses the OpenAI chat format, so a hosted service with the same format should also work through `AI_SERVICE_URL`, `AI_MODEL` and `AI_API_KEY`. No hosted service has been tested yet.

### Backup model

The gateway switches to the backup when the main model cannot be reached, answers with an error, or sends nothing for 20 seconds. The `X-AI-Model` response header shows which model answered.

It switches only before the first word. After that, a second model would start a new answer in the middle of the first one, so the gateway cuts the connection to show that the answer is incomplete.

The default backup is the mock model. To use a second Ollama model, add this to `.env`:

```
AI_BACKUP_SERVICE_URL=http://ollama:11434/v1
AI_BACKUP_MODEL=qwen2.5:0.5b
```

```bash
docker compose exec ollama ollama pull qwen2.5:0.5b   # once, about 400 MB
docker compose up -d --wait gateway
```

This helps when one model fails, but not when Ollama itself is down.

### Daily token limit

The real cost of an answer is known only at the end. So the gateway first reserves the highest expected cost in Redis: an estimate for the question plus the longest allowed answer. Afterwards it replaces that with the number the model reports. If too few tokens are left, the user gets a 429 and the model is not called. The limit resets at 00:00 UTC.

### Private data in chats

`asha@example.com` becomes `[EMAIL]` and `98765 43210` becomes `[PHONE]` before the text reaches a model. The masker is a short list of patterns in [`maskPii.js`](Secure_Api_GateWays/src/utils/maskPii.js). The real value is not put back into the answer.

Measured on 100 labelled sentences with `npm run pii-report`:

| | Precision (how much of what was hidden was right) | Recall (how much of the private data was found) |
|---|---|---|
| Email | 93.5% (29 of 31) | 87.9% (29 of 33) |
| Phone | 85.0% (34 of 40) | 87.2% (34 of 39) |

I wrote the sentences before the patterns and did not tune the patterns to them afterwards. The set is small and made up, with many hard cases on purpose, so real chats will give other numbers.

**This lowers the risk, but it is not a guarantee.**

- **What the masker does not catch:** disguised values such as `asha at example dot com`, unusual formats such as `98765.43210`, and all other private data, such as names, addresses, and card or Aadhaar numbers.
- **What it hides by mistake:** 6 of 36 clean sentences were changed. For example, a 10-digit order number that starts with 6 to 9 looks like an Indian mobile number.

## Settings

All settings are in `.env`. [`.env.example`](.env.example) has the full list with comments.

**Required**

| Name | Meaning |
|---|---|
| `POSTGRES_PASSWORD` | Database password |
| `DATABASE_URL` | Database address. It must contain the same password. |
| `JWT_SECRET`, `JWT_REFRESH_SECRET` | Sign the two kinds of token. At least 32 characters each, and different from each other. |
| `INTERNAL_SERVICE_TOKEN` | Shared secret between the gateway and the User Service |
| `DOMAIN`, `CLIENT_ORIGIN` | Only for the server setup: your domain, and the websites that may call the API |

**Optional**

| Name | Default | Meaning |
|---|---|---|
| `JWT_EXPIRES_IN` | `15m` | Lifetime of the access token |
| `REFRESH_TOKEN_EXPIRES_IN` | `7d` | Lifetime of the refresh token and the session |
| `RATE_LIMIT_MAX` | `100` | Requests per IP address in one window |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Length of that window |
| `TRUST_PROXY_HOPS` | `0` | Number of proxies in front of the gateway. The server setup uses 1. |
| `AI_SERVICE_URL` | mock model | Address of the main model. An empty value switches the chat off. |
| `AI_MODEL` | `mock` | Name of the main model |
| `AI_API_KEY` | empty | Only for hosted models |
| `AI_BACKUP_SERVICE_URL` | mock model | Address of the backup model. An empty value means no backup. |
| `AI_BACKUP_MODEL` | `mock-backup` | Name of the backup model |
| `AI_BACKUP_API_KEY` | empty | Only for hosted models |
| `AI_FIRST_PIECE_TIMEOUT_MS` | `20000` | Longest wait for the start of an answer before the backup is tried |
| `AI_TIMEOUT_MS` | `60000` | Longest wait for each next piece |
| `AI_DAILY_TOKEN_LIMIT` | `20000` | AI tokens per user per day |
| `AI_MAX_ANSWER_TOKENS` | `1000` | Longest answer in tokens |

## API

| Method | Path | Who | What it does |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Everyone | Create an account (`name`, `email`, `password` with 8 to 72 characters) |
| POST | `/api/v1/auth/login` | Everyone | Get an `accessToken` and a `refreshToken` |
| POST | `/api/v1/auth/refresh` | Everyone with a refresh token | Exchange a `refreshToken` for a new pair |
| POST | `/api/v1/auth/logout` | Logged in | End the session |
| GET | `/api/v1/auth/me` | Logged in | Show what the token contains |
| GET | `/api/v1/auth/admin` | ADMIN | Test the admin role |
| GET | `/api/users/me` | Logged in | Read your profile (cached for 30 seconds) |
| PATCH | `/api/users/me` | Logged in | Change your `name` |
| GET | `/api/users` | ADMIN | List the newest 100 users |
| POST | `/api/ai/chat` | Logged in | Chat with the model. The answer is streamed. |
| GET | `/health/live`, `/health/ready` | Everyone | Is it running, and is it ready? |

Send the access token as `Authorization: Bearer <accessToken>`. A chat has 1 to 50 `messages`, each with a `role` (`user` or `assistant`) and `content`.

Errors have one shape: `{ "success": false, "message": "...", "requestId": "..." }`. Invalid input also gets a list of `errors`.

## Demo

The page at `/demo` shows a cache hit, a missing token (401), a fake admin header (403), a token used after logout (401), the rate limit (429) and a streamed chat. [docs/DEMO.md](docs/DEMO.md) has a 3-minute script for presenting it.

Two scripts show the AI features in the terminal. They need `curl` and [`jq`](https://jqlang.org), restart the gateway, and put it back to normal at the end.

| Command | What it shows |
|---|---|
| `bash scripts/demo-token-limit.sh` | With a tiny limit, the first question is answered and the next two get a 429. |
| `bash scripts/demo-fallback.sh` | The main model gets a wrong address, and the backup answers. |

## Testing

| Test | What it covers | Size |
|---|---|---|
| Gateway tests (Jest, Supertest) | Route rules, streaming, backup model, token limit, masking, and failures such as a stopped Redis or a frozen service | 101 tests |
| User Service tests (Node.js test runner) | Email format and the shared secret | 7 tests |
| Smoke test (`scripts/smoke-test.sh`) | The whole running system from outside, from registering to logout | 20 checks |

[GitHub Actions](.github/workflows/ci.yml) runs all three on every pull request and every push to `main`.

```bash
# gateway tests (they need a Redis on port 6379)
docker run --rm -d --name test-redis -p 6379:6379 redis:7-alpine
(cd Secure_Api_GateWays && npm ci && npm test)
docker stop test-redis

# User Service tests
(cd User_Service && npm ci && npm test)

# smoke test (needs the running stack, curl and jq)
bash scripts/smoke-test.sh http://localhost:5000 http://localhost:5001
```

### Load test

Measured with [autocannon](https://github.com/mcollina/autocannon) on one Windows laptop with Docker Desktop. The gateway, the User Service, the databases and the load tool all ran on it. 50 connections, 15 seconds:

| Endpoint | Requests per second | p50 | p99 | Errors |
|---|---|---|---|---|
| `GET /api/users/me` (token check, session check, cached profile) | about 2,000 | 22 ms | 55 ms | 0 |

This was measured before the AI features were added, and the chat itself was not load tested. To measure your own computer, raise the rate limit first, because otherwise you only count 429 answers:

```bash
RATE_LIMIT_MAX=1000000 docker compose up -d --build --wait
bash scripts/load-test.sh
docker compose up -d --wait   # back to the normal limit
```

## Deployment

[docs/DEPLOY.md](docs/DEPLOY.md) explains two ways, step by step:

| | Your own computer | A server |
|---|---|---|
| How | [Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel) gives it a public HTTPS link | Docker Compose on one VM, with Caddy for automatic HTTPS |
| Works | While the computer is on | All the time |
| Good for | A demo or an interview | A permanent link |

On a server, only Caddy is public (ports 80 and 443). With `DOMAIN` and `CLIENT_ORIGIN` in `.env`, this starts it:

```bash
docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build --wait
```

## Project structure

```text
secure-api-gateway/
├── Secure_Api_GateWays/          # the gateway
│   ├── src/
│   │   ├── config/               # settings, Redis, addresses of the services and models
│   │   ├── proxy/                # routes.config.js and the reverse proxy
│   │   ├── routes/               # login endpoints
│   │   ├── controllers/          # login and chat
│   │   ├── services/             # sessions, cache, token limit, User Service and model clients
│   │   ├── middlewares/          # login check, roles, rate limit, logs, errors
│   │   ├── validations/          # input rules
│   │   ├── utils/                # masking, token counting, JWT, logger
│   │   └── openapi.yaml          # API description for /docs
│   ├── public/                   # demo page
│   └── tests/                    # gateway tests and the 100 labelled sentences
├── User_Service/                 # private service with its SQL schema and tests
├── Mock_LLM/server.js            # pretend model for development and tests
├── scripts/                      # smoke test, load test, two demo scripts
├── deploy/Caddyfile              # HTTPS on a server
├── docs/                         # DEPLOY.md and DEMO.md
├── docker-compose.yml            # local setup
├── docker-compose.prod.yml       # extra settings for a server
└── .env.example                  # all settings
```

## Design decisions

| Decision | Why | Cost |
|---|---|---|
| Sessions in Redis next to the JWT | Logout works at once | Every request needs Redis. If Redis is down, requests fail instead of skipping the checks. |
| Reserve tokens before the call | Many requests at once cannot get past the limit | A user near the limit can be refused although the real answer would have been short |
| Switch models only before the first word | Two answers are never mixed | An answer that stops halfway has to be asked again |
| Shared secret between the services | Simple, and stops calls that go around the gateway | Weaker than mutual TLS |
| Patterns for masking, not a trained model | Fast, and easy to explain and measure | Finds only emails and phone numbers |
| Docker Compose on one machine | Cheap and easy to run | If that machine stops, everything stops |

## Known limitations

- **AI**
  - The default model is a mock, and the real one that I used is small. The project shows the gateway, not the quality of the answers.
  - Token limits are per account, so a person with several accounts gets several limits. The reservation is an estimate, so a user can end slightly above the limit.
  - The gateway does not check chats for harmful content.
- **Login**
  - One session per user: logging in on a second device ends the first session.
  - Many failed logins do not lock an account.
  - Using an old refresh token is refused, but it does not end the session.
  - The gateway keeps no list of disabled users, so a disabled user's access token works until it expires (up to 15 minutes).
- **Operation**
  - There are no metrics, alerts or database migrations.
  - The User Service has only 7 small tests. The smoke test covers its main routes and SQL.

## Future work

1. A trained classifier that also finds names and addresses, compared with the patterns on a new test set.
2. API keys, so that other programs can use the gateway without a user login, each with its own token limit.
3. A hosted model as the main model or the backup.
4. Metrics and alerts with Prometheus and Grafana.
5. Several gateways behind a load balancer. The shared state is already in Redis.

## Author

Ashish Ranjan, B.Tech CSE, IIIT Kottayam
[GitHub](https://github.com/bosstechhack) · [LinkedIn](https://www.linkedin.com/in/ashish-ranjan-5556922a1)
