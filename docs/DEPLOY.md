# Put the gateway online

| | A. Your own computer | B. A server (one VM) |
|---|---|---|
| Cost | Free, no server needed | Free on Oracle's Always Free tier, or a few dollars a month elsewhere |
| The link works | Only while your computer and Docker are on | All the time |
| Good for | A demo or an interview | A link on your CV |

## A. Public link to your own computer (Tailscale Funnel)

[Tailscale Funnel](https://tailscale.com/docs/features/tailscale-funnel) gives your computer a public `https://<computer>.<name>.ts.net` address and sends visitors to the gateway on port 5000. The database, Redis and the User Service stay private.

Your computer's name becomes part of a public address. You can change it first in the Tailscale admin page.

1. **Install Tailscale** from https://tailscale.com/download, sign in, and open a new terminal.
2. **Tell the gateway that one proxy is in front of it**, so that the rate limit sees each visitor's own IP. Run this once, in the project folder:
   ```bash
   printf '\nTRUST_PROXY_HOPS=1\n' >> .env
   ```
3. **Start the project:**
   ```bash
   docker compose up -d --build --wait                     # with the mock model
   docker compose --profile ollama up -d --build --wait    # or with Ollama (see the README)
   ```
4. **Open the link:**
   ```bash
   tailscale funnel --bg 5000
   ```
   The first time, it shows a web page where you allow Funnel. Then it prints your address. A new address can take up to 10 minutes to work everywhere.
5. **Check it** (use your own address): `bash scripts/smoke-test.sh https://<computer>.<name>.ts.net`, then open `/demo` in a browser.
6. **After the demo, close the link:** `tailscale funnel reset`

Do not use a Cloudflare quick tunnel here: it does not support the streaming that the chat uses.

## B. One server (Docker Compose + Caddy)

Works on any small Ubuntu server. With Ollama it needs about 4 GB of memory; with the mock model 1 to 2 GB is enough. Only ports 80 and 443 are public.

**About Oracle Always Free:** choose the shape `VM.Standard.A1.Flex` with 2 OCPUs and 12 GB. Sign-up needs a real credit or debit card, not a prepaid or virtual one. If it says "out of capacity", try again later. Oracle may take back a free server that is idle for 7 days.

1. **Create the server** with Ubuntu 22.04 or newer, and note its public IP address.
2. **Open the firewall** of the cloud provider for ports 22, 80 and 443 only. On Oracle this is the "Security List" of the subnet. Never open 5000, 5001, 5432 or 6379.
3. **Get a free name:** sign in at https://www.duckdns.org, add a name, and enter the server's IP address. Your domain is then `<name>.duckdns.org`.
4. **Log in** with `ssh ubuntu@<server IP>`. Run the next steps there.
5. **Install Docker, jq and Git:**
   ```bash
   curl -fsSL https://get.docker.com | sh
   sudo usermod -aG docker $USER
   sudo apt-get install -y jq git
   exit
   ```
   Log in again, so that you may use Docker without `sudo`.
6. **Get the code:**
   ```bash
   git clone https://github.com/bosstechhack/secure-api-gateway.git
   cd secure-api-gateway
   ```
7. **Create the settings.** Change the first line, then run everything once. The secrets are made on the server and never leave it. Do not run this again later: the database keeps its first password.
   ```bash
   MY_DOMAIN=<name>.duckdns.org
   DB_PASSWORD=$(openssl rand -hex 16)
   cat > .env <<END
   COMPOSE_FILE=docker-compose.yml:docker-compose.prod.yml
   COMPOSE_PROFILES=ollama
   DOMAIN=$MY_DOMAIN
   CLIENT_ORIGIN=https://$MY_DOMAIN
   POSTGRES_PASSWORD=$DB_PASSWORD
   DATABASE_URL=postgres://postgres:$DB_PASSWORD@postgres:5432/secure_api_gateway
   JWT_SECRET=$(openssl rand -hex 32)
   JWT_REFRESH_SECRET=$(openssl rand -hex 32)
   INTERNAL_SERVICE_TOKEN=$(openssl rand -hex 32)
   AI_SERVICE_URL=http://ollama:11434/v1
   AI_MODEL=llama3.2:1b
   END
   chmod 600 .env
   ```
   For a small server without Ollama, delete the lines `COMPOSE_PROFILES`, `AI_SERVICE_URL` and `AI_MODEL`. The mock model answers then.

   `COMPOSE_FILE` makes every `docker compose` command use the production settings too.
8. **Start:** `docker compose up -d --build --wait`. The first start downloads the model, so it can take some minutes.
9. **Check:** `bash scripts/smoke-test.sh https://<name>.duckdns.org`, then open `https://<name>.duckdns.org/demo`.

**Later**

- **Update:** `git pull && docker compose up -d --build --wait && docker compose restart mock-llm`
- **Logs:** `docker compose logs --tail=50 gateway caddy`
- **Create an admin:** `docker compose exec -e ADMIN_NAME=Admin -e ADMIN_EMAIL=you@example.com -e ADMIN_PASSWORD='long-password' user-service npm run create-admin`
- **Backup (cron, daily):** `docker compose exec -T postgres pg_dump -U postgres secure_api_gateway | gzip > ~/backup-$(date +%F).sql.gz`
- **Monitoring:** add `https://<name>.duckdns.org/health/ready` to UptimeRobot.

**If the page does not open**

| Problem | Check |
|---|---|
| The browser waits and gives up | Ports 80 and 443 in the cloud firewall |
| Certificate error | `docker compose logs caddy`. The name must point at this server: `getent hosts <name>.duckdns.org` |
| The chat answers with "This is the mock model" | Ollama is not ready: `docker compose ps ollama` must say `healthy` |

## Before you share the link

Anyone with the link can register and chat. The rate limit (100 requests a minute per IP) and the token limit (20,000 a day per account) keep that small, but do not put real personal data into a demo.
