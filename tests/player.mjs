import assert from "node:assert/strict";
import { chromium } from "playwright";
import { createServer } from "vite";
const v = await createServer({ server: { port: 5182 } });
await v.listen();
const browser = await chromium.launch({ channel: "chrome" });
try {
  for (const mobile of [true, false]) {
    const p = await browser.newPage({
      viewport: mobile
        ? { width: 390, height: 844 }
        : { width: 1440, height: 900 },
      hasTouch: true,
      reducedMotion: mobile ? "reduce" : "no-preference",
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(5200);
    const btn = (name) => p.getByRole("button", { name, exact: true }),
      key = (k) => p.keyboard.press(k),
      wait = (n) => p.waitForTimeout(n),
      active = () => p.evaluate(() => document.activeElement.ariaLabel),
      state = () =>
        p
          .locator("video")
          .evaluate((el) => [
            el.currentTime,
            el.paused,
            el.volume,
            el.playbackRate,
            el.muted,
          ]);
    const snap = async (n) => {
      if (process.env.SNAP)
        await p.screenshot({
          path: ".check/" + (mobile ? "small" : "big") + n + ".jpg",
        });
    };
    await p.goto(process.env.PREVIEW_URL || v.resolvedUrls.local[0], {
      waitUntil: "domcontentloaded",
    });
    await p.locator(".opener").waitFor();
    const skip = btn("Skip for now (use demo library)");
    await skip.waitFor();
    if (mobile) await skip.tap();
    else {
      await skip.focus();
      await key("Enter");
    }
    await wait(450);
    assert.equal(await p.locator(".brand:visible").count(), 1);
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await snap("home");
    const c = await p.context().newCDPSession(p);
    const swipe = async (x, y, a, b) => {
      for (let [type, X, Y] of [
        ["touchStart", x, y],
        ["touchMove", (x + a) / 2, (y + b) / 2],
        ["touchMove", a, b],
        ["touchEnd", 0, 0],
      ]) {
        await c.send("Input.dispatchTouchEvent", {
          type,
          touchPoints: Y ? [{ x: X, y: Y }] : [],
        });
        await wait(35);
      }
      await wait(110);
    };
    if (mobile) {
      await swipe(56, 732, 56, 330);
      await swipe(100, 110, 100, 136);
    } else {
      await btn("Open Now Playing").focus();
      await key("Enter");
    }
    await wait(520);
    assert.equal(await active(), "Collapse player");
    assert.deepEqual(
      await p
        .locator(".full button:visible, .full input:visible")
        .evaluateAll((nodes) =>
          nodes
            .filter((n) => n.offsetWidth < 44 || n.offsetHeight < 44)
            .map((n) => n.ariaLabel),
        ),
      [],
    );
    await btn("Shuffle queue").click();
    await btn("Shuffle queue").click();
    for (const mode of ["off", "all", "one"])
      await btn("Repeat " + mode).click();
    await btn("Collapse player").focus();
    await key("Shift+Tab");
    assert.equal(await active(), "Playback settings");
    await key("Tab");
    assert.equal(await active(), "Collapse player");
    await key("Space");
    await p.waitForFunction(
      () => document.querySelector("video").currentTime > 0.1,
    );
    await key("ArrowRight");
    await wait(100);
    assert((await state())[0] >= 5);
    await btn("Video mode").click();
    await wait(420);
    assert((await state())[0] >= 5 && !(await state())[1]);
    await snap("video");
    await btn("Audio mode").click();
    await key("Space");
    assert((await state())[1]);
    await key("m");
    assert((await state())[4]);
    await key("m");
    await key("ArrowUp");
    assert((await state())[2] > 0.72);
    const bar = await p.locator(".full .timeline input").boundingBox();
    await p.mouse.move(bar.x + bar.width * 0.2, bar.y + 20);
    await p.mouse.down();
    await p.mouse.move(bar.x + bar.width * 0.54, bar.y + 18, { steps: 4 });
    assert(await p.locator("output").isVisible());
    await p.mouse.up();
    await wait(180);
    assert(Math.abs((await state())[0] - 26) < 1.5);
    console.log("Transport and scrubber passed", mobile);
    await key("l");
    await wait(520);
    await snap("lyrics");
    await p.locator(".lines button").nth(4).click();
    await wait(180);
    assert(Math.abs((await state())[0] - 17) < 0.5);
    await key("Escape");
    await key("q");
    await wait(470);
    const grip = p.locator(".grip").first(),
      box = await grip.boundingBox();
    await swipe(box.x + 22, box.y + 22, box.x + 22, box.y + 90);
    assert.equal(
      await p.locator(".queue-item b").first().innerText(),
      "Mountain Air",
    );
    await btn("Queue actions for Mountain Air").click();
    await btn("Remove").click();
    assert.equal(
      await p.locator(".queue-item b").first().innerText(),
      "Blue Echo",
    );
    await key("Escape");
    await btn("Playback settings").click();
    await key("Shift+Tab");
    assert(
      await p.evaluate(() => document.activeElement.closest("dialog") !== null),
    );
    await key("Tab");
    assert.equal(await active(), "Close panel");
    await btn("1.5x").click();
    assert.equal((await state())[3], 1.5);
    await btn("15m").click();
    await btn("Off").click();
    await btn("Headphones").click();
    await key("Escape");
    console.log("Lyrics, queue, settings passed", mobile);
    if (mobile) {
      await swipe(300, 200, 60, 200);
      assert.equal(await p.locator(".details h2").innerText(), "Blue Echo");
      await swipe(55, 190, 315, 190);
    }
    await key("f");
    await wait(430);
    await snap("cinema");
    assert(await p.locator(".cinema").count());
    await key("f");
    await wait(350);
    if ((await state())[1]) await key("Space");
    await p.waitForFunction(() => !document.querySelector("video").paused);
    if (mobile) await swipe(80, 200, 80, 620);
    else await key("Escape");
    await wait(560);
    await p.locator(".pip").waitFor();
    assert.equal(await active(), "Open Now Playing");
    const dock = await p.locator(".art").boundingBox();
    await swipe(dock.x + 26, dock.y + 45, 64, 210);
    assert((await p.locator(".art").boundingBox()).y < 250);
    await snap("pip");
    await btn("Hide mini video").click();
    await btn("Search").click();
    await p.locator("input[type=search]").fill("Mountain Air");
    assert.equal(await p.locator(".row").count(), 1);
    await p.locator(".row .entry").click();
    await p.waitForFunction(
      () => document.querySelector("audio").currentTime > 0.05,
    );
    await p.locator(".row .like").click();
    await btn("Options for Mountain Air").click();
    await btn("Add to playlist").click();
    await p.locator("form input").fill("Test mix");
    await btn("Create").click();
    await p.waitForFunction(() =>
      JSON.parse(localStorage.getItem("playlists")).some(
        (p) => p.name === "Test mix" && p.ids.includes(20),
      ),
    );
    await p.reload({ waitUntil: "domcontentloaded" });
    await btn("Library").click();
    await p.locator(".playlist-grid").getByText("Test mix").waitFor();
    await p.locator(".filters").getByText("Favorites").click();
    await p
      .locator(".row")
      .getByText("Mountain Air", { exact: true })
      .first()
      .waitFor();
    assert.deepEqual(errors, []);
    console.log("Carousel, video, search, audio, storage passed", mobile);
    await p.close();
  }
} finally {
  await browser.close();
  await v.close();
}
