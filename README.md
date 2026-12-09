# Secure API Gateway

An API gateway I built with Node.js. It is the one door to my backend. It checks who you are, then passes your request to a private service.

![Node.js](https://img.shields.io/badge/Node.js-22-339933?logo=node.js&logoColor=white)
![Express](https://img.shields.io/badge/Express-5-000000?logo=express)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169E1?logo=postgresql&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-7-DC382D?logo=redis&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-Compose-2496ED?logo=docker&logoColor=white)
[![CI](https://github.com/bosstechhack/secure-api-gateway/actions/workflows/ci.yml/badge.svg)](https://github.com/bosstechhack/secure-api-gateway/actions/workflows/ci.yml)

**Jump to:** [Why a gateway](#what-is-an-api-gateway) · [What I built](#what-i-built) · [Try it](#try-it-in-your-browser) · [Architecture](#architecture) · [Features](#features) · [API](#api) · [Run it](#run-it-on-your-computer) · [Tests](#testing) · [Load test](#load-test) · [Deploy](#deploy) · [Folders](#project-structure) · [Trade-offs](#decisions-i-made-and-what-they-cost) · [What next](#what-i-would-do-next)

---

## What is an API gateway?

A backend often has many small services, like users, orders and payments. Without a gateway, each service must check logins and be open to the internet.

A gateway sits in front of them. Clients only talk to the gateway. It checks the login once, then sends the request to the right service. The services stay hidden.

Think of a hotel desk. You show your ID at the desk, then go to your room. The rooms never check ID.

## What I built

- **Gateway** (`Secure_Api_GateWays/`): the public part. Register, login, JWT tokens, roles, rate limit, cache, and forwarding.
- **User Service** (`User_Service/`): private. It stores users in PostgreSQL. It only accepts calls that have the gateway's secret token.
- **Redis**: stores sessions, rate-limit counters and cached replies.
- **PostgreSQL**: stores the users.

You can register, log in, log out, see and edit your profile. Admins can list all users. To add a new service, add one entry in `Secure_Api_GateWays/src/proxy/routes.config.js`.

## Try it in your browser

When it is running (see [Run it on your computer](#run-it-on-your-computer)):

- http://localhost:5000/docs : Swagger page. Log in, click Authorize, paste the token, try the endpoints.
- http://localhost:5000/demo : a simple demo page with buttons. It shows a cache hit, a missing token (401), a fake admin header (403), a used-after-logout token (401) and too many requests (429).

## Architecture

This is how a request travels:

```text
  Client (browser, app, curl)
          │  HTTPS
          ▼
  ┌───────────────┐
  │     Caddy     │  free HTTPS certificates (on a server)
  └───────┬───────┘
          ▼
┌──────────────────────────────────────────────────────────┐
│ API GATEWAY :5000  (the only public service)             │
│                                                          │
│ 1. Security headers, CORS, request id, logging           │
│ 2. Rate limit per IP (counter kept in Redis)             │
│ 3. Route the request:                                    │
│      /api/v1/auth/*  register, login, refresh, logout    │
│      /api/users/*    verify JWT, check role,             │
│                      Redis cache, then proxy             │
└───────┬───────────────────────────────────┬──────────────┘
        │ every call carries                │ sessions, refresh
        │ the secret token                  │ tokens, cache
        ▼                                   ▼
┌─────────────────────────┐        ┌──────────────────────┐
│ USER SERVICE :5001      │        │ REDIS                │
│ private, trusts gateway │        │ fast in-memory store │
└────────────┬────────────┘        └──────────────────────┘
             ▼
┌─────────────────────────┐
│ POSTGRESQL              │
│ the users table         │
└─────────────────────────┘
```

<details>
<summary>Show the same diagram as a rendered graphic (GitHub draws this one)</summary>

```mermaid
flowchart TD
    C["Client (browser, app, curl)"] -->|HTTPS| CD["Caddy: free HTTPS (on a server)"]
    CD --> M

    subgraph GW["API Gateway :5000 (the only public service)"]
        M["1. Security headers, CORS, request id, logging"] --> RL["2. Rate limit per IP"]
        RL --> A["3a. /api/v1/auth/*<br/>register, login, refresh, logout"]
        RL --> P["3b. /api/users/*<br/>verify JWT, check role, Redis cache, proxy"]
    end

    A -->|secret token| US["User Service :5001 (private)"]
    P -->|secret token + identity headers| US
    US --> PG[("PostgreSQL: users table")]
    GW <-->|sessions, refresh tokens,<br/>rate limits, cache| R[("Redis")]
```

</details>

| Part | Role | Public? |
|---|---|---|
| Gateway (Node, Express 5) | Auth, sessions, roles, rate limiting, caching, reverse proxy | Yes, through Caddy |
| User Service (Node, Express 5) | Owns the `users` table, bcrypt, profile data | No, private network only |
| PostgreSQL 16 | User data | No |
| Redis 7 | Sessions, refresh tokens, rate-limit counters, cache | No |

## Features

- **Reverse proxy:** the gateway is the only public door. It checks the token, then forwards `/api/users/*` to the private User Service and adds the secret token.
- **JWT tokens:** access token for 15 minutes, refresh token for 7 days.
- **Refresh rotation:** each refresh gives a new pair. The old one stops working.
- **Instant logout:** the session is deleted in Redis, so the token dies at once.
- **Roles:** `USER` and `ADMIN`. Others get 403 on admin routes.
- **Rate limit:** 100 requests per minute per IP. After that, 429.
- **Cache:** your profile is cached in Redis for 30 seconds.
- **Trust between services:** fake identity headers from clients are removed.
- **Safe input:** input validation, parameterised SQL, bcrypt.
- **Logs:** a request id on every response and log line, plus health checks.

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

## Run it on your computer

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

## Testing

`scripts/smoke-test.sh` runs 17 end-to-end checks (18 when you also pass the User Service address, as in the command below) against a running stack: register, duplicate email, wrong password, login, profile through the proxy, a Redis cache hit, cache clearing, a forged ADMIN header (blocked), a direct call to the User Service without the secret (blocked), refresh rotation, logout and token revocation. GitHub Actions runs it on every push and pull request.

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
- Gmail addresses are normalised (dots removed) before storage.
- No unit tests yet. The smoke test covers the main flows.

## What I would do next

The core works, but it is not finished. My top five:

1. Add automated tests and run them in CI.
2. Add metrics and alerts (Prometheus, Grafana).
3. Detect stolen refresh tokens and lock accounts after many failed logins.
4. Use database migrations instead of one `schema.sql`.
5. Run several gateway copies behind a load balancer.

**To scale**
- Run more gateway copies. They keep no state in memory, so this works. Set `TRUST_PROXY_HOPS` to the number of proxies in front.
- Use managed Redis and PostgreSQL, with backups and a connection pooler.
- Cache more endpoints.
- Use a better rate limit (sliding window, per user and per route).
- Make the rate-limit counter atomic with one Redis script.

**For security**
- If an old refresh token is used again, end the whole session.
- Lock accounts after many failed logins.
- Allow one session per device.
- Use short-lived signed tokens or mutual TLS between services, and rotate secrets.
- Keep secrets in a secrets manager, not a `.env` file.
- Add email verification, password reset and two-factor login.
- Scan dependencies and images in CI.

**For reliability**
- Add a circuit breaker and retries (a 5 second timeout exists already).
- Add idempotency keys for `POST`.
- Run on Cloud Run or Kubernetes with autoscaling.
- Deploy with no downtime.

**For monitoring**
- A `/metrics` endpoint and a Grafana dashboard.
- Central log search by `X-Request-ID`.
- Tracing with OpenTelemetry, and alerts.

**For code quality**
- Jest and Supertest tests, run in CI.
- Run the load test in CI.
- Deploy automatically from CI.
- Terraform for the server.
- ESLint and Prettier.
- Move the `/me` cache rule and admin check from the proxy code into `routes.config.js`.
- API keys for other programs, and API versions (`/api/v2/`).

## Author

Ashish Ranjan, B.Tech CSE, IIIT Kottayam
[GitHub](https://github.com/bosstechhack) · [LinkedIn](https://www.linkedin.com/in/ashish-ranjan-5556922a1)
