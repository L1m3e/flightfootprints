#!/usr/bin/env node
/**
 * Draws the picture that chat apps and social networks show next to a link to the site.
 *
 * Source:  scripts/og/og.html, a page of exactly 1200 by 630 pixels that uses the
 *          stylesheet of the split-flap board on the home page.
 * Output:  frontend/public/og.png, which the site serves as /og.png and which
 *          frontend/index.html names in its og:image tag.
 *
 * The script opens the page in a headless Chrome and saves a screenshot. It refuses to
 * write a picture that is not 1200 by 630 pixels or that is larger than 300 kB.
 *
 * Usage:   node scripts/generate-og-image.mjs
 *          node scripts/generate-og-image.mjs --output /tmp/preview.png
 *          node scripts/generate-og-image.mjs --chrome /path/to/chrome
 *
 * Needs Node 22 or newer, Chrome, Chromium or Edge, and the frontend's packages
 * (`npm ci` in frontend/), because the fonts are read from there. It has no
 * dependencies of its own.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PAGE = "scripts/og/og.html";
const DEFAULT_OUTPUT = resolve(REPO_ROOT, "frontend/public/og.png");

const WIDTH = 1200;
const HEIGHT = 630;
const MAX_BYTES = 300 * 1024;

/** What the page needs from the frontend's packages. Missing files mean `npm ci` was not run. */
const NEEDED_FILES = [
  "frontend/src/features/board/board.css",
  "frontend/node_modules/@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2",
  "frontend/node_modules/@fontsource-variable/geist/files/geist-latin-wght-normal.woff2",
];

const BROWSERS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
  "/snap/bin/chromium",
  "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
  "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
];

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
};

function findBrowser(fromOption) {
  const candidates = [fromOption, process.env.CHROME_PATH, ...BROWSERS].filter(Boolean);
  const found = candidates.find((path) => existsSync(path));
  if (!found) {
    throw new Error(
      "No Chrome, Chromium or Edge found. Say where it is with --chrome <path> or the CHROME_PATH variable.",
    );
  }
  return found;
}

/**
 * Serves the repository to the browser on this machine only. The page is opened over
 * HTTP instead of as a file because browsers do not let a page that was opened as a file
 * load fonts from other folders.
 */
async function serveRepository() {
  const server = createServer(async (request, response) => {
    try {
      const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
      const file = normalize(join(REPO_ROOT, path));
      const type = CONTENT_TYPES[extname(file)];
      // Only the kinds of file the page uses, and nothing outside the repository.
      if (request.method !== "GET" || !type || !file.startsWith(REPO_ROOT + sep)) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, { "Content-Type": type }).end(await readFile(file));
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((done) => server.listen(0, "127.0.0.1", done));
  return server;
}

/** Starts a headless browser with a profile of its own and returns the address of its DevTools socket. */
async function startBrowser(executable, profile) {
  const browser = spawn(
    executable,
    [
      "--headless=new",
      `--user-data-dir=${profile}`,
      "--remote-debugging-port=0",
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--hide-scrollbars",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );
  const socket = await new Promise((found, failed) => {
    let output = "";
    const timer = setTimeout(() => failed(new Error(`The browser did not start:\n${output}`)), 30_000);
    browser.stderr.on("data", (chunk) => {
      output += chunk;
      const match = /DevTools listening on (ws:\/\/\S+)/.exec(output);
      if (match) {
        clearTimeout(timer);
        found(match[1]);
      }
    });
    browser.on("exit", (code) => failed(new Error(`The browser stopped with code ${code}:\n${output}`)));
  });
  return { browser, socket };
}

/** A connection to the browser that sends one DevTools command and waits for its answer. */
async function connect(socketAddress) {
  const socket = new WebSocket(socketAddress);
  await new Promise((opened, failed) => {
    socket.onopen = opened;
    socket.onerror = () => failed(new Error("Could not connect to the browser."));
  });

  const waiting = new Map();
  let lastId = 0;
  socket.onmessage = (event) => {
    const message = JSON.parse(event.data);
    const answer = waiting.get(message.id);
    if (!answer) return;
    waiting.delete(message.id);
    if (message.error) answer.failed(new Error(message.error.message));
    else answer.done(message.result);
  };

  return {
    send(method, params = {}, sessionId) {
      const id = ++lastId;
      socket.send(JSON.stringify({ id, method, params, sessionId }));
      return new Promise((done, failed) => waiting.set(id, { done, failed }));
    },
    close: () => socket.close(),
  };
}

/** Opens the page at the size of the picture, waits until it says it is ready, and returns the PNG. */
async function capture(devtools, address) {
  const { targetInfos } = await devtools.send("Target.getTargets");
  const tab = targetInfos.find((target) => target.type === "page");
  const { sessionId } = await devtools.send("Target.attachToTarget", { targetId: tab.targetId, flatten: true });
  const send = (method, params) => devtools.send(method, params, sessionId);

  // One screen pixel per CSS pixel: the picture is as many pixels as the page says.
  await send("Emulation.setDeviceMetricsOverride", { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: address });

  const deadline = Date.now() + 20_000;
  for (;;) {
    const { result } = await send("Runtime.evaluate", { expression: "document.documentElement.dataset.ready ?? ''" });
    if (result.value === "true") break;
    if (result.value) throw new Error(`The page could not load its fonts or its logo (${result.value}).`);
    if (Date.now() > deadline) throw new Error("The page did not become ready within 20 seconds.");
    await new Promise((wait) => setTimeout(wait, 100));
  }

  const { data } = await send("Page.captureScreenshot", {
    format: "png",
    clip: { x: 0, y: 0, width: WIDTH, height: HEIGHT, scale: 1 },
  });
  return Buffer.from(data, "base64");
}

/** Width and height of a PNG, read from its header. */
function pngSize(png) {
  const signature = "89504e470d0a1a0a";
  if (png.subarray(0, 8).toString("hex") !== signature || png.subarray(12, 16).toString("latin1") !== "IHDR") {
    throw new Error("The browser did not return a PNG.");
  }
  return { width: png.readUInt32BE(16), height: png.readUInt32BE(20) };
}

async function main() {
  const { values } = parseArgs({ options: { output: { type: "string" }, chrome: { type: "string" } } });
  const output = values.output ? resolve(values.output) : DEFAULT_OUTPUT;

  const missing = NEEDED_FILES.filter((file) => !existsSync(resolve(REPO_ROOT, file)));
  if (missing.length > 0) {
    throw new Error(`Missing:\n  ${missing.join("\n  ")}\nRun "npm ci" in frontend/ first.`);
  }
  const executable = findBrowser(values.chrome);

  const server = await serveRepository();
  const profile = await mkdtemp(join(tmpdir(), "flightfootprints-og-"));
  let browser;
  let devtools;
  try {
    const started = await startBrowser(executable, profile);
    browser = started.browser;
    devtools = await connect(started.socket);

    const png = await capture(devtools, `http://127.0.0.1:${server.address().port}/${PAGE}`);
    const { width, height } = pngSize(png);
    if (width !== WIDTH || height !== HEIGHT) {
      throw new Error(`The picture is ${width}x${height} pixels instead of ${WIDTH}x${HEIGHT}.`);
    }
    if (png.length > MAX_BYTES) {
      throw new Error(`The picture is ${Math.ceil(png.length / 1024)} kB; the limit is ${MAX_BYTES / 1024} kB.`);
    }
    await writeFile(output, png);
    console.log(`Wrote ${output}`);
    console.log(`${width}x${height} pixels, ${(png.length / 1024).toFixed(1)} kB`);
  } finally {
    await devtools?.send("Browser.close").catch(() => {});
    devtools?.close();
    if (browser && browser.exitCode === null) {
      await new Promise((exited) => {
        browser.once("exit", exited);
        setTimeout(() => {
          browser.kill();
          exited();
        }, 5000);
      });
    }
    server.close();
    await rm(profile, { recursive: true, force: true, maxRetries: 3 });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
