import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const playwrightPath = ["/tmp/pw/node_modules/playwright", "playwright"].find((candidate) => {
  try {
    require.resolve(candidate);
    return true;
  } catch {
    return false;
  }
});
if (!playwrightPath) {
  console.error("Playwright is required for landscape screenshot checks.");
  process.exit(1);
}
const { chromium } = require(playwrightPath);

const base = process.env.RD_LANDSCAPE_URL || "http://127.0.0.1:5173/";
const outDir = process.env.RD_LANDSCAPE_OUT || "/opt/cursor/artifacts";
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch({
  executablePath: process.env.RD_CHROME || "/usr/local/bin/google-chrome",
  args: ["--no-sandbox", "--disable-gpu"],
});
const page = await browser.newPage({
  viewport: { width: 1024, height: 419 },
  isMobile: true,
  hasTouch: true,
});
await page.addInitScript(() => {
  localStorage.setItem("huenit-tour-seen", "1");
  localStorage.setItem("robotdriver-disclaimer", "1");
  localStorage.setItem("huenit-allow-landscape", "1");
  sessionStorage.setItem("rd-booted", "1");
});

const failures = [];
function check(name, ok, detail = "") {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? " · " + detail : ""}`);
  if (!ok) failures.push(`${name}${detail ? " · " + detail : ""}`);
}

async function dismiss() {
  for (let i = 0; i < 12; i++) {
    if (await page.locator("#connect-sheet").isVisible().catch(() => false)) {
      await page.locator("#connect-sheet-close").click({ force: true });
      await page.waitForTimeout(50);
      continue;
    }
    if (await page.locator("#tip-dim").isVisible().catch(() => false)) {
      await page.locator("#tip-close").click({ force: true }).catch(() => {});
      await page.evaluate(() => {
        document.getElementById("tip-card")?.classList.add("hidden");
        document.getElementById("tip-dim")?.classList.add("hidden");
      });
      await page.waitForTimeout(50);
      continue;
    }
    break;
  }
}

function fullyVisible(box, view) {
  return !!box && box.width > 8 && box.height > 8 && box.top >= view.top - 1 && box.bottom <= view.bottom + 1 && box.left >= -1 && box.right <= view.width + 1;
}

await page.goto(base, { waitUntil: "networkidle" });
await page.waitForTimeout(700);
await dismiss();

const tabs = [
  ["laser", '[data-root="laser"]', "#tab-place"],
  ["jog", '[data-root="jog"]', "#tab-arm"],
  ["ai", '[data-root="ai"]', "#tab-ai"],
  ["tools", '[data-root="tools"]', "#tab-tools"],
  ["learn", '[data-root="learn"]', "#tab-learn"],
  ["help", '[data-root="help"]', "#tab-help"],
];

for (const [name, sel, tabSel] of tabs) {
  await page.locator(sel).click({ force: true });
  await page.waitForTimeout(350);
  await dismiss();
  await page.evaluate(() => {
    document.querySelector("main")?.scrollTo(0, 0);
    window.scrollTo(0, 0);
    for (const id of ["laser-side", "jog-card", "laser-card"]) {
      const pane = document.getElementById(id);
      if (pane) pane.scrollTop = 0;
    }
  });
  await page.screenshot({ path: `${outDir}/landscape_${name}.png` });
  const info = await page.evaluate((tabSel) => {
    const tab = document.querySelector(tabSel);
    const card = tab?.querySelector(".card, .tools-hero");
    const title = document.querySelector(".nav-crumb") || [...(tab?.querySelectorAll("h2") || [])].find((node) => node.getBoundingClientRect().height > 0);
    const grids = [...(tab?.querySelectorAll(".rd-tile-grid") || [])].filter((grid) => grid.getClientRects().length);
    const grid = grids.find((node) => node.querySelector(".rd-tile"));
    const tile = grid?.querySelector(".rd-tile");
    const cols = grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length : 0;
    const tileBox = tile?.getBoundingClientRect();
    const cardBox = card?.getBoundingClientRect();
    const titleBox = title?.getBoundingClientRect();
    const main = document.querySelector("main")?.getBoundingClientRect();
    return {
      cardWidth: cardBox?.width ?? 0,
      titleTop: titleBox?.top ?? -1,
      title: title?.textContent ?? "",
      cols,
      tileW: tileBox?.width ?? 0,
      tileH: tileBox?.height ?? 0,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
      mainBottom: main?.bottom ?? 0,
      navTop: document.querySelector(".flow")?.getBoundingClientRect().top ?? 0,
    };
  }, tabSel);
  console.log(name, JSON.stringify(info));
  check(`${name} title stays below the top edge`, info.titleTop >= 0 && info.titleTop < 160, `${info.title} top ${info.titleTop}`);
  check(`${name} does not overflow sideways`, info.overflow <= 1, String(info.overflow));
  if (name === "tools" || name === "learn" || name === "ai" || name === "help") {
    check(`${name} card uses the width`, info.cardWidth > 860, String(Math.round(info.cardWidth)));
  }
  if (info.cols && name !== "laser") {
    check(`${name} tile columns`, info.cols >= 4 && info.cols <= 6, String(info.cols));
    check(`${name} tiles stay square`, Math.abs(info.tileW - info.tileH) < 3, `${info.tileW}x${info.tileH}`);
  }
  if (name === "tools" || name === "ai" || name === "help" || name === "learn") {
    const first = await page.evaluate((tabName) => {
      const main = document.querySelector("main")?.getBoundingClientRect();
      const selector = tabName === "tools"
        ? "#tools-sections .rd-tile"
        : tabName === "ai"
          ? "#ai-project-grid .rd-tile"
          : tabName === "help"
            ? "#tab-help .help-actions .rd-tile"
            : "#learn-tutorial-actions .rd-tile";
      const tile = document.querySelector(selector)?.getBoundingClientRect();
      return {
        mainBottom: main?.bottom ?? 0,
        top: tile?.top ?? 0,
        bottom: tile?.bottom ?? 0,
        w: tile?.width ?? 0,
        h: tile?.height ?? 0,
      };
    }, name);
    check(`${name} first tiles are on screen`, first.w > 40 && Math.abs(first.w - first.h) < 3 && first.top >= 70 && first.bottom <= first.mainBottom + 1, JSON.stringify(first));
  }
  if (name === "help") {
    const helpTiles = await page.evaluate(() => {
      const main = document.querySelector("main")?.getBoundingClientRect();
      return [...document.querySelectorAll("#tab-help .help-actions .rd-tile")].map((tile) => {
        const box = tile.getBoundingClientRect();
        return {
          id: tile.id,
          w: box.width,
          h: box.height,
          top: box.top,
          bottom: box.bottom,
          mainBottom: main?.bottom ?? 0,
        };
      });
    });
    const helpFit = helpTiles.length >= 5 && helpTiles.every((tile) => tile.w > 40 && Math.abs(tile.w - tile.h) < 3 && tile.top >= 70 && tile.bottom <= tile.mainBottom + 1);
    check("help action tiles are all on screen", helpFit, JSON.stringify(helpTiles));
  }
}

await page.locator('[data-root="tools"]').click({ force: true });
await dismiss();
await page.evaluate(() => document.querySelector("#tab-tools .rd-tile")?.scrollIntoView({ block: "center" }));
await page.waitForTimeout(200);
await page.screenshot({ path: `${outDir}/landscape_tools_tiles.png` });
const toolTiles = await page.evaluate(() => {
  const tile = [...document.querySelectorAll("#tab-tools .rd-tile")].find((node) => node.getBoundingClientRect().width > 40);
  const grid = tile?.parentElement;
  const box = tile?.getBoundingClientRect();
  return {
    cols: grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length : 0,
    w: box?.width ?? 0,
    h: box?.height ?? 0,
  };
});
check("tools tiles are square", Math.abs(toolTiles.w - toolTiles.h) < 3 && toolTiles.w > 40, JSON.stringify(toolTiles));
check("tools tiles use 4 to 6 columns", toolTiles.cols >= 4 && toolTiles.cols <= 6, String(toolTiles.cols));

await page.locator('[data-root="learn"]').click({ force: true });
await dismiss();
await page.evaluate(() => {
  document.querySelector("main")?.scrollTo(0, 0);
});
await page.waitForTimeout(120);
const learnFirst = await page.evaluate(() => {
  const main = document.querySelector("main")?.getBoundingClientRect();
  const tile = document.querySelector("#learn-tutorial-actions .rd-tile")?.getBoundingClientRect();
  return { mainBottom: main?.bottom ?? 0, top: tile?.top ?? 0, bottom: tile?.bottom ?? 0, w: tile?.width ?? 0, h: tile?.height ?? 0 };
});
check("learn tutorial tiles are fully visible", learnFirst.w > 40 && Math.abs(learnFirst.w - learnFirst.h) < 3 && learnFirst.bottom <= learnFirst.mainBottom + 1, JSON.stringify(learnFirst));
await page.screenshot({ path: `${outDir}/landscape_learn_tutorial_tiles.png` });
await page.evaluate(() => document.getElementById("learn-laser-projects")?.scrollIntoView({ block: "start" }));
await page.waitForTimeout(200);
await page.screenshot({ path: `${outDir}/landscape_learn_laser_projects.png` });
const laserTiles = await page.evaluate(() => {
  const grid = document.getElementById("learn-laser-projects");
  const tile = grid?.querySelector(".rd-tile");
  const box = tile?.getBoundingClientRect();
  return {
    cols: grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length : 0,
    w: box?.width ?? 0,
    h: box?.height ?? 0,
    visible: !!box && box.width > 40 && box.height > 40,
  };
});
check("learn laser projects are square tiles", laserTiles.visible && Math.abs(laserTiles.w - laserTiles.h) < 3, JSON.stringify(laserTiles));
check("learn laser projects use 4 to 6 columns", laserTiles.cols >= 4 && laserTiles.cols <= 6, String(laserTiles.cols));

await page.locator('[data-root="laser"]').click({ force: true });
await page.waitForTimeout(250);
await dismiss();
await page.evaluate(() => {
  document.querySelector("main")?.scrollTo(0, 0);
  const side = document.getElementById("laser-side");
  if (side) side.scrollTop = 0;
});
await page.waitForTimeout(150);
await page.screenshot({ path: `${outDir}/landscape_laser.png` });
const laser = await page.evaluate(() => {
  const hero = document.getElementById("home-hero")?.getBoundingClientRect();
  const side = document.getElementById("laser-side");
  const sideBox = side?.getBoundingClientRect();
  const still = document.getElementById("home-still")?.getBoundingClientRect();
  const navTop = document.querySelector(".flow")?.getBoundingClientRect().top ?? window.innerHeight;
  return { hero, sideBox, still, navTop, sideScroll: side ? side.scrollHeight > side.clientHeight + 8 : false };
});
check("laser 3D view is on the left", !!laser.hero && laser.hero.left < 40 && laser.hero.width > 360, JSON.stringify(laser.hero));
check("laser controls scroll on the right", !!laser.sideBox && !!laser.hero && laser.sideBox.left > laser.hero.right - 4 && laser.sideScroll, JSON.stringify(laser));
check("laser panes fill the height above the nav", !!laser.hero && !!laser.sideBox && laser.hero.bottom <= laser.navTop + 1 && laser.sideBox.bottom <= laser.navTop + 1 && laser.hero.height > 160, JSON.stringify({ hero: laser.hero, side: laser.sideBox, navTop: laser.navTop }));
await page.evaluate(() => {
  const side = document.getElementById("laser-side");
  if (side) side.scrollTop = side.scrollHeight;
});
await page.waitForTimeout(150);
const designVisible = await page.evaluate(() => {
  const design = document.getElementById("design-card")?.getBoundingClientRect();
  const side = document.getElementById("laser-side")?.getBoundingClientRect();
  return !!design && !!side && design.top < side.bottom && design.bottom > side.top;
});
check("laser design info is reachable in the right pane", designVisible);
await page.evaluate(() => {
  const side = document.getElementById("laser-side");
  const gallery = document.getElementById("sample-gallery") || document.querySelector("#laser-side .source-tiles");
  if (side && gallery) side.scrollTop += gallery.getBoundingClientRect().top - side.getBoundingClientRect().top - 8;
});
await page.waitForTimeout(150);
await page.screenshot({ path: `${outDir}/landscape_laser_samples.png` });
const laserSamples = await page.evaluate(() => {
  const grid = document.querySelector("#laser-side .sample-gallery, #laser-side .source-tiles");
  const tile = grid?.querySelector(".rd-tile");
  const box = tile?.getBoundingClientRect();
  return {
    cols: grid ? getComputedStyle(grid).gridTemplateColumns.split(" ").filter(Boolean).length : 0,
    w: box?.width ?? 0,
    h: box?.height ?? 0,
  };
});
check("laser pane tiles stay square and readable", laserSamples.cols >= 2 && laserSamples.cols <= 4 && laserSamples.w >= 100 && Math.abs(laserSamples.w - laserSamples.h) < 3, JSON.stringify(laserSamples));
const laserSampleFit = await page.evaluate(() => {
  const side = document.getElementById("laser-side")?.getBoundingClientRect();
  const tile = document.querySelector("#sample-gallery .rd-tile")?.getBoundingClientRect();
  return { sideBottom: side?.bottom ?? 0, top: tile?.top ?? 0, bottom: tile?.bottom ?? 0, w: tile?.width ?? 0, h: tile?.height ?? 0 };
});
check("laser sample tiles stay fully inside the right pane", laserSampleFit.w > 100 && laserSampleFit.top >= 70 && laserSampleFit.bottom <= laserSampleFit.sideBottom + 1, JSON.stringify(laserSampleFit));

await page.locator('[data-root="jog"]').click({ force: true });
await dismiss();
await page.evaluate(() => {
  const jog = document.getElementById("jog-card");
  const laserCard = document.getElementById("laser-card");
  if (jog) jog.scrollTop = 0;
  if (laserCard) laserCard.scrollTop = 0;
});
await page.screenshot({ path: `${outDir}/landscape_jog.png` });
const jog = await page.evaluate(() => {
  const view = { top: 0, bottom: document.querySelector(".flow")?.getBoundingClientRect().top ?? window.innerHeight, width: window.innerWidth };
  const box = (node) => node?.getBoundingClientRect();
  const visible = (node) => {
    const rect = box(node);
    const pane = node?.closest("#jog-card, #laser-card")?.getBoundingClientRect();
    return !!rect && !!pane && rect.width > 8 && rect.height > 8 && rect.top >= pane.top - 1 && rect.bottom <= pane.bottom + 1 && rect.bottom <= view.bottom + 1;
  };
  const pill = box(document.getElementById("mode-pill"));
  const stop = box(document.getElementById("estop"));
  const hits = (a, b) => !!a && !!b && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
  const padBox = box(document.querySelector("#tab-arm .xy-pad"));
  const padSize = padBox ? Math.min(padBox.width, padBox.height) : 0;
  const zBox = box(document.querySelector("#tab-arm .z-rocker"));
  const jogStop = box(document.getElementById("jog-stop"));
  return {
    pose: visible(document.getElementById("jog-pose")),
    step: visible(document.getElementById("step-seg")),
    pad: visible(document.querySelector("#tab-arm .xy-pad")),
    padSize,
    power: document.getElementById("laser-power-out")?.textContent ?? "",
    powerVisible: visible(document.getElementById("laser-power-out")),
    laserOn: visible(document.getElementById("laser-on")),
    warn: visible(document.querySelector("#laser-card .warn")),
    stopBtn: visible(document.getElementById("jog-stop")),
    home: visible(document.getElementById("home")),
    motorsOff: visible(document.getElementById("motors-off")),
    motorsOn: visible(document.getElementById("motors-on")),
    jog: box(document.getElementById("jog-card")),
    laser: box(document.getElementById("laser-card")),
    pill,
    stop,
    pillCoversPad: hits(pill, padBox),
    stopCoversLaser: hits(stop, box(document.getElementById("laser-on"))),
    jogStopCoversPad: hits(jogStop, padBox) || hits(jogStop, zBox),
    view,
  };
});
check("jog position, steps, and pad are visible", jog.pose && jog.step && jog.pad && jog.padSize >= 96, JSON.stringify(jog));
check("jog stop, home, and motors stay visible", jog.stopBtn && jog.home && jog.motorsOff && jog.motorsOn, JSON.stringify(jog));
check("jog stop stays clear of the pad", !jog.jogStopCoversPad, JSON.stringify(jog));
check("jog laser percent, buttons, and warning are visible", jog.powerVisible && /%/.test(jog.power) && jog.laserOn && jog.warn, JSON.stringify(jog));
check("jog panes sit side by side", !!jog.jog && !!jog.laser && jog.laser.left > jog.jog.right - 4, JSON.stringify({ jog: jog.jog, laser: jog.laser }));
check("mock pill and stop stay clear of jog controls", !jog.pillCoversPad && !jog.stopCoversLaser, JSON.stringify({ pill: jog.pill, stop: jog.stop }));

await page.locator("#link-chip").click({ force: true });
await page.waitForTimeout(250);
await page.screenshot({ path: `${outDir}/landscape_connect_popup.png` });
const popup = await page.evaluate(() => {
  const card = document.querySelector("#connect-sheet .connect-sheet-card")?.getBoundingClientRect();
  const sheet = document.getElementById("connect-sheet");
  const blur = sheet ? getComputedStyle(sheet).backdropFilter || getComputedStyle(sheet).webkitBackdropFilter : "";
  const labels = [...document.querySelectorAll("#connect-sheet .connect-choices strong")].map((node) => node.textContent);
  const clipped = [...document.querySelectorAll("#connect-sheet .connect-choices .rd-tile")].some((tile) => tile.scrollWidth > tile.clientWidth + 1);
  const cols = getComputedStyle(document.querySelector("#connect-sheet .connect-choices")).gridTemplateColumns.split(" ").filter(Boolean).length;
  const title = document.getElementById("connect-sheet-title")?.getBoundingClientRect();
  const close = document.getElementById("connect-sheet-close")?.getBoundingClientRect();
  const next = document.getElementById("connect-next");
  const nextBox = next && !next.classList.contains("hidden") ? next.getBoundingClientRect() : null;
  const cardBox = document.querySelector("#connect-sheet .connect-sheet-card")?.getBoundingClientRect();
  const inside = (box) => !!box && !!cardBox && box.top >= cardBox.top - 1 && box.bottom <= cardBox.bottom + 1 && box.height > 8;
  return { card, blur, labels, clipped, cols, title, close, nextBox, titleInside: inside(title), closeInside: inside(close), nextInside: !nextBox || inside(nextBox), vw: window.innerWidth, vh: window.innerHeight };
});
const centered = popup.card && Math.abs((popup.card.left + popup.card.right) / 2 - popup.vw / 2) < 8 && Math.abs((popup.card.top + popup.card.bottom) / 2 - popup.vh / 2) < 24;
check("connect popup stays centered in landscape", !!centered, JSON.stringify(popup.card));
check("connect popup keeps the blur", /blur/.test(popup.blur), popup.blur);
check("connect choices stay readable", popup.cols === 3 && !popup.clipped && popup.labels.join("|") === "Bluetooth|USB arm|USB camera", JSON.stringify(popup));
check("connect title and actions stay inside the popup", popup.titleInside && popup.closeInside && popup.nextInside, JSON.stringify({ title: popup.title, close: popup.close, next: popup.nextBox }));
await page.locator("#connect-sheet-close").click({ force: true });

await page.locator('[data-root="learn"]').click({ force: true });
await dismiss();
await page.locator("#show-tutorial").click({ force: true });
await page.waitForTimeout(500);
const tourVisible = await page.locator("#tour-card").isVisible().catch(() => false);
if (tourVisible) {
  await page.screenshot({ path: `${outDir}/landscape_tutorial.png` });
  const tour = await page.evaluate(() => {
    const card = document.getElementById("tour-card")?.getBoundingClientRect();
    const dim = document.getElementById("tour-dim");
    const blur = dim ? getComputedStyle(dim).backdropFilter || getComputedStyle(dim).webkitBackdropFilter : "";
    return { card, blur, vw: window.innerWidth, vh: window.innerHeight };
  });
  const tourCentered = tour.card && Math.abs((tour.card.left + tour.card.right) / 2 - tour.vw / 2) < 12 && Math.abs((tour.card.top + tour.card.bottom) / 2 - tour.vh / 2) < 28;
  check("tutorial stays centered in landscape", !!tourCentered, JSON.stringify(tour.card));
  check("tutorial keeps the blur", /blur/.test(tour.blur), tour.blur);
  const pillHidden = await page.evaluate(() => {
    const pill = document.getElementById("mode-pill");
    if (!pill || pill.classList.contains("hidden")) return true;
    return getComputedStyle(pill).visibility === "hidden";
  });
  check("tutorial covers the mock pill", pillHidden);
  await page.locator("#tour-skip").click({ force: true }).catch(() => {});
  await page.waitForTimeout(200);
} else {
  check("tutorial card visible in landscape", false, "tour card not shown");
}

await page.locator('[data-root="ai"]').click({ force: true });
await dismiss();
await page.locator('[data-ai-project="ai-coin-sorter"]').scrollIntoViewIfNeeded();
await page.locator('[data-ai-project="ai-coin-sorter"]').click({ force: true });
await page.waitForTimeout(250);
await dismiss();
if (await page.locator("#mode-pill").isVisible().catch(() => false)) {
  await page.locator("#mode-pill").click({ force: true });
}
await page.locator("#ai-run").click({ force: true });
await page.waitForTimeout(1200);
await dismiss();
await page.screenshot({ path: `${outDir}/landscape_coin.png` });
const coin = await page.evaluate(() => {
  const main = document.querySelector("main")?.getBoundingClientRect();
  const box = (node) => node?.getBoundingClientRect();
  const inside = (node) => {
    const rect = box(node);
    return !!rect && !!main && rect.width > 8 && rect.height > 8 && rect.top >= main.top - 1 && rect.bottom <= main.bottom + 1;
  };
  const map = box(document.getElementById("ai-coin-map"));
  const hits = (a, b) => !!a && !!b && a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1;
  const run = box(document.getElementById("ai-run"));
  const tallyBox = box(document.getElementById("ai-coin-tally"));
  const teachBox = box(document.getElementById("ai-coin-teach"));
  const pointBox = box(document.getElementById("ai-coin-point"));
  return {
    tally: document.getElementById("ai-coin-tally")?.textContent ?? "",
    map: inside(document.getElementById("ai-coin-map")),
    tallyVisible: inside(document.getElementById("ai-coin-tally")),
    point: inside(document.getElementById("ai-coin-point")),
    teach: inside(document.getElementById("ai-coin-teach")),
    runClear: !hits(run, map) && !hits(run, tallyBox),
    controlsClear: !hits(pointBox, map) && !hits(teachBox, map) && !hits(teachBox, tallyBox),
    mapBox: map,
    run,
    main,
  };
});
check("coin map and tally stay on screen", coin.map && coin.tallyVisible && /Total/.test(coin.tally), JSON.stringify(coin));
check("coin point and teach stay on screen", coin.point && coin.teach, JSON.stringify(coin));
check("coin controls stay clear of the map and tally", coin.runClear && coin.controlsClear, JSON.stringify(coin));

await page.locator('[data-root="laser"]').click({ force: true });
await page.waitForTimeout(250);
await dismiss();
await page.locator('[data-flow="preview"]').click({ force: true });
await page.waitForTimeout(300);
await dismiss();
await page.screenshot({ path: `${outDir}/landscape_preview.png` });
const preview = await page.evaluate(() => {
  const stage = document.getElementById("preview-stage")?.getBoundingClientRect();
  const main = document.querySelector("main")?.getBoundingClientRect();
  return {
    stage,
    fillsLeft: !!stage && !!main && stage.left <= main.left + 16 && stage.width >= 470 && stage.height >= 160 && stage.bottom <= main.bottom + 1,
  };
});
check("preview fills the left pane", preview.fillsLeft, JSON.stringify(preview));
const previewControls = await page.evaluate(() => {
  const card = document.getElementById("preview-card")?.getBoundingClientRect();
  const center = document.querySelector('#place-anchor [data-anchor="center"]')?.getBoundingClientRect();
  const corner = document.querySelector('#place-anchor [data-anchor="corner"]')?.getBoundingClientRect();
  const inside = (rect) => !!rect && !!card && rect.top >= card.top - 1 && rect.bottom <= card.bottom + 1 && rect.height > 8;
  return { centerInside: inside(center), cornerInside: inside(corner), card, center, corner };
});
check("preview Center and Corner stay inside the right pane", previewControls.centerInside && previewControls.cornerInside, JSON.stringify(previewControls));

await page.locator('[data-flow="burn"]').click({ force: true });
await page.waitForTimeout(300);
await dismiss();
await page.evaluate(() => {
  const side = document.getElementById("burn-side");
  if (side) side.scrollTop = 0;
});
await page.screenshot({ path: `${outDir}/landscape_burn.png` });
const burn = await page.evaluate(() => {
  const side = document.getElementById("burn-side")?.getBoundingClientRect();
  const title = document.querySelector("#burn-side h2")?.getBoundingClientRect();
  const btn = document.getElementById("run")?.getBoundingClientRect();
  const monitor = document.getElementById("burn-monitor")?.getBoundingClientRect();
  const inside = (rect) => !!rect && !!side && rect.top >= side.top - 1 && rect.bottom <= side.bottom + 1 && rect.height > 8;
  return {
    titleInside: inside(title),
    burnInside: inside(btn) && (btn?.height ?? 0) >= 32,
    monitorFill: !!monitor && monitor.height > 140 && monitor.width > 470,
    side,
    title,
    btn,
    monitor,
  };
});
check("burn title and Burn button stay inside the right pane", burn.titleInside && burn.burnInside, JSON.stringify(burn));
check("burn monitor fills the left pane", burn.monitorFill, JSON.stringify(burn));

const safe = await page.context().newCDPSession(page);
try {
  await safe.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 24, left: 44, bottom: 21, right: 44 } });
} catch {
  await safe.send("Emulation.setSafeAreaInsetsOverride", { top: 24, left: 44, bottom: 21, right: 44 });
}
await page.locator('[data-root="laser"]').click({ force: true });
await page.waitForTimeout(250);
await dismiss();
await page.locator('[data-flow="design"]').click({ force: true });
await page.waitForTimeout(250);
await dismiss();
await page.screenshot({ path: `${outDir}/landscape_safe_laser.png` });
const safeLaser = await page.evaluate(() => {
  const side = document.getElementById("laser-side")?.getBoundingClientRect();
  const tile = document.querySelector("#sample-gallery .rd-tile")?.getBoundingClientRect();
  const body = getComputedStyle(document.body);
  return {
    padLeft: body.paddingLeft,
    padTop: body.paddingTop,
    sideBottom: side?.bottom ?? 0,
    top: tile?.top ?? 0,
    bottom: tile?.bottom ?? 0,
    w: tile?.width ?? 0,
    h: tile?.height ?? 0,
  };
});
check("safe-area insets stay applied", safeLaser.padLeft === "44px" && safeLaser.padTop === "24px", JSON.stringify(safeLaser));
check("safe-area laser tiles stay square and inside the pane", safeLaser.w >= 100 && Math.abs(safeLaser.w - safeLaser.h) < 3 && safeLaser.bottom <= safeLaser.sideBottom + 1, JSON.stringify(safeLaser));

await page.locator('[data-root="help"]').click({ force: true });
await page.waitForTimeout(250);
await dismiss();
await page.evaluate(() => document.querySelector("main")?.scrollTo(0, 0));
await page.screenshot({ path: `${outDir}/landscape_safe_help.png` });
const safeHelp = await page.evaluate(() => {
  const main = document.querySelector("main")?.getBoundingClientRect();
  const tiles = [...document.querySelectorAll("#tab-help .help-actions .rd-tile")].map((tile) => tile.getBoundingClientRect());
  const tops = tiles.map((tile) => tile.top);
  return {
    count: tiles.length,
    aligned: tops.length > 1 && Math.max(...tops) - Math.min(...tops) < 2,
    fit: tiles.every((tile) => tile.width > 40 && Math.abs(tile.width - tile.height) < 3 && tile.bottom <= (main?.bottom ?? 0) + 1),
  };
});
check("safe-area help tiles stay aligned and on screen", safeHelp.count >= 5 && safeHelp.aligned && safeHelp.fit, JSON.stringify(safeHelp));

await page.locator('[data-root="jog"]').click({ force: true });
await dismiss();
await page.screenshot({ path: `${outDir}/landscape_safe_jog.png` });
const safeJog = await page.evaluate(() => {
  const visible = (node) => {
    const rect = node?.getBoundingClientRect();
    const pane = node?.closest("#jog-card, #laser-card")?.getBoundingClientRect();
    return !!rect && !!pane && rect.height > 8 && rect.top >= pane.top - 1 && rect.bottom <= pane.bottom + 1;
  };
  return {
    stop: visible(document.getElementById("jog-stop")),
    home: visible(document.getElementById("home")),
    motorsOff: visible(document.getElementById("motors-off")),
    motorsOn: visible(document.getElementById("motors-on")),
    warn: visible(document.querySelector("#laser-card .warn")),
    pad: visible(document.querySelector("#tab-arm .xy-pad")),
    laserOn: visible(document.getElementById("laser-on")),
  };
});
check("safe-area jog keeps stop, home, motors, and the laser warning visible", safeJog.stop && safeJog.home && safeJog.motorsOff && safeJog.motorsOn && safeJog.warn && safeJog.pad && safeJog.laserOn, JSON.stringify(safeJog));

await browser.close();
if (failures.length) {
  console.error("FAILURES\n" + failures.join("\n"));
  process.exit(1);
}
console.log("LANDSCAPE CHECKS PASSED");
