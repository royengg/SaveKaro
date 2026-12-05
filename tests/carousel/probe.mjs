import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { extname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const browser = process.env.SAVEKARO_CHROME_BIN || "chromium";
const [dist, output] = process.argv.slice(2).map(path => resolve(path));
assert(dist && output);
await mkdir(output, { recursive: true });
const profile = await mkdtemp(join(output, "browser-"));
const mime = { ".js": "text/javascript", ".css": "text/css", ".webp": "image/webp", ".html": "text/html" };
const server = createServer(async (req, res) => {
  const file = resolve(dist, "." + new URL(req.url, "http://127.0.0.1").pathname);
  if (!file.startsWith(dist + "/")) return res.writeHead(404).end();
  try {
    const body = await readFile(file);
    res.writeHead(200, { "Content-Type": mime[extname(file)] || "application/octet-stream" }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise(done => server.listen(0, "127.0.0.1", done));
const origin = `http://127.0.0.1:${server.address().port}`;
const chrome = spawn(browser, [
  "--headless", "--remote-debugging-port=0", "--disable-gpu", "--no-sandbox",
  "--disable-dev-shm-usage", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1",
  "--no-first-run", "--disable-background-networking", "--user-data-dir=" + profile, "about:blank",
], { stdio: ["ignore", "ignore", "pipe"] });
let launchError;
let browserLog = "";
chrome.once("error", error => { launchError = error; });
chrome.stderr.setEncoding("utf8").on("data", chunk => {
  browserLog = (browserLog + chunk).slice(-4_000);
});
let socket;
const scores = {};
try {
  let endpoint = null;
  const launchDeadline = Date.now() + 45_000;
  while (!endpoint && Date.now() < launchDeadline) {
    if (launchError) throw launchError;
    if (chrome.exitCode !== null || chrome.signalCode) break;
    endpoint = await readFile(join(profile, "DevToolsActivePort"), "utf8").catch(() => null);
    if (!endpoint) await delay(100);
  }
  assert(endpoint, `Chromium did not start\n${browserLog.trim()}`);
  const tabs = await fetch("http://127.0.0.1:" + endpoint.split("\n")[0] + "/json/list").then(r => r.json());
  socket = new WebSocket(tabs.find(tab => tab.type === "page").webSocketDebuggerUrl);
  await new Promise((done, reject) => {
    socket.addEventListener("open", done, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });
  let next = 0;
  const pending = new Map();
  socket.addEventListener("message", ({ data }) => {
    const message = JSON.parse(data);
    const callback = pending.get(message.id);
    if (callback) {
      pending.delete(message.id);
      callback(message);
    }
  });
  const cdp = async (method, params = {}) => {
    const id = ++next;
    return new Promise((done, reject) => {
      pending.set(id, message => {
        if (message.error) reject(new Error(message.error.message));
        else done(message.result);
      });
      socket.send(JSON.stringify({ id, method, params }));
    });
  };
  const js = async expression => {
    const value = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (value.exceptionDetails) throw new Error(value.result.description);
    return value.result.value;
  };
  const script = `
    const setInterval = window.setInterval.bind(window), clearInterval = window.clearInterval.bind(window);
    const setTimeout = window.setTimeout.bind(window), clearTimeout = window.clearTimeout.bind(window);
    const timers = new Map();
    window.setInterval = (callback, ms, ...args) => {
      if (ms !== 4500) return setInterval(callback, ms, ...args);
      const id = setInterval(() => {}, ms);
      timers.set(id, () => callback(...args));
      return id;
    };
    window.setTimeout = (callback, ms, ...args) => {
      if (ms !== 4500) return setTimeout(callback, ms, ...args);
      const id = setTimeout(() => {}, ms);
      timers.set(id, () => { window.clearTimeout(id); callback(...args); });
      return id;
    };
    window.clearInterval = id => { timers.delete(id); clearInterval(id); };
    window.clearTimeout = id => { timers.delete(id); clearTimeout(id); };
    window.fireRotation = () => { const fn = [...timers.values()][0]; if (fn) fn(); return Boolean(fn); };
    let visible = true;
    Object.defineProperty(document, "visibilityState", { get: () => visible ? "visible" : "hidden" });
    window.setVisible = value => { visible = value; document.dispatchEvent(new Event("visibilitychange")); };
    window.slide = () => Number(document.querySelector('#populated button[aria-current]').getAttribute('aria-label').split(' ').at(-1));
    window.carousel = () => document.querySelector('#populated .deal-carousel');
    window.touch = (name, x) => {
      const event = new Event(name, { bubbles: true });
      const point = [{ identifier: 0, clientX: x, clientY: 100 }];
      Object.defineProperties(event, { touches: { value: point }, changedTouches: { value: point } });
      document.querySelector('#populated .deal-carousel-window').dispatchEvent(event);
    };
    window.swipe = (left) => {
      touch("touchstart", left ? 250 : 50);
      touch("touchend", left ? 50 : 250);
    };
    window.settle = () => document.querySelector('#populated .deal-carousel-track').dispatchEvent(
      new TransitionEvent("transitionend", { bubbles: true, propertyName: "transform" })
    );
    window.key = (key) => carousel().dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key }));
  `;
  await cdp("Page.enable");
  await cdp("Page.addScriptToEvaluateOnNewDocument", { source: script });
  async function reset(width = 390, motion = "no-preference") {
    await cdp("Emulation.setDeviceMetricsOverride", { width, height: 844, deviceScaleFactor: 1, mobile: width < 640 });
    await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: motion }] });
    await cdp("Page.navigate", { url: origin + "/carousel.html" });
    for (let attempt = 0; attempt < 100; attempt++) {
      if (await js("Boolean(document.querySelector('#populated .deal-carousel-track'))").catch(() => false)) {
        await delay(80);
        return;
      }
      await delay(40);
    }
    throw new Error("Carousel fixture did not render");
  }
  async function score(id, check) {
    try { await check(); scores[id] = { passed: true }; }
    catch (error) { scores[id] = { passed: false, reason: error.message }; }
  }
  await score("w2", async () => {
    await reset();
    assert.equal(await js(`[...document.querySelectorAll("#populated .deal-carousel-slide")].every(el =>
      el.inert === (el.dataset.clone === "true" || el.dataset.slideIndex !== "0") &&
      (el.getAttribute("aria-hidden") === "true") === el.inert)`), true, "Clone and inactive slide accessibility");
  });
  await score("w3", async () => {
    await reset();
    assert.equal(await js("fireRotation()"), true);
    await delay(30);
    assert.equal(await js("slide()"), 2);
    await js('carousel().dispatchEvent(new PointerEvent("pointerover", {bubbles:true,pointerType:"mouse"}))');
    await delay(35);
    assert.equal(await js("fireRotation()"), false, "hover pause");
    await reset();
    await js('carousel().querySelector(".deal-carousel-dots button").dispatchEvent(new FocusEvent("focusin", {bubbles:true}))');
    await delay(35);
    assert.equal(await js("fireRotation()"), false, "focus pause");
  });
  await score("w4", async () => {
    await reset();
    await js('touch("touchstart", 160)');
    await delay(35);
    assert.equal(await js("fireRotation()"), false, "touch pause");
    await reset();
    await js('setVisible(false)');
    await delay(35);
    assert.equal(await js("fireRotation()"), false, "hidden tab pause");
  });
  await score("w5", async () => {
    await reset(390, "reduce");
    assert.equal(await js("fireRotation()"), false);
  });
  await score("w6", async () => {
    await reset();
    await js('key("ArrowLeft")');
    await delay(25);
    assert.equal(await js('slide()===3 && Boolean(document.querySelector(".deal-carousel-track--instant"))'), true);
    await js("swipe(true)");
    await delay(25);
    assert.equal(await js('slide()===1 && document.querySelector(".deal-carousel-track").style.transform.includes("-400%")'), true);
    await js("settle()");
    await delay(25);
    await js("swipe(false)");
    await delay(25);
    assert.equal(await js('slide()===3 && /translateX\\(0%\\)/.test(document.querySelector(".deal-carousel-track").style.transform)'), true);
  });
  await score("w7", async () => {
    await reset();
    await js("swipe(false)");
    await delay(24);
    await js("swipe(true)");
    await delay(24);
    assert.equal(await js("slide()"), 1);
    await js("settle()");
    await delay(30);
    assert.equal(await js(`[...document.querySelectorAll("#populated .deal-carousel-slide")]
      .filter(el => !el.inert).map(el => el.dataset.slideIndex).join(",")`), "0");
  });
  await score("w8", async () => {
    await reset();
    assert(await js(`(() => {
      const card = document.querySelector('#populated article');
      const active = document.querySelector('#populated [data-slide-index="0"]:not([data-clone]) article');
      return Boolean(card && active.querySelector('.deal-carousel-image-fallback') &&
        active.querySelector('a[href^="/deal/one"]') &&
        active.querySelector('a[href="https://example.test/affiliate/one"]') &&
        active.textContent.includes('Check latest price') &&
        document.querySelector('#loading [role="status"]') &&
        document.querySelector('#empty .deal-carousel-empty'));
    })()`));
  });
  for (const width of [390, 1440]) {
    await reset(width, "reduce");
    const { data } = await cdp("Page.captureScreenshot", { format: "png" });
    await writeFile(join(output, `carousel-${width}.png`), Buffer.from(data, "base64"));
  }
  await writeFile(join(output, "browser-points.json"), JSON.stringify(scores, null, 2) + "\n");
  console.log(JSON.stringify(scores));
  if (process.argv.includes("--assert")) {
    const failed = Object.entries(scores).filter(([, outcome]) => !outcome.passed);
    assert.equal(failed.length, 0, JSON.stringify(failed));
  }
} finally {
  socket?.close();
  const stopped = new Promise(done => chrome.once("close", done));
  chrome.kill();
  if (chrome.exitCode === null) await Promise.race([stopped, delay(2000)]);
  server.close();
  await rm(profile, { recursive: true, force: true });
}
