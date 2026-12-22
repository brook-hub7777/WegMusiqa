import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  FolderPlus,
  RefreshCw,
  FilePlus2,
  Music2,
  Clapperboard,
  X,
  ChevronRight,
  ArrowLeft,
  Folder,
  Check,
  Link2,
  Trash2,
  HardDrive,
  Plus,
  Settings2,
} from "lucide-react";
import {
  localMediaScanner,
  type Progress,
  type ScanRequest,
} from "./services/localMediaScanner";
import { stored, tracks, type Music } from "./music";
import { Mark, Empty } from "./Panels";
import "./device.css";
const deviceWide = localMediaScanner.deviceWide;

type Choice = "new" | "skipped" | "granted" | "denied";
type Screen = "intro" | "settings" | "busy" | "result" | "problem" | null;
const initial: Progress = {
  phase: "finding",
  processed: 0,
  audio: 0,
  video: 0,
  skipped: 0,
};
export function useDevice(
  m: Music,
  showLibrary: (video: boolean) => void,
  inactive: boolean,
) {
  const [choice, remember] = stored<Choice>("media.access", "new");
  const [screen, set] = useState<Screen>(
    choice === "new" || choice === "denied" ? "intro" : null,
  );
  const [progress, report] = useState(initial),
    [message, notify] = useState(""),
    [over, drag] = useState(false);
  const current = useRef(m),
    pending = useRef<AbortController | null>(null),
    last = useRef<ScanRequest>({ action: "folder" });
  current.current = m;
  const generation = useRef(0);
  useEffect(() => {
    const at = generation.current;
    localMediaScanner
      .restore()
      .then((rows) => {
        if (generation.current === at) current.current.syncLocal(rows);
      })
      .catch(() =>
        notify(
          "Local storage is unavailable. Check this browser’s site storage settings.",
        ),
      );
    return () => {
      generation.current++;
      pending.current?.abort();
    };
  }, []);
  function close() {
    if (pending.current) {
      pending.current.abort();
      return;
    }
    if (choice === "new" || choice === "denied") remember("skipped");
    set(null);
    notify("");
    requestAnimationFrame(() => {
      if (document.activeElement === document.body)
        document
          .querySelector<HTMLButtonElement>("nav [aria-current]")
          ?.focus();
    });
  }
  function settings() {
    notify("");
    set("settings");
  }
  async function run(request: ScanRequest) {
    if (pending.current) return;
    last.current = request;
    const task = new AbortController();
    pending.current = task;
    generation.current++;
    let status = initial;
    report(initial);
    notify("");
    set("busy");
    try {
      const result = await localMediaScanner.scan(
        request,
        (p) => {
          status = p;
          report(p);
        },
        task.signal,
      );
      current.current.syncLocal(result);
      remember("granted");
      const missing = result.filter((t) => t.unavailable).length;
      const count = status.audio + status.video;
      notify(
        [
          count ? "Library updated." : "No supported files found.",
          missing
            ? missing + " unavailable. Relink them or add the folder again."
            : "",
          status.skipped ? status.skipped + " could not be read." : "",
        ]
          .filter(Boolean)
          .join(" "),
      );
      last.current = { action: "folder" };
      showLibrary(!status.audio && !!status.video);
      set("result");
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      const canceled = task.signal.aborted || name === "AbortError";
      const denied = name === "NotAllowedError" || name === "SecurityError";
      if (denied) remember("denied");
      if (!canceled)
        try {
          current.current.syncLocal(await localMediaScanner.restore());
        } catch {}
      notify(
        canceled
          ? "Selection canceled. Your library is unchanged."
          : denied
            ? deviceWide
              ? "Access was denied. Allow Music and audio or Photos and videos in Android app permissions, or import individual files."
              : "Access was denied. Choose a folder you can read or import individual files."
            : name === "QuotaExceededError"
              ? "This browser is out of storage. Free some space or choose fewer files."
              : e instanceof Error
                ? e.message
                : "Could not read the selected media.",
      );
      set("problem");
    } finally {
      pending.current = null;
    }
  }
  async function remove(id: number) {
    if (pending.current) return;
    try {
      current.current.syncLocal(await localMediaScanner.remove(id));
    } catch {
      notify("Unable to update browser storage. Please try again.");
      set("problem");
    }
  }
  useEffect(() => {
    function move(e: DragEvent) {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      if (!inactive && !pending.current) drag(true);
    }
    function leave(e: DragEvent) {
      if (!e.relatedTarget) drag(false);
    }
    function drop(e: DragEvent) {
      if (!e.dataTransfer?.types.includes("Files")) return;
      e.preventDefault();
      drag(false);
      if (!inactive && !pending.current)
        void run({ action: "files", files: Array.from(e.dataTransfer.files) });
    }
    window.addEventListener("dragover", move);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragover", move);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  });
  return {
    choice,
    screen,
    settings,
    run,
    remove,
    progress,
    message,
    over,
    close,
    retry: () => run(last.current),
  };
}
type Device = ReturnType<typeof useDevice>;
export function DeviceTools({ device }: { device: Device }) {
  return (
    <div className="device-tools">
      <button className="gold" onClick={() => device.run({ action: "files" })}>
        <Plus size={18} /> Import
      </button>
      <button
        className="glass"
        onClick={() => device.run({ action: "folder" })}
      >
        <FolderPlus size={18} /> Add Folder
      </button>
      <button
        aria-label="Library settings"
        title="Library settings"
        onClick={device.settings}
      >
        <Settings2 size={21} />
      </button>
    </div>
  );
}
export function DeviceDialog({ device: d }: { device: Device }) {
  const ref = useRef<HTMLDialogElement>(null!);
  const p = d.progress,
    count = p.audio + p.video,
    screen = d.screen;
  useLayoutEffect(() => {
    const modal = ref.current;
    if (!screen) {
      modal.close();
      return;
    }
    if (!modal.open) modal.showModal();
    modal.querySelector("button")?.focus({ preventScroll: true });
  }, [screen]);
  const intro = screen === "intro",
    problem = screen === "problem",
    busy = screen === "busy",
    result = screen === "result";
  return (
    <>
      {d.over && (
        <div className="drop-zone">
          <FilePlus2 />
          Drop audio or video to import
        </div>
      )}
      <dialog
        className="device-dialog popup"
        ref={ref}
        aria-labelledby="device-title"
        onCancel={(e) => {
          e.preventDefault();
          d.close();
        }}
        onKeyDown={(e) => {
          if (e.key !== "Tab") return;
          const buttons = Array.from(ref.current.querySelectorAll("button"));
          if (e.shiftKey && document.activeElement === buttons[0]) {
            e.preventDefault();
            buttons.at(-1)?.focus();
          } else if (!e.shiftKey && document.activeElement === buttons.at(-1)) {
            e.preventDefault();
            buttons[0]?.focus();
          }
        }}
      >
        {screen && (
          <div className="panel device-panel" key={screen}>
            {screen === "settings" ? (
              <>
                <div className="flex items-center justify-between">
                  <h2 id="device-title">Library settings</h2>
                  <button aria-label="Close settings" onClick={d.close}>
                    <X />
                  </button>
                </div>
                <button
                  className="action"
                  onClick={() => d.run({ action: "rescan" })}
                >
                  <RefreshCw />
                  Rescan Library
                </button>
                <button
                  className="action"
                  onClick={() => d.run({ action: "folder" })}
                >
                  <FolderPlus />
                  Add Folder
                </button>
                <button
                  className="action"
                  onClick={() => d.run({ action: "files" })}
                >
                  <FilePlus2 />
                  Import files
                </button>
                <p>
                  {deviceWide
                    ? "Rescan checks music and videos allowed by Android, plus linked folders. Manage access in Android Settings under Apps → WegMusiqa → Permissions."
                    : "Rescan checks linked folders and saved copies. If your browser uses copies, choose Add Folder again to refresh them."}{" "}
                  Removing an item leaves the original file on your device.
                </p>
              </>
            ) : busy || result ? (
              <div className="device-center">
                <div className={"scan-symbol " + (busy ? "running" : "done")}>
                  {result ? (
                    <Check />
                  ) : p.processed % 2 ? (
                    <Clapperboard />
                  ) : (
                    <Music2 />
                  )}
                </div>
                <h2 id="device-title">
                  {result
                    ? "Scan complete"
                    : p.phase === "finding"
                      ? "Finding media…"
                      : "Reading media…"}
                </h2>
                <div className="counts" aria-live="polite">
                  <span>
                    <Music2 />
                    {p.audio} audio
                  </span>
                  <span>
                    <Clapperboard />
                    {p.video} video
                  </span>
                </div>
                {busy && (
                  <progress
                    aria-label="Scan progress"
                    value={p.phase === "finding" ? undefined : p.processed}
                    max={count || 1}
                  />
                )}
                {result && <p role="status">{d.message}</p>}
                <button className={busy ? "glass" : "gold"} onClick={d.close}>
                  {busy ? "Cancel" : "View Library"}
                </button>
              </div>
            ) : (
              <div className="device-center">
                <div className="device-emblem">
                  <Mark />
                </div>
                <h4>WegMusiqa</h4>
                <h2 id="device-title">
                  {problem ? "Let’s try again" : "Bring your music with you"}
                </h2>
                <p role="status">
                  {d.message ||
                    (d.choice === "denied"
                      ? "Media access was denied. Try again or choose individual files."
                      : deviceWide
                        ? "Allow Android to share your music and videos with WegMusiqa. We scan the media you allow and keep your library on this device. You can also pick individual files."
                        : "Choose a folder to find your songs and videos. WegMusiqa reads only what you select and keeps your library on this device.")}
                </p>
                <button
                  className="gold"
                  onClick={() =>
                    problem
                      ? d.retry()
                      : d.run({ action: deviceWide ? "rescan" : "folder" })
                  }
                >
                  <HardDrive size={19} />
                  {problem ? "Try again" : "Grant Storage Access"}
                </button>
                <button
                  className="glass"
                  onClick={() => d.run({ action: "files" })}
                >
                  <FilePlus2 size={18} />
                  Import individual files
                </button>
                <button className="skip" onClick={d.close}>
                  {intro || d.choice === "new" || d.choice === "denied"
                    ? "Skip for now (use demo library)"
                    : "Back to library"}
                </button>
              </div>
            )}
          </div>
        )}
      </dialog>
    </>
  );
}
export function Unavailable({ n, device }: { n: number; device: Device }) {
  const t = tracks[n];
  return (
    <div className="row unavailable">
      <div className="entry">
        <img src={t.cover} alt="" />
        <span>
          <b>{t.title}</b>
          <small>Unavailable</small>
        </span>
      </div>
      <button
        aria-label={"Relink " + t.title}
        title="Relink file"
        onClick={() => device.run({ action: "files", replace: n })}
      >
        <Link2 size={18} />
        Relink
      </button>
      <button
        aria-label={"Remove " + t.title}
        title="Remove from library"
        onClick={() => device.remove(n)}
      >
        <Trash2 size={19} />
      </button>
    </div>
  );
}
export function DeviceBrowser({
  mode,
  ids,
  rows,
}: {
  mode: "Music" | "Videos" | "Folders";
  ids: number[];
  rows: (ids: number[]) => ReactNode;
}) {
  const [view, select] = useState("Songs"),
    [path, enter] = useState<string[]>([]);
  const filtered = ids.filter(
    (n) =>
      mode === "Folders" ||
      tracks[n].local!.kind === (mode === "Music" ? "audio" : "video"),
  );
  const group =
    mode === "Folders" ? "Folders" : mode === "Videos" ? "Songs" : view;
  const folders = new Map<string, number[]>(),
    visible: number[] = [];
  for (const n of filtered) {
    const track = tracks[n];
    const dirs =
      group === "Folders"
        ? track.local!.path.split("/").slice(0, -1)
        : group === "Albums"
          ? [track.album]
          : group === "Artists"
            ? [track.artist]
            : [];
    if (!path.every((part, i) => dirs[i] === part)) continue;
    const next = dirs[path.length];
    if (!next) visible.push(n);
    else {
      if (!folders.has(next)) folders.set(next, []);
      folders.get(next)!.push(n);
    }
  }
  const count =
    visible.length +
    [...folders.values()].reduce((total, files) => total + files.length, 0);
  return (
    <>
      {mode === "Music" && (
        <div className="music-views">
          {["Songs", "Albums", "Artists", "Folders"].map((s) => (
            <button
              key={s}
              aria-pressed={view === s}
              onClick={() => {
                select(s);
                enter([]);
              }}
            >
              {s}
            </button>
          ))}
        </div>
      )}
      <div className="heading">
        <h2 className="truncate">
          {path.length > 0 && (
            <button
              aria-label="Go up one level"
              onClick={() => enter(path.slice(0, -1))}
            >
              <ArrowLeft size={20} />
            </button>
          )}
          {path.at(-1) ??
            (mode === "Music"
              ? "Local " + view.toLowerCase()
              : mode === "Videos"
                ? "Local videos"
                : "Folders")}
        </h2>
        <small>
          {count} {count === 1 ? "file" : "files"}
        </small>
      </div>
      {!filtered.length && (
        <Empty>
          Choose Add Folder or Import to find local{" "}
          {mode === "Music" ? "songs" : mode === "Videos" ? "videos" : "media"}.
        </Empty>
      )}
      {[...folders]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, items]) => (
          <button
            key={name}
            className="device-group"
            onClick={() => enter([...path, name])}
          >
            {group === "Folders" ? (
              <Folder />
            ) : (
              <img src={tracks[items[0]].cover} alt="" />
            )}
            <b className="truncate">{name}</b>
            <small>{items.length}</small>
            <ChevronRight size={18} />
          </button>
        ))}
      {visible.length > 0 && rows(visible)}
    </>
  );
}
