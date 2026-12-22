import {
  useEffect,
  useLayoutEffect,
  useState,
  useRef,
  type PointerEvent,
  type CSSProperties,
} from "react";
import {
  Play,
  Pause,
  SkipForward,
  SkipBack,
  Shuffle,
  Repeat,
  Repeat1,
  Volume2,
  VolumeX,
  ListMusic,
  Maximize2,
  ChevronDown,
  Clapperboard,
  Airplay,
  Quote,
  Music2,
  Minimize2,
  ExternalLink,
  X,
  LoaderCircle,
} from "lucide-react";
import { type Music, tracks, clamp, time } from "./music";
import { Like, type Panel } from "./Panels";
function Range({
  label,
  value,
  max,
  change,
}: {
  label: string;
  value: number;
  max: number;
  change: (v: number) => void;
}) {
  const [preview, set] = useState<number | null>(null),
    last = useRef<number | null>(null);
  const seek = label === "Seek",
    v = preview ?? value;
  function finish() {
    if (last.current !== null) change(last.current);
    last.current = null;
    set(null);
  }
  return (
    <label
      className="range"
      style={{ "--at": (v / max) * 100 + "%" } as CSSProperties}
    >
      <span className="line">
        <i />
      </span>
      {seek && preview !== null && <output>{time(preview)}</output>}
      <input
        type="range"
        aria-label={label}
        aria-valuetext={seek ? time(v) : Math.round(v * 100) + "%"}
        value={v}
        max={max}
        step={seek ? 0.1 : 0.01}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          set(value);
        }}
        onPointerCancel={() => {
          set(null);
          last.current = null;
        }}
        onPointerUp={finish}
        onBlur={finish}
        onChange={(e) => {
          const n = +e.target.value;
          if (preview === null) change(n);
          else {
            last.current = n;
            set(n);
            if (!seek) change(n);
          }
        }}
      />
    </label>
  );
}
export function Player({
  m,
  open,
  expand,
  panel,
  set,
}: {
  m: Music;
  open: boolean;
  expand: (v: boolean) => void;
  panel: Panel;
  set: (v: Panel) => void;
}) {
  const [drag, progress] = useState<number | null>(null),
    [slide, offset] = useState(0),
    [full, screen] = useState(false);
  const [dock, dockAt] = useState<{ x: number; y: number } | null>(null);
  const wasOpen = useRef(false);
  const sheet = useRef<HTMLElement>(null!),
    close = useRef<HTMLButtonElement>(null!),
    opener = useRef<HTMLButtonElement>(null!),
    frame = useRef<HTMLDivElement>(null!);
  const g = useRef<{
    x: number;
    y: number;
    start: number;
    axis: string;
    left: number;
    top: number;
  } | null>(null);
  const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
  const p = drag ?? Number(open),
    pip = !open && m.video && m.playing,
    track = m.track;
  function dismiss() {
    if (full) fullscreen();
    expand(false);
  }
  function drawer(name: Panel) {
    expand(true);
    set(name);
  }
  function fullscreen() {
    if (!track.video) return;
    if (full) {
      screen(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    } else {
      m.show(true);
      expand(true);
      screen(true);
      sheet.current.requestFullscreen?.().catch(() => {});
    }
  }
  useEffect(() => {
    function sync() {
      screen(!!document.fullscreenElement);
    }
    document.addEventListener("fullscreenchange", sync);
    const reset = () => dockAt(null);
    window.addEventListener("resize", reset);
    return () => {
      document.removeEventListener("fullscreenchange", sync);
      window.removeEventListener("resize", reset);
    };
  }, []);
  useEffect(() => {
    if (full && !m.video) {
      screen(false);
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    }
  }, [m.video]);
  useLayoutEffect(() => {
    if (open) close.current.focus({ preventScroll: true });
    else if (wasOpen.current) opener.current.focus({ preventScroll: true });
    wasOpen.current = open;
  }, [open]);
  useEffect(() => {
    function keys(e: KeyboardEvent) {
      if (document.querySelector(".device-dialog[open]")) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      const el = e.target as HTMLElement;
      if (el.matches("input:not([type=range]),textarea,[contenteditable=true]"))
        return;
      const k = e.key.toLowerCase();
      if (panel !== null) {
        if (k === "escape") return;
        if (
          (k === "l" && panel === "lyrics") ||
          (k === "q" && panel === "queue")
        )
          set(null);
        else if (k === " " && ["lyrics", "queue"].includes(String(panel))) {
          e.preventDefault();
          m.toggle();
        }
        return;
      }
      if (open && k === "tab") {
        const ns = Array.from(
          sheet.current.querySelectorAll<HTMLElement>("button,input,a"),
        ).filter(
          (n) =>
            n.offsetWidth && !n.closest("[inert]") && !n.matches(":disabled"),
        );
        if (e.shiftKey && document.activeElement === ns[0]) {
          e.preventDefault();
          ns.at(-1)?.focus();
        } else if (!e.shiftKey && document.activeElement === ns.at(-1)) {
          e.preventDefault();
          ns[0]?.focus();
        }
        return;
      }
      if (k === "escape") {
        if (full) fullscreen();
        else if (open) dismiss();
        return;
      }
      if (k === " ") m.toggle();
      else if (k === "arrowleft" || k === "arrowright")
        m.jump(m.position + (k === "arrowleft" ? -5 : 5));
      else if (k === "arrowup" || k === "arrowdown")
        m.level(clamp(m.volume + (k === "arrowup" ? 0.05 : -0.05), 0, 1));
      else if (k === "m") m.mute();
      else if (k === "f") fullscreen();
      else if (k === "q" || k === "l") {
        if (full) fullscreen();
        drawer(k === "q" ? "queue" : "lyrics");
      } else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  function down(e: PointerEvent<HTMLElement>) {
    const el = e.target as HTMLElement;
    if (
      !e.isPrimary ||
      e.button !== 0 ||
      full ||
      el.closest("input,a,.range,button:not(.handle,.opener)")
    )
      return;
    const r = frame.current.getBoundingClientRect();
    g.current = {
      x: e.clientX,
      y: e.clientY,
      start: performance.now(),
      axis: pip && el.closest(".art") ? "pip" : "",
      left: r.left,
      top: r.top,
    };
  }
  function move(e: PointerEvent<HTMLElement>) {
    const a = g.current;
    if (!a) return;
    const dx = e.clientX - a.x,
      dy = e.clientY - a.y;
    if (
      Math.max(Math.abs(dx), Math.abs(dy)) < 6 &&
      !e.currentTarget.hasPointerCapture(e.pointerId)
    )
      return;
    if (!a.axis) a.axis = open && Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    e.currentTarget.setPointerCapture(e.pointerId);
    if (a.axis === "pip") {
      const box = frame.current;
      dockAt({
        x: clamp(a.left + dx, 6, innerWidth - box.offsetWidth - 6),
        y: clamp(a.top + dy, 6, innerHeight - box.offsetHeight - 8),
      });
    } else if (!reduced()) {
      if (a.axis === "x")
        offset(
          clamp(dx, -frame.current.offsetWidth, frame.current.offsetWidth),
        );
      else progress(clamp(Number(open) - dy / (innerHeight - 100), 0, 1));
    }
  }
  function clear() {
    g.current = null;
    progress(null);
    offset(0);
  }
  function up(e: PointerEvent<HTMLElement>) {
    const a = g.current;
    clear();
    if (!a) return;
    const dt = performance.now() - a.start;
    if (a.axis === "pip") {
      if (!e.currentTarget.hasPointerCapture(e.pointerId)) expand(true);
      return;
    }
    if (a.axis === "x") {
      const dx = e.clientX - a.x;
      if (
        Math.abs(dx) > Math.min(100, innerWidth * 0.22) ||
        (Math.abs(dx) > 35 && Math.abs(dx) / dt > 0.55)
      ) {
        const width = frame.current.offsetWidth;
        const strip = frame.current.querySelector<HTMLElement>(".strip")!;
        if (!reduced())
          strip.animate(
            [
              {
                transform:
                  "translateX(" + (dx + Math.sign(-dx) * width * 1.06) + "px)",
              },
              { transform: "translateX(0px)" },
            ],
            { duration: 360, easing: "cubic-bezier(.22,.9,.28,1)" },
          );
        m.step(dx > 0 ? -1 : 1);
      }
      return;
    }
    const d = (open ? 1 : -1) * (e.clientY - a.y);
    if (d > innerHeight * 0.24 || (d > 35 && d / dt > 0.55)) {
      if (open) dismiss();
      else expand(true);
    } else if (open && a.y - e.clientY > 80) drawer("lyrics");
  }
  const transport = (
    <div className="transport">
      <button
        aria-label="Shuffle queue"
        aria-pressed={m.random}
        onClick={m.randomize}
      >
        <Shuffle />
      </button>
      <button aria-label="Previous" onClick={() => m.step(-1)}>
        <SkipBack fill="currentColor" />
      </button>
      <button
        className="play"
        aria-label={m.playing ? "Pause" : "Play"}
        onClick={m.toggle}
      >
        {m.waiting ? (
          <LoaderCircle className="spin" />
        ) : m.playing ? (
          <Pause fill="currentColor" />
        ) : (
          <Play fill="currentColor" />
        )}
      </button>
      <button aria-label="Next" onClick={() => m.step(1)}>
        <SkipForward fill="currentColor" />
      </button>
      <button
        aria-label={["Repeat off", "Repeat all", "Repeat one"][m.repeat]}
        aria-pressed={m.repeat > 0}
        onClick={() => m.loop((m.repeat + 1) % 3)}
      >
        {m.repeat === 2 ? <Repeat1 /> : <Repeat />}
      </button>
    </div>
  );
  const timeline = (
    <div className="timeline">
      <span>{time(m.position)}</span>
      <Range label="Seek" value={m.position} max={m.length} change={m.jump} />
      <span>{time(m.length)}</span>
    </div>
  );
  const sound = (
    <div className="sound">
      <button aria-label={m.volume ? "Mute" : "Unmute"} onClick={m.mute}>
        {m.volume ? <Volume2 /> : <VolumeX />}
      </button>
      <Range label="Volume" value={m.volume} max={1} change={m.level} />
    </div>
  );
  const queue = (
    <button aria-label="Queue" onClick={() => drawer("queue")}>
      <ListMusic />
    </button>
  );
  return (
    <section
      ref={sheet}
      aria-label="Now Playing"
      role={open ? "dialog" : "region"}
      aria-modal={open || undefined}
      className={[
        "player",
        open ? "open" : "",
        drag !== null || slide ? "drag" : "",
        m.video ? "video" : "",
        full ? "cinema" : "",
        pip ? "pip" : "",
        m.playing ? "playing" : "",
      ].join(" ")}
      style={
        {
          "--p": p,
          "--elapsed": (m.position / m.length) * 100 + "%",
          "--slide": slide + "px",
        } as CSSProperties
      }
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={clear}
    >
      <div className="surface" />
      <div
        className="mini"
        inert={open}
        aria-hidden={open}
        onClick={(e) => {
          if (!(e.target as HTMLElement).closest("button,input,.range"))
            expand(true);
        }}
      >
        <div className="meta">
          <button
            ref={opener}
            className="opener"
            aria-label="Open Now Playing"
            onClick={() => expand(true)}
          >
            <b>{track.title}</b>
            <small>{track.artist}</small>
          </button>
          <Like m={m} n={m.id} />
        </div>
        <div className="center">
          {transport}
          {timeline}
        </div>
        <div className="tools">
          {sound}
          {queue}
          <button aria-label="Expand player" onClick={() => expand(true)}>
            <Maximize2 />
          </button>
        </div>
      </div>
      <div className="full" inert={!open} aria-hidden={!open}>
        <div className="top">
          <button
            ref={close}
            className="handle"
            aria-label={full ? "Exit fullscreen" : "Collapse player"}
            onClick={() => (full ? fullscreen() : dismiss())}
          >
            {full ? <Minimize2 /> : <ChevronDown />}
          </button>
          <b>Now Playing</b>
          {track.video ? (
            <button aria-label="Fullscreen video" onClick={fullscreen}>
              <Maximize2 />
            </button>
          ) : (
            queue
          )}
        </div>
        <div className="details">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="truncate">{track.title}</h2>
              <small>{track.artist}</small>
            </div>
            {track.link && (
              <a
                aria-label="Open in Apple Music"
                target="_blank"
                rel="noreferrer"
                href={track.link}
              >
                <ExternalLink size={18} />
              </a>
            )}
          </div>
          {timeline}
          {transport}
          {sound}
          <div className="actions">
            <button
              aria-label={m.video ? "Audio mode" : "Video mode"}
              disabled={!track.video}
              aria-pressed={m.video}
              onClick={() => m.show(!m.video)}
            >
              {m.video ? <Music2 /> : <Clapperboard />}
              <small>{m.video ? "Audio" : "Video"}</small>
            </button>
            <button aria-label="Lyrics" onClick={() => drawer("lyrics")}>
              <Quote />
              <small>Lyrics</small>
            </button>
            {queue}
            <Like m={m} n={m.id} />
            <button
              aria-label="Playback settings"
              onClick={() => drawer("settings")}
            >
              <Airplay />
              <small>{m.speed !== 1 ? m.speed + "x" : "Output"}</small>
            </button>
          </div>
        </div>
      </div>
      <div
        className="art"
        ref={frame}
        style={pip && dock ? { left: dock.x, top: dock.y } : undefined}
      >
        <div className="strip">
          {[-1, 1].map((dir) => (
            <img
              draggable={false}
              className={dir < 0 ? "prev" : "next"}
              key={dir}
              src={tracks[m.adjacent(dir)].cover}
              alt=""
            />
          ))}
          <div className="record">
            <img draggable={false} src={track.cover} alt="" key={m.id} />
            <audio ref={m.audio} preload="none" {...m.events(false)} />
            <video
              ref={m.film}
              src={tracks[18].video}
              playsInline
              preload="metadata"
              aria-label={track.title}
              {...m.events(true)}
            />
          </div>
        </div>
        {pip && (
          <button
            className="undock"
            aria-label="Hide mini video"
            onClick={() => m.show(false)}
          >
            <X size={18} />
          </button>
        )}
      </div>
      {m.error && (
        <button
          className="error"
          onClick={() => {
            if (track.local) {
              dismiss();
              m.step(1);
            } else m.start(m.id);
          }}
        >
          {track.local
            ? "Unavailable · Skip track"
            : "Preview unavailable · Retry"}
        </button>
      )}
    </section>
  );
}
