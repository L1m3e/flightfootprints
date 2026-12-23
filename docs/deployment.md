# Deploying Flight Footprints

One small server runs the whole site with Docker Compose:

```
visitor ── HTTPS ──▶ Caddy ── HTTP ──▶ application ──▶ PostgreSQL
                     :80 :443          :8080            :5432
                     published         inside Docker only
```

- **Caddy** answers visitors, gets and renews the HTTPS certificate by itself, and passes
  requests on.
- **The application** is one Docker image: Spring Boot with the built frontend inside.
- **PostgreSQL** keeps the flights in a Docker volume. It is not reachable from outside.

Caddy can also serve [a second, static site](#a-second-site-next-to-it) from a folder on
the server. That one has nothing to do with the application or the database.

Everything is described by three files: [`Dockerfile`](../Dockerfile),
[`deploy/compose.yaml`](../deploy/compose.yaml) and [`deploy/Caddyfile`](../deploy/Caddyfile).

The steps below use Amazon Lightsail with Ubuntu as the example. Any Linux server with
Docker works the same way from step 3 on. Renting a server costs money; nothing in this
repository creates one for you.

## What you need

- A server with a public IP address. 1 GB of memory is enough to run the site. Building
  the image on the server needs about 2 GB; with less, add swap (step 3) or build the
  image elsewhere ([below](#building-the-image-somewhere-else)).
- A domain name, if you want HTTPS. Without one the site can run over plain HTTP on the
  IP address, which is fine for a first look but not for signing in.
- The repository in a place the server can clone it from, for example GitHub.

## 1. Create the server

In the Lightsail console:

1. Create an instance: platform **Linux/Unix**, blueprint **OS only → Ubuntu** (the latest
   LTS release), and a plan with at least 1 GB of memory.
2. Under **Networking**, create a **static IP** and attach it to the instance. Without it
   the address changes whenever the instance is stopped and started.
3. In the instance's **IPv4 firewall**, add a rule for **HTTPS (443)**. SSH (22) and
   HTTP (80) are open by default; both stay open: Caddy needs port 80 to obtain the
   certificate and to send visitors on to HTTPS.

## 2. Point the domain at the server

At your DNS provider, create an **A record** for the name you want
(`flights.example.com`) with the static IP as its value. Check from your own computer:

```bash
dig +short flights.example.com
```

It must print the static IP before you start the site. Caddy asks for the certificate on
the first start, and that fails while the name still points elsewhere.

## 3. Install Docker

Connect to the server with SSH, then:

```bash
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker "$USER"
```

Log out and in again, so that your user may run `docker`. Docker Compose is included.

On a server with less than 2 GB of memory, add swap space before building the image:

```bash
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

## 4. Get the code

```bash
git clone https://github.com/<your-account>/flightfootprints.git
cd flightfootprints/deploy
```

## 5. Configure

```bash
cp .env.example .env
nano .env
```

| Setting                 | What to put there                                                                |
| ----------------------- | -------------------------------------------------------------------------------- |
| `SITE_ADDRESS`          | Your domain name, e.g. `flights.example.com`. `:80` for plain HTTP without one.  |
| `TYPING_ADDRESS`        | Optional: the domain name of the static site, e.g. `typing.example.com`.         |
| `POSTGRES_PASSWORD`     | A long random password, e.g. the output of `openssl rand -hex 24`.               |
| `ADMIN_USERNAME`        | Name of the one account that may add, change and delete flights.                 |
| `ADMIN_PASSWORD`        | Its password, at least 12 characters.                                            |
| `ADDITIONAL_ADMINS`     | Optional: more administrators, as `name:password` pairs separated by commas.     |
| `REGISTRATION_ENABLED`  | `false` unless visitors should be able to create (read-only) accounts.           |
| `AERODATABOX_API_KEY`   | Optional: a key that also lets flight lookups report the aircraft type.          |
| `FLIGHT_LOOKUP_TIMEOUT` | Optional: how long a lookup may wait. Defaults to `8s`.                          |

`.env` holds every secret of the site. It is git-ignored and exists only on the server.

## 6. Start the site

```bash
docker compose up -d --build
```

The first build downloads the build tools and takes several minutes. Then check:

```bash
docker compose ps
```

All three services should be `running`, and `app` should turn `healthy` after about half
a minute. Open `https://flights.example.com`: the first request can take a few seconds
while Caddy obtains the certificate. Sign in with the administrator account and add a
flight.

The services restart by themselves after a crash or a reboot of the server.

## Updating the site

```bash
cd flightfootprints
git pull
cd deploy
docker compose up -d --build
```

The site is down for the few seconds it takes the new application to start. Changes to
the database are applied by the application itself when it starts (Flyway migrations);
there is nothing to run by hand. Old images pile up over time; `docker image prune`
removes them.

To change a setting, edit `.env` and run `docker compose up -d` again.

## A second site next to it

Caddy also serves a site that consists of files only, on a domain name of its own. The
files are in `/srv/sites/typing` on the server. Caddy sees that folder read-only and looks
the files up on every request.

### Setting it up

1. Create a DNS A record for the new name that points to the server, as in step 2.
2. Create the folder and put the files into it, with `index.html` at the top:

   ```bash
   sudo mkdir -p /srv/sites/typing
   sudo chown -R "$USER": /srv/sites
   ```

3. Add the name to `.env`:

   ```bash
   TYPING_ADDRESS=typing.example.com
   ```

4. Check the Caddyfile. A mistake in it would take both sites down. This runs in a
   throwaway container that touches nothing of the running site:

   ```bash
   docker run --rm -v "$PWD/Caddyfile:/etc/caddy/Caddyfile:ro" \
     -e SITE_ADDRESS=flights.example.com -e TYPING_ADDRESS=typing.example.com \
     caddy:2-alpine caddy validate --config /etc/caddy/Caddyfile
   ```

5. Replace the Caddy container, and only that one:

   ```bash
   docker compose up -d --no-deps caddy
   ```

   Both sites are away for a few seconds. The application and the database keep running.

After a later change to the Caddyfile alone, repeat step 4 and add `--force-recreate` to
the command in step 5: Compose does not notice that a mounted file has changed.

### Updating it

Replace the files; nothing has to be restarted. Upload `index.html` last, so that it never
refers to files that are not there yet:

```bash
rsync -av --exclude index.html --exclude .DS_Store dist/ <user>@<server>:/srv/sites/typing/
rsync -av dist/index.html <user>@<server>:/srv/sites/typing/
```

Files of earlier versions stay in the folder, which is on purpose: a page that is still
open somewhere can go on loading them.

### What browsers keep

| File                                                                     | `Cache-Control`                       |
| ------------------------------------------------------------------------ | ------------------------------------- |
| With a hash in its name, as Vite writes them: `assets/index-BxT3kP9a.js` | `public, max-age=31536000, immutable` |
| Everything else, `index.html` above all                                  | `no-cache`: ask every time            |

A new version is therefore visible on the next visit, and what did not change is not
downloaded again. A build tool that names its files differently needs another pattern in
the Caddyfile; until then its files are simply asked for every time.

## Backups

Every flight is in the Docker volume of the `postgres` service. Save a copy regularly
and keep it somewhere else than on the server:

```bash
docker compose exec -T postgres pg_dump -U flightfootprints flightfootprints | gzip > "flightfootprints-$(date +%F).sql.gz"
```

To restore a copy, replace the database with an empty one and load the copy into it.
This overwrites what is there:

```bash
docker compose stop app
docker compose exec -T postgres dropdb -U flightfootprints flightfootprints
docker compose exec -T postgres createdb -U flightfootprints flightfootprints
gunzip -c flightfootprints-2026-01-31.sql.gz | docker compose exec -T postgres psql -U flightfootprints flightfootprints
docker compose start app
```

## Looking at what happens

```bash
docker compose logs -f app
```

Replace `app` with `caddy` or `postgres` for the other services.

| Symptom                                           | Likely cause                                                                                         |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Browser warns about the certificate, or no answer | The domain does not point to the server yet, or port 80 or 443 is closed in the firewall.              |
| `app` restarts, log says the password is wrong    | `POSTGRES_PASSWORD` was changed after the database was created. See the next section.                  |
| `app` exits while starting on a small server      | Out of memory. Add swap (step 3) or lower `JAVA_TOOL_OPTIONS` in `.env`.                               |

## Changing the database password

`POSTGRES_PASSWORD` is only used when the database is created. To change it later, tell
the database first, then the application:

```bash
docker compose exec postgres psql -U flightfootprints -c "ALTER USER flightfootprints PASSWORD 'the-new-password'"
nano .env                 # set POSTGRES_PASSWORD to the same value
docker compose up -d
```

## Building the image somewhere else

If the server is too small to build the image, build it on your own computer for the
server's processor type and send it over:

```bash
docker build --platform linux/amd64 -t flightfootprints .
docker save flightfootprints | gzip | ssh <user>@<server> 'gunzip | docker load'
```

Then start the site on the server without `--build`:

```bash
docker compose up -d
```

## Trying it on your own computer

The same setup runs locally, on other ports so that it does not need ports 80 and 443:

```bash
cd deploy
cp .env.example .env      # fill in POSTGRES_PASSWORD, ADMIN_USERNAME and ADMIN_PASSWORD
HTTP_PORT=8088 HTTPS_PORT=8443 SITES_DIR=./sites docker compose up -d --build
```

Open <http://localhost:8088>. The static site is at <http://typing.localhost:8088>, once
there are files in `deploy/sites/typing`. Keep real domain names out of the `.env` of a
local try: Caddy would ask for certificates that it cannot get.

To stop it and delete its data:

```bash
docker compose down --volumes
```

## What keeps the site safe

- Only ports 80 and 443 are published. The database and the application are reachable
  from inside Docker's network only.
- The application runs as a user without privileges, in an image that contains a Java
  runtime and nothing to build with.
- Secrets are in `.env` on the server and nowhere else: not in the repository, not in
  the image.
- Behind HTTPS, the session and CSRF cookies carry the `Secure` flag, and browsers are
  told to use HTTPS only (HSTS).
- Only the administrator can change data; accounts that visitors create are read-only,
  and registration is off unless you turn it on.
