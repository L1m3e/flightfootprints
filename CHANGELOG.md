# Changelog

What changed in each version of Flight Footprints, newest first. The number of the
running version is shown in the bottom corner of every page and by `GET /api/health`.

Version numbers have three parts, `MAJOR.MINOR.PATCH`:

- **PATCH** (0.2.0 to 0.2.1): fixes only. Nothing looks or works differently on purpose.
- **MINOR** (0.2.1 to 0.3.0): something new, or a change to the database or the API.
- **MAJOR** (1.0.0): reserved for the day the site is considered complete.

## 0.5.0 (2026-12-03)

Two changes to the split-flap board, after the first days of using it.

### Changed

- **Destinations are written as city and airport code.** The board used to copy the
  district that the airport data puts in brackets: `SHANGHAI-PUDONG`, `DALIAN-GANJINGZI`.
  Now a city with one airport is the city alone (`DALIAN`, `HONG KONG`), and a city that
  several airports serve has the code of the airport after it (`SHANGHAI-PVG`,
  `NEW YORK-JFK`). That is shorter, and it fits the phone board, which could only show
  `SHANGHAI` before. The link preview image shows the new texts.
- **Dates flip through digits only.** The ten units of a date have a drum of their own
  with the digits and the hyphen, like the number modules of a real board. They used to
  share the full drum, on which every digit sits behind the whole alphabet: a date ran
  through 26 letters before its first digit showed.
- **The destination has twelve flaps on the wide board as well**, down from sixteen, now
  that no destination of the log needs more. The flaps saved make all the others a little
  larger. A city name longer than twelve characters is cut at the end of a word.
- **The board takes the time its flaps need.** A full board used to be forced to finish in
  three seconds; it now takes about three and a half, and a new flight about four. No unit
  is sped up any more: each one stops when its own flaps are through.

### Fixed

- **The dates jumping to their digits.** Scrolling the page while the board was flipping
  cut the flip off: every unit still moving, which mostly means the dates, jumped from a
  letter straight to its final digit. The board now flips to its end wherever it is on the
  page.
- Under the old limit of three seconds, most digits of the board landed in the same
  instant, which looked like a cut as well.
- On a device that cannot keep up, a unit that falls behind takes a little longer and
  still shows every flap, instead of leaving flaps out at once.

## 0.4.0 (2026-11-29)

### Added

- **A split-flap board on the home page.** Above the timeline there is a black board like
  the ones airports had in the last century, with the most recent flights: eight on a wide
  screen (flight, route, destination, date, aircraft type, seat, remark) and five on a
  phone (flight, destination, date). Every character is on a flap of its own. What the
  flaps say is always in English capitals, whatever language the site is in.
- **It flips like a real one.** A unit can only turn one way, so changing a character
  passes through every character in between. Units start one after the other from left to
  right, each at a slightly different speed, and the whole board is at rest within three
  seconds. The rows flip in once per browser session; a button flips them again.
- **A new flight is announced.** After adding a flight the rows above it stay, the rows
  below move down one by one, and the new row flips in last. Its lamp blinks green and its
  remark says NEW in amber, then turns to ARRIVED. After changing a flight its row flips in
  again, marked UPDATED. A flight dated in the future says PLANNED.
- **The clatter of the flaps**, if you turn it on with the switch on the board. It is off
  by default and made by the browser on the spot; the site contains no audio file.
- **A picture for links to the site.** Pasting the address into a chat or a post now shows
  the board spelling FLIGHT FOOTPRINTS. `node scripts/generate-og-image.mjs` draws it again.

### Changed

- After saving a flight the address is `/?new=<id>` or `/?updated=<id>` for a moment, and
  `/` again as soon as the board has shown the flight.
- With "reduce motion" switched on in the system, the board does not flip and makes no
  sound: its text is put up at once.
- The board is set in Barlow Condensed (SIL Open Font License), served from the site
  itself like the other typeface.

## 0.3.1 (2026-11-25)

### Fixed

- **Looking up older flights with an AeroDataBox key.** With a key set, every lookup went
  to AeroDataBox, which only knows dates within a year of today and not every flight, so
  a flight from two years ago could not be looked up at all, although the free ADSBDB
  knows its route. AeroDataBox is still asked first, because it also knows the aircraft;
  when it does not know the flight, cannot be asked about the date, or fails (an outage,
  a rejected key, a used-up quota), ADSBDB is asked instead. Only the aircraft is then
  left for you to fill in.

## 0.3.0 (2026-11-25)

### Added

- **Looking a flight number up.** The flight form has a button next to the flight number.
  It asks the backend which route the number flies and fills in the departure and arrival
  airports, the airline and, when the provider knows it, the aircraft type. Several routes
  for one number are offered as a choice. The airports are set to the route that was
  found; an airline or an aircraft that was typed by hand is never replaced.
  Without configuration the free ADSBDB answers with the route and the airline. Setting
  `AERODATABOX_API_KEY` switches to AeroDataBox, which also knows the aircraft and the
  date. The button is shown to administrators only, because a lookup spends the provider's
  quota.
- **`GET /api/flights/lookup`.** The endpoint behind the button: `flightNo` is required,
  `date`, `from` and `to` are optional.
- **A page of contributors**, reached from the foot of every page: the people who helped
  build the site, each with a name and, if wanted, a link and a line about what they did.
  An administrator adds, changes and removes entries on the page itself; everyone else
  reads. A link has to be a web address, and one typed without `https://` gets it added.
- API: `GET /api/contributors` for everyone; `POST /api/contributors` and `PUT` and
  `DELETE /api/contributors/{id}` for administrators.
- Database: migration V7 (`contributors`).

### Fixed

- A visitor who was not signed in could reach the flight lookup with a `HEAD` request and
  make the server call the lookup provider. Found and closed before the lookup was
  released: the rule now covers every method.
- The production Compose file passes the lookup settings on to the application.

## 0.2.0 (2026-11-23)

Fixes and improvements after a review of the live site by a visitor who was not signed in.

### Fixed

- **Routes across the 180° meridian.** A route over the Arctic, such as Hong Kong to New
  York, was drawn with a stroke across the whole flat map and with a loop around the pole
  on the globe. Every route is now one unbroken line.
- **Registration switch.** With registration closed, a request with an empty or invalid
  body was answered with `400` and the list of invalid fields. It is now refused with `403`
  before the request is looked at, whatever it contains.
- **Place names.** "Hong Kong, Hong Kong" and "Hong Kong, 香港" are now "Hong Kong" and
  "香港": a city and a country or region with the same name are shown once.

### Added

- **Airline names in both languages.** A flight stores its airline as an IATA code with
  the English and the Chinese name, and each page shows the one for its language. The
  flight form accepts a code or a name in either language and says which airline it
  understood.
- **Chinese city names** for 482 airports: all of mainland China, Hong Kong, Macau and
  Taiwan, and the large airports elsewhere. Airports can be searched by them.
- **A loading screen for the map**, until the map has drawn itself.
- **Flights per month.** The chart on the statistics page can switch between years and
  months, and starts by month while all flights are in one year.
- **Version number** in the corner of every page and in `GET /api/health`, and this file.

### Changed

- Changing anything under `/api` needs the administrator role unless a rule says
  otherwise. Until now that was only true for flights.
- API: `airline` in a flight and in the statistics is an object
  (`{"iata": "CX", "name": "Cathay Pacific", "nameZh": "国泰航空"}`) instead of text;
  airports have a `cityZh`; the statistics have `flightsPerMonth`.
- Database: migrations V5 (airline code and Chinese name on flights; the existing flights
  are converted, and one whose airline is not recognised is kept as typed and reported in
  the log) and V6 (`airports.city_zh`).

## 0.1.0 (2026-11-23)

The first version on the live site: the timeline of flights, the route map, the
statistics page, accounts with an administrator, Chinese and English, and deployment with
Docker Compose and Caddy.
