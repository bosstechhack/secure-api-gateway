# Secure API Gateway

**A single, secure entry point for backend services.** It handles login, JWT sessions, role checks, rate limiting and caching, then forwards requests to a private service that trusts it through a shared secret.

![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
[![CI](https://github.com/bosstechhack/secure-api-gateway/actions/workflows/ci.yml/badge.svg)](https://github.com/bosstechhack/secure-api-gateway/actions/workflows/ci.yml)

---

## What it does

- Users **register, log in, refresh tokens and log out**.
- Logged-in users **read and edit their profile**. Admins can **list all users**.
- Every request goes through the gateway first. It decides **who you are** (JWT), **what you may do** (roles), **how often you may call** (rate limit) and **whether it already has the answer** (Redis cache). Only then does it call the User Service.

## Try it in your browser

Once the gateway is running (see [Quick start](#quick-start-run-it-on-your-computer)):

- **http://localhost:5000/docs**: interactive API docs (Swagger UI). Log in, click **Authorize**, paste the token, and call any endpoint.
- **http://localhost:5000/demo**: a one-page demo. Register, log in, read your profile (the second click shows `X-Cache: HIT`), and run the security checks: no token (401), a forged ADMIN header (403), a token reused after logout (401), and a burst of 120 requests (429).

## Architecture

```mermaid
flowchart LR
    C[Client] -->|HTTPS| CD[Caddy]
    CD --> GW

    subgraph GW[API Gateway]
        direction TB
        M[helmet, CORS, request id, logging] --> RL[Rate limit per IP]
        RL --> A["/api/v1/auth: register, login, refresh, logout"]
        RL --> P["/api/users/*: verify JWT, check role, cache, proxy"]
    end

    A -->|internal call + secret token| US[User Service]
    P -->|identity headers + secret token| US
    GW <--> R[("Redis: sessions, rate limits, cache")]
    US --> PG[("PostgreSQL")]
```

| Part | Role | Public? |
|---|---|---|
| **Gateway** (Node, Express 5) | Auth, sessions, RBAC, rate limiting, caching, reverse proxy | Yes, through Caddy |
| **User Service** (Node, Express 5) | Owns the `users` table, bcrypt hashing, profile data | No, private network only |
| **PostgreSQL 16** | Persistent user data | No |
| **Redis 7** | Sessions, refresh tokens, rate-limit counters, response cache | No |

## Key features

| Feature | How it works |
|---|---|
| **JWT access + refresh tokens** | Access token lasts 15 min, refresh token 7 days, each signed with its own secret. |
| **Refresh-token rotation** | Every refresh issues a new pair. The old refresh token stops working. |
| **Instant logout** | Each token carries a session id (`sid`). Logout deletes it in Redis, so the token dies immediately. |
| **Role-based access control** | `USER` and `ADMIN` roles. Admin routes return 403 for everyone else. |
| **Rate limiting** | Redis counter per IP (100 requests per 60 seconds by default). Returns 429 when exceeded. It runs before login, so it also slows password guessing. |
| **Response caching** | `GET /api/users/me` is cached in Redis for 30 seconds and cleared when the profile changes. |
| **Service-to-service trust** | The User Service only accepts calls that carry the gateway's secret token. Identity headers sent by clients are stripped, so they can't be forged. |
| **Safe input handling** | express-validator on login and register, 32 KB body limit, parameterised SQL, bcrypt (cost 12). |
| **Observability** | Request id on every response (`X-Request-ID`) and in every log line, plus `/health/live` and `/health/ready`. |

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
| GET | `/health/live` · `/health/ready` | none | Liveness and readiness |

Errors always look like `{ "success": false, "message": "...", "requestId": "..." }`.

## Quick start (run it on your computer)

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

### Stop and reset
```bash
docker compose down        # stop
docker compose down -v     # stop and delete the database and Redis data
```

### Troubleshooting
| Problem | Fix |
|---|---|
| `Set JWT_SECRET in .env` (or another name) | That value is missing or empty in `.env`. Fill it in and run again. |
| `Cannot connect to the Docker daemon` | Start Docker Desktop and wait until it says it is running. |
| `port is already allocated` (5000 or 5001) | Another program uses that port. Stop it, or change the left-hand number in the `ports:` lines of `docker-compose.yml`. |
| Changed `.env` but nothing changed | Run `docker compose up --build --force-recreate`. |
| Secrets rejected | `JWT_SECRET` and `JWT_REFRESH_SECRET` must each be at least 32 characters. |

### Run without Docker (optional)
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

## Test it

`scripts/smoke-test.sh` runs **18 end-to-end checks** against a running stack: register, duplicate email, wrong password, login, profile through the proxy, a Redis cache hit, cache clearing, a forged ADMIN header (blocked), a direct call to the User Service without the secret (blocked), refresh rotation, logout and token revocation. GitHub Actions runs it on every push and pull request.

```bash
bash scripts/smoke-test.sh http://localhost:5000 http://localhost:5001
```
(Needs `bash`, `curl` and `jq`. On Windows use Git Bash. If you see `$'\r': command not found`, run `sed -i 's/\r$//' scripts/smoke-test.sh` once.)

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

Step-by-step guide: [docs/DEPLOY.md](docs/DEPLOY.md).

## Project structure

```text
secure-api-gateway/
├── Secure_Api_GateWays/        # API Gateway
│   ├── src/
│   │   ├── config/             # environment and Redis setup
│   │   ├── routes/             # URL → handler mapping
│   │   ├── controllers/        # request in, response out
│   │   ├── services/           # auth logic, Redis sessions, cache, User Service client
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
├── deploy/Caddyfile            # HTTPS reverse proxy
├── scripts/smoke-test.sh       # end-to-end checks
├── scripts/load-test.sh        # throughput and latency test
├── docs/DEPLOY.md              # server deployment guide
└── docker-compose.yml, docker-compose.prod.yml, .env.example
```

## Design decisions and trade-offs

| Decision | Why | Trade-off |
|---|---|---|
| Gateway pattern | Auth, limits and logging live in one place, not in every service | One more hop on each request |
| Sessions in Redis alongside JWTs | Logout and token revocation take effect immediately | Redis must be available |
| Shared secret between gateway and User Service | Simple, and blocks forged identity headers | Not mTLS. Fine on a private network |
| Fixed-window rate limit per IP | Simple and cheap | Allows short bursts at window edges |
| Single VM with Docker Compose | Cheap and easy to run | Not highly available |

## Known limitations

- One active session per user: logging in on a second device logs out the first.
- Gmail addresses are normalised (dots removed) before storage.
- No automated unit tests yet. The smoke test covers the main flows.

## Roadmap

- New services behind the gateway, such as an AI company-filing Q&A service: add one entry in `src/proxy/routes.config.js` and it is automatically protected

## Author

**Ashish Ranjan**, B.Tech CSE, IIIT Kottayam
[GitHub](https://github.com/bosstechhack) · [LinkedIn](https://www.linkedin.com/in/ashish-ranjan-5556922a1)
