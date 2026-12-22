import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "vite";
import { mkdtemp, mkdir, copyFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
const folder = await mkdtemp(join(tmpdir(), "weg-media-"));
const server = await createServer({
  server: { host: "127.0.0.1", port: 5186 },
});
await server.listen();
const browser = await chromium.launch({ channel: "chrome" });
try {
  await mkdir(join(folder, "Disc"));
  await copyFile(
    "public/sessions/2.m4a",
    join(folder, "Disc", "Mira - Field_song.m4a"),
  );
  await copyFile("public/sessions/0.mp4", join(folder, "Night_sky.mp4"));
  for (const fallback of [true, false]) {
    const p = await browser.newPage({
      viewport: fallback
        ? { width: 390, height: 844 }
        : { width: 1360, height: 840 },
      hasTouch: true,
      reducedMotion: fallback ? "reduce" : "no-preference",
    });
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    p.setDefaultTimeout(10000);
    const btn = (name) => p.getByRole("button", { name, exact: true });
    const choose = async (name, path) => {
      const picker = p.waitForEvent("filechooser");
      await btn(name).click();
      await (await picker).setFiles(path);
    };
    const scan = async () => {
      await btn("Library settings").click();
      await btn("Rescan Library").click();
      await btn("View Library").click();
    };
    const rows = p.locator("main .row");
    await p.addInitScript((fallback) => {
      if (fallback) window.showDirectoryPicker = undefined;
      else
        window.showDirectoryPicker = async () => {
          if (!sessionStorage.allow)
            throw new DOMException("Denied", "NotAllowedError");
          return (await navigator.storage.getDirectory()).getDirectoryHandle(
            "Music",
          );
        };
    }, fallback);
    await p.goto(server.resolvedUrls.local[0], {
      waitUntil: "domcontentloaded",
    });
    await btn("Grant Storage Access").waitFor();
    await p.keyboard.press("Shift+Tab");
    assert.equal(
      await p.evaluate(() => document.activeElement.textContent),
      "Skip for now (use demo library)",
    );
    await p.keyboard.press("Tab");
    if (fallback) {
      await choose("Grant Storage Access", folder);
      await btn("View Library").waitFor();
      assert.match(await p.locator(".counts").innerText(), /1 audio/);
      await btn("View Library").tap();
      await rows.first().waitFor();
      assert.match(await rows.first().innerText(), /Field song/);
      await btn("Artists").tap();
      await p.locator(".device-group").first().tap();
      assert.match(await rows.first().innerText(), /Mira/);
      await btn("Videos").tap();
      await p.waitForFunction(
        () => document.querySelector(".row img")?.naturalWidth > 100,
      );
      await rows.first().locator(".entry").click();
      await p.waitForFunction(
        () => document.querySelector("video").currentTime > 0.05,
      );
      await p.keyboard.press("Escape");
      await choose("Add Folder", folder);
      await btn("View Library").click();
      assert.equal(await rows.count(), 1);
      await p.locator(".filters").getByText("Folders", { exact: true }).click();
      await p.locator(".device-group").first().click();
      assert.match(
        await p.locator(".device-group").first().innerText(),
        /Disc/,
      );
      await p.locator(".device-group").first().click();
      await rows.first().locator(".entry").click();
      await p.waitForFunction(
        () => document.querySelector("audio").currentTime > 0.1,
      );
      await scan();
      assert.equal(await rows.count(), 1);
    } else {
      await p.keyboard.press("Enter");
      await btn("Try again").waitFor();
      assert.match(await p.locator(".device-panel p").innerText(), /denied/);
      // Use real origin-private directory and file handles without inspecting personal folders.
      await p.evaluate(async () => {
        const root = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle("Music", { create: true });
        const sub = await root.getDirectoryHandle("Disc", { create: true });
        const file = await sub.getFileHandle("Song.m4a", { create: true });
        const stream = await file.createWritable();
        await stream.write(await (await fetch("/sessions/2.m4a")).blob());
        await stream.close();
        sessionStorage.allow = "yes";
      });
      await btn("Try again").click();
      await btn("View Library").click();
      await rows.first().waitFor();
      await p.locator(".row .like").first().click();
    }
    await p.reload({ waitUntil: "domcontentloaded" });
    await btn("Library").click();
    await btn("Music").click();
    await rows.first().waitFor();
    assert.equal(await rows.count(), 1);
    if (!fallback) {
      await p.evaluate(async () => {
        const root = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle("Music");
        await (await root.getDirectoryHandle("Disc")).removeEntry("Song.m4a");
      });
      await scan();
      await p.locator(".unavailable").waitFor();
      await choose("Relink Song", "public/sessions/2.m4a");
      await btn("View Library").click();
      assert.equal(await p.locator(".unavailable").count(), 0);
      assert.equal(
        await p.locator(".row .like").getAttribute("aria-pressed"),
        "true",
      );
    }
    await p.evaluate(async () => {
      const file = new File(
        [await (await fetch("/sessions/1.m4a")).blob()],
        "Dropped.m4a",
        { type: "audio/mp4", lastModified: 100 },
      );
      const dt = new DataTransfer();
      dt.items.add(file);
      window.dispatchEvent(new DragEvent("drop", { dataTransfer: dt }));
    });
    await btn("View Library").click();
    assert.equal(await rows.count(), 2);
    await choose("Import", "public/sessions/0.m4a");
    await btn("View Library").click();
    assert.equal(await rows.count(), 3);
    await choose("Import", "public/sessions/0.m4a");
    await btn("View Library").click();
    assert.equal(await rows.count(), 3);
    if (!fallback) {
      await p.evaluate(async () => {
        const root = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle("Music");
        const file = await root.getFileHandle("Temporary.m4a", {
          create: true,
        });
        const stream = await file.createWritable();
        await stream.write(await (await fetch("/sessions/1.m4a")).blob());
        await stream.close();
      });
      await scan();
      assert.equal(await rows.count(), 4);
      await p.evaluate(async () => {
        const dir = await (
          await navigator.storage.getDirectory()
        ).getDirectoryHandle("Music");
        await dir.removeEntry("Temporary.m4a");
      });
      await scan();
      await btn("Remove Temporary").click();
      await p.locator(".unavailable").waitFor({ state: "detached" });
      assert.equal(await rows.count(), 3);
    }
    assert.deepEqual(errors, []);
    console.log(
      fallback
        ? "Mobile folder fallback passed"
        : "Linked folder and recovery passed",
    );
    await p.close();
  }
} finally {
  await browser.close();
  await server.close();
  await rm(folder, { recursive: true, force: true });
}
