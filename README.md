# Flight Footprints

A personal site that keeps a record of every flight I have taken: a timeline of flights,
the routes drawn on a world map, and statistics about distance, airports and airlines.

**Live site: <https://flightfootprints.duckdns.org>**

The project is being built in stages. See the [roadmap](#roadmap) for what exists today.

## Tech stack

| Part     | Tools                                                                                                              |
| -------- | ------------------------------------------------------------------------------------------------------------------ |
| Backend  | Java 25, Spring Boot 4 (Web MVC), Spring Security, Spring Data JDBC, Flyway, PostgreSQL 18                         |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui, React Router, TanStack Query, react-hook-form, zod, i18next |
| Map      | MapLibre GL JS through react-map-gl, OpenFreeMap vector tiles, Turf for great-circle arcs                          |
| Charts   | Recharts                                                                                                           |
| Tests    | JUnit and Testcontainers (backend), Vitest (frontend)                                                              |
| CI       | GitHub Actions                                                                                                     |
| Deploy   | Docker (one multi-stage image), Docker Compose, Caddy for HTTPS                                                    |

The interface is available in Chinese and English.

## Repository layout

```
backend/       Spring Boot API (Gradle)
frontend/      React single-page app (Vite)
deploy/        Docker Compose setup for the production server
docs/          Deployment guide
scripts/       Maintenance scripts
Dockerfile     Builds frontend and backend into one image
compose.yaml   PostgreSQL for local development
.env.example   Template for the settings described under "Configuration"
VERSION        The version number of the site, one line
CHANGELOG.md   What changed in each version
```

## Running locally

You need JDK 25, Node 22.22 or newer, and Docker.

Start the backend:

```bash
cd backend
./gradlew bootRun
```

Spring Boot starts the PostgreSQL container from `compose.yaml` by itself, applies the
Flyway migrations and, on the first start, imports the airport list. The API listens on
<http://localhost:8080>; try <http://localhost:8080/api/health>.

Start the frontend in a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. The Vite dev server forwards every request under `/api` to
the backend, so the browser only ever talks to one origin.

To add flights you need an administrator account: see [Configuration](#configuration).

The development database listens on `127.0.0.1:5433` (database, user and password are all
`flightfootprints`). Its data lives in a Docker volume and survives restarts. To start
over with an empty database, run `docker compose down -v` in the repository root; this
deletes all local development data.

## Running in production

In production the whole site is one Docker image: the frontend is built first and ends up
inside the Spring Boot jar, which serves it next to the API. Nothing is copied by hand.

```bash
docker build -t flightfootprints .
```

[`deploy/`](deploy/compose.yaml) runs that image on a single server with Docker Compose,
together with PostgreSQL and with Caddy, which provides HTTPS. Only Caddy is reachable
from outside. [docs/deployment.md](docs/deployment.md) walks through it: creating the
server, DNS, configuration, updates and backups.

## Configuration

Settings come from environment variables. For local development, copy `.env.example` to
`.env` in the repository root and fill it in; the backend reads that file by itself, and
git ignores it.

| Variable                | Meaning                                                                               |
| ----------------------- | ------------------------------------------------------------------------------------- |
| `ADMIN_USERNAME`        | Username of the site's administrator.                                                 |
| `ADMIN_PASSWORD`        | The administrator's password, at least 12 characters. Only a hash of it is stored.    |
| `ADDITIONAL_ADMINS`     | More administrators: `name:password` pairs separated by commas. Optional.             |
| `REGISTRATION_ENABLED`  | `false` stops visitors from creating accounts. Defaults to `true`.                    |
| `AERODATABOX_API_KEY`   | Optional key for AeroDataBox, asked before ADSBDB; it also knows aircraft types.      |
| `FLIGHT_LOOKUP_TIMEOUT` | How long a flight lookup may wait for its provider. Defaults to `8s`.                 |

The backend makes its accounts agree with these settings on every start. Changing a
password and restarting is how it is rotated, and an administrator who is removed from the
settings keeps the account but loses the right to change flights. Without any
administrator configured the site is read-only.

The flight form can look a flight number up and fill in the route and the aircraft. That
lookup is done by the backend, never by the browser. Without `AERODATABOX_API_KEY` it uses
[ADSBDB](https://adsbdb.com/), which is free and needs no account: it knows the route and
the airline, but not the aircraft type, and it ignores the date. With a key,
[AeroDataBox](https://aerodatabox.com/) is asked first. It also knows the aircraft and the
date, but only dates within a year of today, and its free plan has a small quota; whenever
it has no answer, ADSBDB is asked instead, so an old flight still gets its route. The key
of a RapidAPI subscription works as it is. A direct subscription needs
`AERODATABOX_BASE_URL=https://api.aerodatabox.com` and
`AERODATABOX_API_KEY_HEADER=X-Api-Key` as well. The lookup is available to administrators
only, so a public page cannot spend the quota.

The frontend has one optional build-time setting: `VITE_MAP_STYLE_URL`, the address of a
MapLibre style to use as the basemap instead of OpenFreeMap's. Put it in
`frontend/.env.local`.

## Accounts and permissions

| Who             | Can read | Can add, change and delete flights |
| --------------- | -------- | ---------------------------------- |
| Visitor         | yes      | no                                 |
| Registered user | yes      | no                                 |
| Administrator   | yes      | yes                                |

Signing in uses a session cookie. Every request that changes something must also carry
the CSRF token: the backend sets it in the `XSRF-TOKEN` cookie and expects the same value
in the `X-XSRF-TOKEN` header.

## The map

Every flight is drawn as its own great-circle arc, the shortest path over the Earth's
surface. Flights between the same two airports lie side by side. Clicking an arc, or its
row in the list next to the map, shows the details of that flight; the selection is part
of the address (`/map?flight=12`), so it can be linked to.

Routes across the 180° meridian, such as Tokyo to Los Angeles, need care: the arc is
split into two lines that meet exactly on the meridian, which the map then shows as one
unbroken route. The map can also be switched to a globe.

The basemap comes from [OpenFreeMap](https://openfreemap.org/), a free service without an
API key. If it cannot be reached, the routes and airports are still drawn, on a plain
background.

## The timeline

The home page lists every flight, newest first, under a heading for each year that also
gives the year's number of flights and distance. A card shows the route, the distance and
whatever else was recorded about the flight, and links to it on the map. A line above the
timeline sums up the whole log.

## The board

Above the timeline the home page has a split-flap board of the kind airports had in the
last century, with the most recent flights: eight on a wide screen, five on a phone. What
is on the flaps is always English capitals, as on the board of an international airport,
whatever language the site is in.

| Column             | Shows                                              | On a phone |
| ------------------ | -------------------------------------------------- | ---------- |
| 航班 FLIGHT        | Airline code and number, apart: `CX` `844`         | yes        |
| 航线 ROUTE         | The two airports: `HKG-JFK`                        |            |
| 目的地 DESTINATION | The city flown to: `HONG KONG`, `SHANGHAI-PVG`     | yes        |
| 日期 DATE          | `2026-09-19`                                       | yes        |
| 机型 TYPE          | ICAO type code: `A359`                             |            |
| 座位 SEAT          | `62A`                                              |            |
| 备注 REMARK        | `ARRIVED`, or `PLANNED` for a flight still to come |            |

A city that several airports serve is written with the code of the airport, as in
`SHANGHAI-PVG` and `NEW YORK-JFK`; which cities those are is worked out from the airport
list (see [Airport data](#airport-data)). The destination has twelve flaps on both
boards, which is room for exactly that; a longer name is cut at the end of a word.

Every character sits on its own unit, and a unit can only turn one way through its drum
(blank, A to Z, 0 to 9, `-` `.` `/` `:`), so changing a character flips through all the
ones in between. The units of the date have a drum of their own with the digits and the
hyphen only, like the number modules of a real board, so a date flips through digits to
its digits and not through the alphabet first.

Each unit runs at its own pace of about 70 ms a flap and stops when its own flaps are
through: the dates settle first, then the letters, and digits on a full drum (a flight
number, a seat) last, because there they sit behind the whole alphabet. A whole board
takes about three and a half seconds.

- The first time in a browser session the rows flip in from blank. After that the board is
  simply there; a button flips it again.
- After adding a flight, the rows above it stay, the rows below each turn into the one
  above, and the new row comes last. Its lamp blinks green and its remark says `NEW` in
  amber for a few seconds. After changing a flight, its row flips in again, marked
  `UPDATED`.
- A switch turns on the clatter of the flaps. It is off by default, and made on the spot
  with Web Audio; there is no audio file.
- With "reduce motion" set in the system, nothing flips and nothing sounds: the text is
  put up at once.

The pieces are in `frontend/src/features/board/`: the rules for the text and the order of
the flaps are plain functions with tests, and `FlapEngine` moves the flaps outside React.

## Statistics

The statistics page shows:

- the number of flights and the total distance, also in miles and as trips around the
  equator
- how many airports and how many countries and regions were visited
- the flights per year or per month, as a chart or as a table, including the years and
  months without a flight; with flights in a single year the chart starts by month
- the airlines, ranked by number of flights
- the ten most visited airports, where take-offs and landings both count
- the longest and the shortest flight, each with a link to the map

PostgreSQL does the counting, one query per figure, so the application never loads every
flight just to add them up. Flights are counted per airline code; an airline that is not
in the list of known ones is counted by its name, without regard to upper and lower case.

## API

Every error is returned as an RFC 9457 problem document (`application/problem+json`).

| Method          | Path                     | Who             | Purpose                                      |
| --------------- | ------------------------ | --------------- | -------------------------------------------- |
| `GET`           | `/api/health`            | everyone        | Status, version and number of airports       |
| `GET`           | `/api/flights`           | everyone        | All flights, newest first                    |
| `GET`           | `/api/flights/{id}`      | everyone        | One flight                                   |
| `GET`           | `/api/flights/lookup`    | administrator   | Find a flight by number and date             |
| `POST`          | `/api/flights`           | administrator   | Add a flight                                 |
| `PUT`, `DELETE` | `/api/flights/{id}`      | administrator   | Change or delete a flight                    |
| `GET`           | `/api/stats`             | everyone        | Totals, rankings and flights per year        |
| `GET`           | `/api/airports?q=`       | everyone        | Search airports by code, city or name        |
| `GET`           | `/api/airlines`          | everyone        | The airlines the site knows, with both names |
| `GET`           | `/api/contributors`      | everyone        | The people who helped build the site         |
| `POST`          | `/api/contributors`      | administrator   | Add a contributor                            |
| `PUT`, `DELETE` | `/api/contributors/{id}` | administrator   | Change or remove a contributor               |
| `GET`           | `/api/auth/me`           | everyone        | Who is signed in                             |
| `POST`          | `/api/auth/register`     | visitors        | Create a regular account                     |
| `POST`          | `/api/auth/login`        | visitors        | Sign in (form fields `username`, `password`) |
| `POST`          | `/api/auth/logout`       | signed-in users | Sign out                                     |

A flight stores its airline as an IATA code together with the airline's name in English
and in Chinese, and the page shows the name in the language it is set to. When a flight is
saved, `airline` may be a code (`CX`) or a name in either language (`Cathay Pacific`,
`国泰航空`); the backend finds the airline it means among the 110 that a Flyway migration
creates. A name it does not know is stored as typed, so any other airline can still be
entered. The start of a flight number names the airline (`CA` in `CA818`), so the flight
form fills in the airline from it.

The distance of a flight is never sent by the client: the backend computes the
great-circle distance between the two airports with the haversine formula.

`GET /api/flights/lookup?flightNo=MU587&date=2026-11-20` asks the configured provider for
the route. `date`, `from` and `to` are optional; `from` and `to` only choose between
several routes for the same number. The answer is a list, because a number can stand for
more than one route, and each entry contains the airports and the airline as the other
endpoints return them. A number that no provider knows is `404`, a failure of the
providers is `502`, and a malformed number is `400`.

The contributors page lists the people who helped build the site. A contributor has a
name and, optionally, a link and a line about what they did. The link is shown as a link,
so the backend and the database only accept web addresses (`http://` or `https://`).

## Checks

```bash
# Backend: integration tests against a real PostgreSQL (needs Docker)
cd backend && ./gradlew test

# Frontend
cd frontend && npm run typecheck && npm run lint && npm test && npm run build
```

The same checks run in GitHub Actions on every push to `main` and on every pull request,
along with a build of the Docker image.

## Airport data

Airports come from [OurAirports](https://ourairports.com/data/), which releases its data
into the public domain. The repository contains a filtered copy,
`backend/src/main/resources/data/airports.csv`, with the large and medium airports that
have an IATA code.

To refresh that file from the latest OurAirports data:

```bash
node scripts/update-airports.mjs
```

The backend reads the CSV only while its `airports` table is empty, so an existing
database keeps the airports it already has.

The same script writes `frontend/src/features/board/citiesWithSeveralAirports.ts`, the
list of cities that more than one airport of the file serves; the board on the home page
needs it to decide where a city's name is not enough. To write only that list again,
without downloading anything: `node scripts/update-airports.mjs --cities-only`.

OurAirports has no Chinese names. The city names that the Chinese pages show come from a
second file, `backend/src/main/resources/data/airport-cities-zh.csv`, with one line per
airport: every airport in mainland China, Hong Kong, Macau and Taiwan, and the large
airports elsewhere. Unlike the airports themselves, these names are written to the
database on every start, so a line added to the file shows up after the next deployment.
An airport that is not in the file is shown with its English city name. Where city and
country or region are the same name, as with Hong Kong and Singapore, it is shown once.

## Link preview image

`frontend/public/og.png` is the picture that chat apps and social networks show next to a
link to the site; `frontend/index.html` points to it in its `og:image` tag. It is a
screenshot of `scripts/og/og.html`, a page of 1200 by 630 pixels that uses the stylesheet
of the board on the home page. To draw it again after changing the board or that page:

```bash
node scripts/generate-og-image.mjs
```

The script needs Chrome, Chromium or Edge and the frontend's packages (`npm ci` in
`frontend/`), and has no dependencies of its own. The address of the live site is written
out in the `og:` tags of `frontend/index.html` and on the picture; both change if the site
moves.

## Versions

The site has one version number, kept in the [`VERSION`](VERSION) file. Both builds read
it from there: the frontend shows it in the bottom corner of every page, and the backend
reports it in `GET /api/health`, which is the quickest way to see whether a deployment has
arrived. [CHANGELOG.md](CHANGELOG.md) lists what each version changed and explains when
which part of the number goes up.

To release a version: change the number in `VERSION`, describe the changes at the top of
`CHANGELOG.md`, commit both, and tag the commit (`git tag v0.5.0`).

## Roadmap

- [x] Project skeleton: monorepo, Flyway migrations, airport import, health check
- [x] Accounts, admin login, and creating, editing and deleting flights
- [x] Flight number lookup that fills in the route, the airline and the aircraft
- [x] Contributors page that an administrator edits on the site
- [x] World map with great-circle routes
- [x] Statistics page and timeline
- [x] Split-flap board of the latest flights on the home page, and a link preview image
- [ ] Aircraft side views with airline liveries (postponed; a first attempt is on the `aircraft-drawings` branch)
- [x] Dockerfile, production Compose file and deployment guide

## Credits

- Airport data: [OurAirports](https://ourairports.com/data/), public domain
- Basemap: [OpenFreeMap](https://openfreemap.org/), © [OpenMapTiles](https://www.openmaptiles.org/),
  data from [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors
- Map rendering: [MapLibre GL JS](https://maplibre.org/), BSD 3-Clause License
- Charts: [Recharts](https://recharts.org/), MIT License
- UI components: [shadcn/ui](https://ui.shadcn.com/) and [Base UI](https://base-ui.com/), MIT License
- Typefaces: [Geist](https://vercel.com/font) for the site and
  [Barlow Condensed](https://github.com/jpt/barlow) for the board, both under the SIL Open
  Font License 1.1 and served from the site itself
- Icons: [Lucide](https://lucide.dev/), ISC License
