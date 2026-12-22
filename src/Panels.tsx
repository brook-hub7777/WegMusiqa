import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  X,
  GripVertical,
  Ellipsis,
  Airplay,
  Check,
  Clock,
  Monitor,
  Speaker,
  Headphones,
  Plus,
  Play,
  ListPlus,
  ExternalLink,
  Heart,
  Disc3,
  ChevronLeft,
} from "lucide-react";
import { type Music, tracks, clamp, time } from "./music";
export type Panel =
  "lyrics" | "queue" | "settings" | "playlist" | number | null;
export function Mark() {
  return <img className="mark" src="/masinko.svg" alt="" />;
}
export function Empty({ children }: { children: ReactNode }) {
  return (
    <div className="empty">
      <Mark />
      {children}
    </div>
  );
}
export function Like({ m, n }: { m: Music; n: number }) {
  const liked = m.favorites.includes(n);
  return (
    <button
      className="like"
      aria-label={liked ? "Remove from favorites" : "Add to favorites"}
      aria-pressed={liked}
      onClick={() => m.heart(n)}
    >
      <Heart size={20} fill={liked ? "currentColor" : "none"} />
    </button>
  );
}
function Lyrics({ m }: { m: Music }) {
  const lines = m.track.lyrics,
    active = lines?.reduce((a, l, i) => (l.at <= m.position ? i : a), 0) ?? -1;
  const [manual, set] = useState(false),
    scroll = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!manual || !scroll.current) return;
    const el = scroll.current;
    let t = setTimeout(() => set(false), 5000);
    function delay() {
      clearTimeout(t);
      t = setTimeout(() => set(false), 5000);
    }
    el.addEventListener("scroll", delay);
    return () => {
      clearTimeout(t);
      el.removeEventListener("scroll", delay);
    };
  }, [manual]);
  useEffect(() => {
    if (!manual && lines) {
      const box = scroll.current!,
        line = box.children[Math.max(active, 0)] as HTMLElement;
      box.scrollTo({
        top: line.offsetTop - box.clientHeight / 2 + line.clientHeight / 2,
        behavior: matchMedia("(prefers-reduced-motion:reduce)").matches
          ? "instant"
          : "smooth",
      });
    }
  }, [manual, active, lines]);
  if (!lines)
    return (
      <Empty>
        Synced lyrics are available for Weg Sessions.
        <button className="gold" onClick={() => m.start(18, [18, 19, 20])}>
          Play Golden Hour
        </button>
      </Empty>
    );
  return (
    <>
      <div
        className="lines"
        ref={scroll}
        onWheel={() => set(true)}
        onTouchMove={() => set(true)}
        onPointerDown={() => set(true)}
        onKeyDown={(e) => {
          if (e.key === "Tab") set(true);
        }}
      >
        {lines.map((l, i) => (
          <button
            key={l.at}
            aria-current={active === i ? "true" : undefined}
            aria-label={time(l.at) + " " + l.text}
            onClick={() => {
              m.jump(l.at);
              set(false);
            }}
          >
            {l.text}
          </button>
        ))}
      </div>
      {manual && (
        <button className="follow" onClick={() => set(false)}>
          Follow lyrics
        </button>
      )}
    </>
  );
}
function Queue({ m }: { m: Music }) {
  const [more, menu] = useState(-1),
    [drag, set] = useState<{ from: number; to: number; dy: number } | null>(
      null,
    );
  const origin = useRef(0),
    list = useRef<HTMLDivElement>(null);
  function reorder(from: number, to: number) {
    const a = m.upcoming.slice();
    a.splice(to, 0, ...a.splice(from, 1));
    m.update(a);
  }
  return (
    <div className="queue scroll" ref={list}>
      <h3>Playing Next</h3>
      {!m.upcoming.length && <Empty>Nothing queued</Empty>}
      {m.upcoming.map((n, i) => {
        const t = tracks[n],
          shift = !drag
            ? 0
            : i === drag.from
              ? drag.dy
              : i > drag.from && i <= drag.to
                ? -64
                : i < drag.from && i >= drag.to
                  ? 64
                  : 0;
        return (
          <div
            key={n}
            className={"queue-item " + (drag?.from === i ? "lift" : "")}
            style={{ transform: "translateY(" + shift + "px)" }}
          >
            <div className="flex items-center h-16">
              <button
                className="grip"
                aria-label={"Reorder " + t.title + " with arrow keys"}
                onKeyDown={(e) => {
                  if (["ArrowUp", "ArrowDown"].includes(e.key)) {
                    e.preventDefault();
                    reorder(
                      i,
                      clamp(
                        i + (e.key === "ArrowDown" ? 1 : -1),
                        0,
                        m.upcoming.length - 1,
                      ),
                    );
                  }
                }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  menu(-1);
                  origin.current = e.clientY + list.current!.scrollTop;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  set({ from: i, to: i, dy: 0 });
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  const box = list.current!,
                    r = box.getBoundingClientRect();
                  box.scrollTop +=
                    e.clientY > r.bottom - 42
                      ? 10
                      : e.clientY < r.top + 42
                        ? -10
                        : 0;
                  const dy = e.clientY + box.scrollTop - origin.current;
                  set({
                    from: i,
                    to: clamp(
                      i + Math.round(dy / 64),
                      0,
                      m.upcoming.length - 1,
                    ),
                    dy,
                  });
                }}
                onPointerCancel={() => set(null)}
                onPointerUp={() => {
                  if (drag) reorder(i, drag.to);
                  set(null);
                }}
              >
                <GripVertical size={19} />
              </button>
              <button className="entry" onClick={() => m.start(n)}>
                <img src={t.cover} alt="" />
                <span>
                  <b>{t.title}</b>
                  <small>{t.artist}</small>
                </span>
              </button>
              <button
                aria-label={"Queue actions for " + t.title}
                aria-expanded={more === n}
                onClick={() => menu(more === n ? -1 : n)}
              >
                <Ellipsis />
              </button>
            </div>
            {more === n && (
              <div className="quick">
                {(["next", "last", "remove"] as const).map((a, i) => (
                  <button
                    key={a}
                    onClick={() => {
                      m.place(n, a);
                      menu(-1);
                    }}
                  >
                    {["Play Next", "Move to Bottom", "Remove"][i]}
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      })}
      <h3>History</h3>
      {m.history
        .filter((n, i) => i || n !== m.id)
        .map((n, i) => (
          <button
            className="entry"
            key={i}
            onClick={() => m.start(n, [n, ...m.queue.filter((v) => v !== n)])}
          >
            <img src={tracks[n].cover} alt="" />
            <span>
              <b>{tracks[n].title}</b>
              <small>{tracks[n].artist}</small>
            </span>
          </button>
        ))}
      {!m.history.some((n) => n !== m.id) && (
        <small>Your listening history will appear here.</small>
      )}
    </div>
  );
}
export function Panels({
  m,
  panel,
  set,
  watch,
}: {
  m: Music;
  panel: Panel;
  set: (p: Panel) => void;
  watch: (n: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null!),
    [output, pick] = useState(0),
    [name, type] = useState(""),
    [adding, add] = useState(false);
  const title =
    panel === "lyrics"
      ? "Lyrics"
      : panel === "settings"
        ? "Playback"
        : panel === "queue"
          ? "Queue"
          : panel === "playlist"
            ? "New playlist"
            : typeof panel === "number"
              ? tracks[panel].title
              : "";
  useLayoutEffect(() => {
    const d = dialog.current;
    if (panel !== null) {
      d.showModal();
      d.querySelector("button")?.focus();
      add(false);
      type("");
    } else d.close();
  }, [panel]);
  function create() {
    if (!name.trim()) return;
    m.save([
      ...m.playlists,
      { name: name.trim(), ids: typeof panel === "number" ? [panel] : [] },
    ]);
    set(null);
  }
  const form = (
    <form
      className="flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
    >
      <input
        required
        aria-label="Playlist name"
        placeholder="Playlist name"
        value={name}
        onChange={(e) => type(e.target.value)}
      />
      <button className="gold" disabled={!name.trim()}>
        Create
      </button>
    </form>
  );
  return (
    <dialog
      ref={dialog}
      aria-label={title}
      onKeyDown={(event) => {
        if (event.key !== "Tab") return;
        const controls = Array.from(
          event.currentTarget.querySelectorAll<HTMLElement>(
            "button:enabled, input:enabled, a[href]",
          ),
        ).filter((node) => node.offsetWidth);
        const first = controls[0],
          last = controls.at(-1);
        if (event.shiftKey && event.target === first) {
          event.preventDefault();
          last?.focus();
        } else if (!event.shiftKey && event.target === last) {
          event.preventDefault();
          first?.focus();
        }
      }}
      className={
        panel === "queue" || panel === "lyrics" ? "drawer " + panel : "popup"
      }
      onCancel={(e) => {
        e.preventDefault();
        set(null);
      }}
      onClick={(e) => {
        if (e.target === dialog.current) set(null);
      }}
    >
      <div className="panel">
        <div className="flex items-center justify-between gap-2">
          <h2 className="truncate">{title}</h2>
          <button aria-label="Close panel" onClick={() => set(null)}>
            <X size={22} />
          </button>
        </div>
        {(panel === "queue" || panel === "lyrics") && (
          <>
            <div className="entry now">
              <img src={m.track.cover} alt="" />
              <span>
                <b>{m.track.title}</b>
                <small>{m.track.artist}</small>
              </span>
              <button
                aria-label={m.playing ? "Pause" : "Play"}
                onClick={m.toggle}
              >
                {m.playing ? "Pause" : "Play"}
              </button>
            </div>
            {panel === "lyrics" ? (
              <Lyrics m={m} key={m.id} />
            ) : (
              <Queue key={m.id} m={m} />
            )}
          </>
        )}
        {panel === "settings" && (
          <div className="scroll">
            <h3>
              <Disc3 />
              Playback speed
            </h3>
            <div className="choices">
              {[0.75, 1, 1.25, 1.5, 2].map((v) => (
                <button
                  key={v}
                  aria-pressed={m.speed === v}
                  onClick={() => m.rate(v)}
                >
                  {v}x
                </button>
              ))}
            </div>
            <h3>
              <Clock />
              Sleep timer
            </h3>
            <div className="choices">
              {[0, 15, 30, 45, 60].map((v) => (
                <button
                  key={v}
                  aria-pressed={v === 0 ? !m.deadline : undefined}
                  onClick={() => m.timer(v ? Date.now() + v * 60000 : 0)}
                >
                  {v ? v + "m" : "Off"}
                </button>
              ))}
            </div>
            {!!m.deadline && (
              <small>
                Stops at {new Date(m.deadline).toLocaleTimeString()}
              </small>
            )}
            <h3>
              <Airplay />
              Output · Demo
            </h3>
            {[Monitor, Headphones, Speaker].map((Icon, i) => (
              <button
                className="action"
                key={i}
                onClick={() => pick(i)}
                aria-pressed={output === i}
              >
                <Icon />
                {["This device", "Headphones", "Living room"][i]}
                {output === i && <Check className="ml-auto" />}
              </button>
            ))}
            <small>
              Output selection is simulated. Audio stays on this device.
            </small>
          </div>
        )}
        {panel === "playlist" && form}
        {typeof panel === "number" && (
          <div className="scroll">
            {adding ? (
              <>
                <button className="action" onClick={() => add(false)}>
                  <ChevronLeft />
                  Add to playlist
                </button>
                {m.playlists.map((p, i) => (
                  <button
                    key={i}
                    className="action"
                    disabled={p.ids.includes(panel)}
                    onClick={() => {
                      m.save(
                        m.playlists.map((q, j) =>
                          i === j ? { ...q, ids: [...q.ids, panel] } : q,
                        ),
                      );
                      set(null);
                    }}
                  >
                    {p.name}
                    {p.ids.includes(panel) && <Check />}
                  </button>
                ))}
                {form}
              </>
            ) : (
              <>
                <button
                  className="action"
                  onClick={() => {
                    watch(panel);
                    set(null);
                  }}
                >
                  <Play />
                  Play now
                </button>
                {panel !== m.id && (
                  <button
                    className="action"
                    onClick={() => {
                      m.place(panel, "next");
                      set(null);
                    }}
                  >
                    <ListPlus />
                    Play Next
                  </button>
                )}
                <button className="action" onClick={() => add(true)}>
                  <Plus />
                  Add to playlist
                </button>
                <button
                  className="action"
                  onClick={() => {
                    m.heart(panel);
                    set(null);
                  }}
                >
                  <Heart />
                  {m.favorites.includes(panel)
                    ? "Remove from favorites"
                    : "Add to favorites"}
                </button>
                {tracks[panel].link && (
                  <a
                    className="action"
                    href={tracks[panel].link}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <ExternalLink />
                    Open in Apple Music
                  </a>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
