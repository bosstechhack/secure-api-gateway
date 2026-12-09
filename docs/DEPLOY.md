# Deploying to one VM (Docker Compose + Caddy)

Works on any small Linux VM (GCP e2-small, Oracle free tier, a $5 VPS). Only ports 80 and 443 are public.

1. **Create the VM** (Ubuntu 22.04+) and point a DNS `A` record for your domain (e.g. `api.example.com`) at its IP.
2. **Firewall:** allow inbound 22, 80, 443 only. Never open 5000, 5001, 5432 or 6379.
3. **Install Docker:** `curl -fsSL https://get.docker.com | sh`
4. **Get the code:** `git clone https://github.com/bosstechhack/secure-api-gateway && cd secure-api-gateway`
5. **Configure:** `cp .env.example .env`, then fill every value. Generate secrets with `openssl rand -hex 32`. Set `DOMAIN` and `CLIENT_ORIGIN`. Keep the password in `DATABASE_URL` equal to `POSTGRES_PASSWORD`.
6. **Start:** `docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build`
7. **Verify:** `scripts/smoke-test.sh https://api.example.com` (the User Service check is skipped because that port is not public, which is the point).
8. **Create an admin:** `docker compose exec -e ADMIN_NAME=Admin -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='long-password' user-service npm run create-admin`
9. **Backups (cron, daily):** `docker compose exec -T postgres pg_dump -U postgres secure_api_gateway | gzip > ~/backup-$(date +%F).sql.gz`
10. **Monitoring:** add `https://api.example.com/health/ready` to UptimeRobot.

Update later with `git pull` then repeat step 6.
