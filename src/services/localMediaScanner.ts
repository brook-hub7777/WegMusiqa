import { openDB, type DBSchema } from "idb";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { mediaKind, readTags, type Tags, type Kind } from "./mediaTags";

export interface DeviceTrack extends Omit<Tags, "cover"> {
  id: number;
  path: string;
  kind: Kind;
  url: string;
  cover: string;
  unavailable: boolean;
}
export interface Progress {
  audio: number;
  video: number;
  processed: number;
  skipped: number;
  phase: "finding" | "reading";
}
export type ScanRequest =
  | { action: "folder" | "rescan" }
  | { action: "files"; files?: File[]; replace?: number };
export interface LocalMediaScanner {
  deviceWide?: boolean;
  restore(): Promise<DeviceTrack[]>;
  scan(
    request: ScanRequest,
    report: (progress: Progress) => void,
    signal: AbortSignal,
  ): Promise<DeviceTrack[]>;
  remove(id: number): Promise<DeviceTrack[]>;
}
export const localIdBase = 10000;
type Directory = FileSystemDirectoryHandle & {
  values(): AsyncIterableIterator<
    FileSystemDirectoryHandle | FileSystemFileHandle
  >;
  queryPermission(): Promise<PermissionState>;
  requestPermission(): Promise<PermissionState>;
};
type Source = {
  path: string;
  root?: string;
  handle?: FileSystemFileHandle;
  file?: File;
};
interface Row extends Tags, Source {
  key?: number;
  kind: Kind;
  size: number;
  modified: number;
  missing: boolean;
}
interface LibraryDB extends DBSchema {
  media: { key: number; value: Row; indexes: { path: string } };
  roots: { key: string; value: Directory };
}
function connect() {
  return openDB<LibraryDB>("weg-device-media", 1, {
    upgrade(db) {
      const rows = db.createObjectStore("media", {
        keyPath: "key",
        autoIncrement: true,
      });
      rows.createIndex("path", "path", { unique: true });
      db.createObjectStore("roots");
    },
  });
}
function selectFiles(folder: boolean, single = false): Promise<File[]> {
  return new Promise((resolve, reject) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept =
      "audio/*,video/*,.mp3,.m4a,.wav,.flac,.ogg,.aac,.mp4,.webm,.mkv,.mov";
    input.multiple = !single;
    if (folder && "webkitdirectory" in input) input.webkitdirectory = true;
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.oncancel = () =>
      reject(new DOMException("Selection canceled", "AbortError"));
    input.click();
  });
}
async function folderPicker() {
  const browser = window as Window & {
    showDirectoryPicker?: (options: { mode: "read" }) => Promise<Directory>;
  };
  if (browser.showDirectoryPicker) {
    try {
      return await browser.showDirectoryPicker({ mode: "read" });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "NotSupportedError"))
        throw e;
    }
  }
  return selectFiles(true);
}
async function* walk(
  dir: Directory,
  root: string,
  signal: AbortSignal,
  path = root,
): AsyncGenerator<Source> {
  for await (const entry of dir.values()) {
    signal.throwIfAborted();
    const child = path + "/" + entry.name;
    if (entry.kind === "directory")
      yield* walk(entry as Directory, root, signal, child);
    else if (mediaKind(entry.name)) yield { handle: entry, path: child, root };
  }
}
async function fileFor(source: Source) {
  const f = source.handle ? await source.handle.getFile() : source.file;
  if (!f) throw new DOMException("Source unavailable", "NotFoundError");
  return f;
}
const signature = (path: string, f: File) =>
  JSON.stringify([path, f.size, f.lastModified]);
const version = (row: Row) =>
  JSON.stringify([row.path, row.size, row.modified]);

class BrowserScanner implements LocalMediaScanner {
  private database?: ReturnType<typeof connect>;
  private get db() {
    return (this.database ??= connect());
  }
  private urls = new Map<
    number,
    { version: string; url: string; cover: string }
  >();
  private release(key: number) {
    const cached = this.urls.get(key);
    if (!cached) return;
    for (const url of [cached.url, cached.cover])
      if (url.startsWith("blob:")) URL.revokeObjectURL(url);
    this.urls.delete(key);
  }
  async restore() {
    const db = await this.db;
    const rows = await db.getAll("media");
    const result: DeviceTrack[] = [];
    for (const row of rows) {
      const { key, path, title, artist, album, duration, kind } = row;
      if (key === undefined) continue;
      let file: File | undefined;
      if (!row.missing)
        try {
          const source = await fileFor(row);
          if (signature(path, source) === version(row)) file = source;
        } catch {
          /* Stored handles can lose permission between visits. */
        }
      let cached = this.urls.get(key);
      if (
        !cached ||
        cached.version !== version(row) ||
        Boolean(file) !== Boolean(cached.url)
      ) {
        this.release(key);
        cached = {
          version: version(row),
          url: file ? URL.createObjectURL(file) : "",
          cover: row.cover ? URL.createObjectURL(row.cover) : "/masinko.svg",
        };
        this.urls.set(key, cached);
      }
      result.push({
        id: localIdBase + key,
        path,
        title,
        artist,
        album,
        duration,
        kind,
        url: cached.url,
        cover: cached.cover,
        unavailable: !file,
      });
    }
    return result;
  }
  async remove(id: number) {
    const key = id - localIdBase;
    await (await this.db).delete("media", key);
    this.release(key);
    return this.restore();
  }
  async scan(
    request: ScanRequest,
    report: (p: Progress) => void,
    signal: AbortSignal,
  ) {
    // Start pickers inside the user's click, before opening IndexedDB.
    const chosen =
      request.action === "folder"
        ? await folderPicker()
        : request.action === "files"
          ? (request.files ??
            (await selectFiles(false, request.replace !== undefined)))
          : undefined;
    signal.throwIfAborted();
    const db = await this.db;
    const rows = await db.getAll("media");
    const existing = new Map(rows.map((r) => [r.path, r]));
    const replacing =
      request.action === "files" && request.replace !== undefined
        ? rows.find((r) => r.key === request.replace! - localIdBase)
        : undefined;
    const progress: Progress = {
      audio: 0,
      video: 0,
      processed: 0,
      skipped: 0,
      phase: "finding",
    };
    const sources = new Map<string, Source>(),
      scanned = new Set<string>(),
      roots = new Map<string, Directory>();
    const publish = () => report({ ...progress });
    const add = (source: Source) => {
      const kind = mediaKind(source.path);
      if (!kind || sources.has(source.path)) return;
      sources.set(source.path, source);
      progress[kind]++;
      publish();
    };
    async function collect(dir: Directory, root: string) {
      for await (const source of walk(dir, root, signal)) add(source);
      scanned.add(root);
      roots.set(root, dir);
    }
    if (Array.isArray(chosen)) {
      if (!chosen.length)
        throw new DOMException("Selection canceled", "AbortError");
      for (const file of chosen) {
        let path = file.webkitRelativePath || file.name;
        // A standalone file picker hides parent directories. Keep different
        // versions with a shared basename while ignoring exact repeats.
        if (!file.webkitRelativePath && !replacing) {
          for (let suffix = 2; ; suffix++) {
            const saved = existing.get(path),
              pending = sources.get(path)?.file;
            if (!saved && !pending) break;
            const fingerprint = signature(path, file);
            if (
              (saved && version(saved) === fingerprint) ||
              (pending && signature(path, pending) === fingerprint)
            )
              break;
            path = file.name.replace(/(\.[^.]+)$/, " (" + suffix + ")$1");
          }
        }
        const root = file.webkitRelativePath ? path.split("/")[0] : undefined;
        if (root) scanned.add(root);
        add({ path, root, file });
      }
    } else if (chosen) {
      let root = chosen.name;
      const names = await db.getAllKeys("roots");
      for (let i = 2; names.includes(root); i++) {
        const prior = await db.get("roots", root);
        if (prior && (await chosen.isSameEntry(prior))) break;
        root = chosen.name + " (" + i + ")";
      }
      await collect(chosen, root);
    } else {
      const names = await db.getAllKeys("roots");
      for (const root of names) {
        const dir = await db.get("roots", root);
        if (!dir) continue;
        try {
          if (
            (await dir.queryPermission()) !== "granted" &&
            (await dir.requestPermission()) !== "granted"
          )
            throw new DOMException("Folder access denied", "NotAllowedError");
          await collect(dir, root);
        } catch (e) {
          if (signal.aborted) throw e;
          if (e instanceof DOMException && e.name === "NotFoundError") {
            scanned.add(root);
            continue;
          }
          throw e;
        }
      }
      for (const row of rows)
        if ((!row.root || !names.includes(row.root)) && !row.missing) add(row);
    }
    if (replacing) {
      const source = sources.values().next().value;
      if (!source || mediaKind(source.path) !== replacing.kind)
        throw Error(
          "Choose a supported " + replacing.kind + " file to relink this item.",
        );
      const conflict = existing.get(source.path);
      if (conflict && conflict.key !== replacing.key)
        throw Error("That file is already in your library.");
    }
    if (chosen && !sources.size && !scanned.size)
      throw Error(
        "No supported audio or video files found. Choose another folder or files.",
      );
    progress.phase = "reading";
    publish();
    const changes: Row[] = [];
    for (const source of sources.values()) {
      signal.throwIfAborted();
      const previous = replacing ?? existing.get(source.path);
      try {
        const file = await fileFor(source);
        const kind = mediaKind(source.path)!;
        const unchanged =
          previous && signature(source.path, file) === version(previous);
        if (
          !unchanged ||
          previous?.missing ||
          replacing ||
          (source.handle && chosen)
        ) {
          const tags = unchanged ? previous : await readTags(file, kind);
          changes.push({
            key: previous?.key,
            path: source.path,
            root: source.root,
            handle: source.handle,
            file: source.handle ? undefined : file,
            kind,
            size: file.size,
            modified: file.lastModified,
            missing: false,
            title: tags.title,
            album: tags.album,
            artist: tags.artist,
            cover: tags.cover,
            duration: tags.duration,
          });
        }
      } catch {
        progress.skipped++;
        if (previous) changes.push({ ...previous, missing: true });
      }
      progress.processed++;
      publish();
      // Cached reads can otherwise monopolize the event loop on large rescans.
      if (progress.processed % 50 === 0)
        await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
    for (const row of rows)
      if (
        row.root &&
        scanned.has(row.root) &&
        !sources.has(row.path) &&
        !row.missing
      )
        changes.push({ ...row, missing: true });
    signal.throwIfAborted();
    // Publish a complete snapshot. Cancellation or quota errors never commit a partial scan.
    const tx = db.transaction(["media", "roots"], "readwrite");
    const writes: Promise<unknown>[] = [];
    for (const [root, dir] of roots)
      writes.push(tx.objectStore("roots").put(dir, root));
    for (const row of changes) {
      if (row.key === undefined) delete row.key;
      writes.push(tx.objectStore("media").put(row));
    }
    await Promise.all([...writes, tx.done]);
    // Keep the playing element's URL alive on an unchanged folder import.
    // restore() refreshes URLs for changed signatures and availability.
    if (replacing?.key !== undefined) this.release(replacing.key);
    return this.restore();
  }
}

// The native plugin owns MediaStore queries and resolves content URIs into playable WebView URLs.
// Stable IDs must be >= localIdBase. Imported files and artwork stay on the device.
export interface MediaStorePlugin {
  requestMediaPermissions(): Promise<{
    granted: boolean;
    audio: boolean;
    video: boolean;
    selected: boolean;
  }>;
  listMedia(): Promise<{ tracks: DeviceTrack[] }>;
  scanMedia(options: {
    request: ScanRequest["action"];
    replace?: number;
  }): Promise<{ tracks: DeviceTrack[] }>;
  removeMedia(options: { id: number }): Promise<{ tracks: DeviceTrack[] }>;
  addListener(
    event: "scanProgress",
    callback: (p: Progress) => void,
  ): Promise<{ remove(): Promise<void> }>;
  cancelScan(): Promise<void>;
}
export function androidScanner(plugin: MediaStorePlugin): LocalMediaScanner {
  return {
    deviceWide: true,
    restore: async () => (await plugin.listMedia()).tracks,
    remove: async (id) => (await plugin.removeMedia({ id })).tracks,
    async scan(req, report, signal) {
      // System document selections carry their own grants, even if broad access is denied.
      if (
        req.action === "rescan" &&
        !(await plugin.requestMediaPermissions()).granted
      )
        throw new DOMException("Media access denied", "NotAllowedError");
      const listener = await plugin.addListener("scanProgress", report);
      const cancel = () => void plugin.cancelScan();
      signal.addEventListener("abort", cancel);
      try {
        signal.throwIfAborted();
        const result = await plugin.scanMedia({
          request: req.action,
          replace: req.action === "files" ? req.replace : undefined,
        });
        signal.throwIfAborted();
        return result.tracks;
      } catch (error) {
        const code = (error as { code?: string }).code;
        if (code === "CANCELED")
          throw new DOMException("Selection canceled", "AbortError");
        if (code === "DENIED")
          throw new DOMException("Media access denied", "NotAllowedError");
        throw error;
      } finally {
        signal.removeEventListener("abort", cancel);
        await listener.remove();
      }
    },
  };
}
export const localMediaScanner: LocalMediaScanner =
  Capacitor.getPlatform() === "android"
    ? androidScanner(registerPlugin<MediaStorePlugin>("WegMedia"))
    : new BrowserScanner();
