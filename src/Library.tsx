import { useState, useRef, type ReactNode } from "react";
import {
  Home,
  Search,
  LibraryBig,
  PanelLeft,
  Heart,
  Clock3,
  Plus,
  ChevronRight,
  ChevronLeft,
  Play,
  Shuffle,
  Ellipsis,
  Clapperboard,
  ListMusic,
  AudioLines,
} from "lucide-react";
import { all, sessions, tracks, time, stored, type Music } from "./music";
import { Mark, Empty, Like, type Panel } from "./Panels";
import {
  DeviceBrowser,
  DeviceDialog,
  DeviceTools,
  Unavailable,
  useDevice,
} from "./DeviceMedia";
const tabs = ["Home", "Search", "Library"],
  sections = [
    "Playlists",
    "Favorites",
    "Recently Played",
    "Songs",
    "Music Videos",
    "Music",
    "Videos",
    "Folders",
  ];
const videos = all.filter((n) => tracks[n].video);
function Rail({
  title,
  children,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const rail = useRef<HTMLDivElement>(null);
  return (
    <section>
      <div className="heading">
        <h2>{title}</h2>
        <div className="flex">
          {[-1, 1].map((dir) => (
            <button
              key={dir}
              aria-label={(dir < 0 ? "Previous " : "Next ") + title}
              onClick={() => {
                const r = rail.current!;
                r.scrollLeft =
                  dir < 0 && r.scrollLeft < 2
                    ? r.scrollWidth
                    : dir > 0 &&
                        r.scrollLeft + r.clientWidth >= r.scrollWidth - 2
                      ? 0
                      : r.scrollLeft + dir * r.clientWidth;
              }}
            >
              {dir < 0 ? <ChevronLeft /> : <ChevronRight />}
            </button>
          ))}
        </div>
      </div>
      <div className={"rail " + (wide ? "wide" : "")} ref={rail}>
        {children}
      </div>
    </section>
  );
}
export function Library({
  m,
  inactive,
  set,
  watch,
}: {
  m: Music;
  inactive: boolean;
  set: (p: Panel) => void;
  watch: (n: number) => void;
}) {
  const [tab, page] = useState(0),
    [section, choose] = useState(0),
    [playlist, pick] = useState(-1),
    [query, search] = useState(""),
    [collapsed, shrink] = stored("collapsed", false),
    [slide, feature] = useState(0);
  const input = useRef<HTMLInputElement>(null),
    hero = tracks[sessions[slide]];
  function go(t: number, s = 0, p = -1) {
    page(t);
    choose(s);
    pick(p);
    window.scrollTo(0, 0);
    if (t === 1) requestAnimationFrame(() => input.current?.focus());
  }
  const device = useDevice(
    m,
    (video) => go(2, video ? 6 : 5),
    inactive || !!document.querySelector("dialog:not(.device-dialog)[open]"),
  );
  const matches = [...m.localIds, ...all].filter((n) => {
    const t = tracks[n];
    return [t.title, t.artist, t.album, t.video ? "music video" : ""]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase().trim());
  });
  const list =
    tab === 1
      ? matches
      : section === 0
        ? (m.playlists[playlist]?.ids ?? [])
        : ([
            [],
            m.favorites,
            m.recent,
            all.filter((n) => tracks[n].audio),
            videos,
          ][section] ?? []);
  const playable = list.filter((n) => !tracks[n].local?.unavailable);
  function covers(ids: number[], film = false) {
    return ids
      .filter((n) => !tracks[n].local?.unavailable)
      .map((n) => {
        const t = tracks[n];
        return (
          <button
            className="cover"
            key={n}
            onClick={() => (film ? watch(n) : m.start(n, ids))}
          >
            <div>
              <img src={t.cover} alt="" />
              <span>
                <Play size={20} fill="currentColor" />
              </span>
            </div>
            <b>{t.title}</b>
            <small>{t.artist}</small>
          </button>
        );
      });
  }
  function rows(ids: number[]) {
    return ids.length ? (
      ids.map((n) => {
        const t = tracks[n];
        if (t.local?.unavailable)
          return <Unavailable key={n} n={n} device={device} />;
        return (
          <div className={"row " + (m.id === n ? "current" : "")} key={n}>
            <button
              className="entry"
              onClick={() =>
                t.video && (!t.audio || (section === 4 && tab === 2))
                  ? watch(n)
                  : m.start(n, ids, false)
              }
            >
              <img src={t.cover} alt="" />
              <span>
                <b>{t.title}</b>
                <small>{t.artist}</small>
              </span>
            </button>
            <span className="album">{t.album}</span>
            {t.video && (
              <button aria-label={"Watch " + t.title} onClick={() => watch(n)}>
                <Clapperboard size={19} />
              </button>
            )}
            <Like n={n} m={m} />
            <small className="tabular-nums">{time(t.duration)}</small>
            <button
              aria-label={"Options for " + t.title}
              onClick={() => set(n)}
            >
              <Ellipsis />
            </button>
          </div>
        );
      })
    ) : (
      <Empty>
        {tab === 1
          ? "No matches found"
          : section === 1
            ? "Tap a heart to save a track."
            : section === 2
              ? "Play a song to start your history."
              : "Use a song’s menu to add it here."}
      </Empty>
    );
  }
  return (
    <div className={"library " + (collapsed ? "compact" : "")} inert={inactive}>
      <DeviceDialog device={device} />
      <aside>
        <div className="brand">
          <Mark />
          <strong>
            Weg<span>Musiqa</span>
          </strong>
        </div>
        <nav aria-label="Main">
          {[Home, Search, LibraryBig].map((Icon, i) => (
            <button
              key={i}
              aria-label={tabs[i]}
              aria-current={i === tab ? "page" : undefined}
              onClick={() => go(i, i === 2 && m.localIds.length ? 5 : 0)}
            >
              <Icon size={21} />
              <span>{tabs[i]}</span>
            </button>
          ))}
        </nav>
        <div className="side">
          <h4>Collection</h4>
          {[Heart, Clock3, Clapperboard].map((Icon, i) => {
            const s = [1, 2, 4][i];
            return (
              <button
                key={s}
                aria-label={sections[s]}
                className={tab === 2 && section === s ? "chosen" : ""}
                onClick={() => go(2, s)}
              >
                <Icon size={19} />
                <span>{sections[s]}</span>
              </button>
            );
          })}
          <div className="flex items-center justify-between mt-5">
            <h4>Playlists</h4>
            <button
              className="new"
              aria-label="Create playlist"
              onClick={() => set("playlist")}
            >
              <Plus size={18} />
            </button>
          </div>
          {m.playlists.map((p, i) => (
            <button
              key={i}
              aria-label={p.name}
              className={playlist === i ? "chosen" : ""}
              onClick={() => go(2, 0, i)}
            >
              {p.ids.length ? (
                <img src={tracks[p.ids[0]].cover} alt="" />
              ) : (
                <ListMusic />
              )}
              <span>{p.name}</span>
            </button>
          ))}
        </div>
        <button
          className="collapse"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={() => shrink(!collapsed)}
        >
          <PanelLeft size={19} />
          <span>Collapse</span>
        </button>
      </aside>
      <main>
        <header>
          <div className="brand">
            <Mark />
            WegMusiqa
          </div>
          <h1>{tabs[tab]}</h1>
          {tab !== 1 && (
            <button
              className="search-link"
              aria-label="Search music"
              onClick={() => go(1)}
            >
              <Search size={18} />
              <span>Search music</span>
            </button>
          )}
        </header>
        {tab === 0 ? (
          <>
            <section className="hero" aria-label="Featured sessions">
              <img
                key={slide}
                className="landscape"
                src={"/sessions/" + slide + "-wide.jpg"}
                alt=""
              />
              <div className="hero-copy">
                <h4>
                  <AudioLines size={18} /> Featured session
                </h4>
                <h2>{hero.title}</h2>
                <p>
                  {hero.artist} <span>·</span> {hero.album}
                </p>
                <div className="flex items-center gap-3">
                  <button
                    className="gold"
                    onClick={() => m.start(hero.id, all, false)}
                  >
                    <Play size={18} fill="currentColor" />
                    Play
                  </button>
                  {hero.video && (
                    <button className="glass" onClick={() => watch(hero.id)}>
                      <Clapperboard size={18} />
                      Watch
                    </button>
                  )}
                  <Like m={m} n={hero.id} />
                </div>
              </div>
              <div className="dots">
                {sessions.map((id, i) => (
                  <button
                    key={id}
                    aria-label={"Feature " + tracks[id].title}
                    aria-pressed={i === slide}
                    onClick={() => feature(i)}
                  >
                    <span />
                  </button>
                ))}
              </div>
            </section>
            <Rail
              title={
                m.recent.length >= 5 ? "Recently Played" : "Heavy Rotation"
              }
            >
              {covers(
                m.recent.length >= 5
                  ? m.recent
                  : [...new Set([...m.recent, 0, 1, 2, 3, 4, 5, 9, 10, 11])],
              )}
            </Rail>
            <Rail title="Music Videos" wide>
              {covers(videos, true)}
            </Rail>
            <div className="heading">
              <h2>All Songs</h2>
            </div>
            {rows(all)}
          </>
        ) : (
          <>
            {tab === 1 ? (
              <label className="field">
                <Search />
                <input
                  type="search"
                  ref={input}
                  placeholder="Search songs, artists, albums and videos"
                  value={query}
                  onChange={(e) => search(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") search("");
                  }}
                />
              </label>
            ) : (
              <>
                <DeviceTools device={device} />
                <div className="filters">
                  {[5, 6, 7, 0, 1, 2, 3, 4].map((i) => (
                    <button
                      key={i}
                      aria-pressed={i === section}
                      onClick={(e) => {
                        go(2, i);
                        e.currentTarget.scrollIntoView({
                          block: "nearest",
                          inline: "nearest",
                        });
                      }}
                    >
                      {sections[i]}
                    </button>
                  ))}
                </div>
              </>
            )}
            {tab === 2 && section >= 5 ? (
              <DeviceBrowser
                key={section}
                mode={(["Music", "Videos", "Folders"] as const)[section - 5]}
                ids={m.localIds}
                rows={rows}
              />
            ) : tab === 2 && section === 0 && playlist < 0 ? (
              <>
                <div className="heading">
                  <h2>Playlists</h2>
                  <button className="glass" onClick={() => set("playlist")}>
                    <Plus />
                    New
                  </button>
                </div>
                <div className="playlist-grid">
                  {m.playlists.map((p, i) => (
                    <button
                      className="cover"
                      key={i}
                      onClick={() => go(2, 0, i)}
                    >
                      <div>
                        {p.ids.length ? (
                          <img src={tracks[p.ids[0]].cover} alt="" />
                        ) : (
                          <Mark />
                        )}
                      </div>
                      <b>{p.name}</b>
                      <small>{p.ids.length} tracks</small>
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <div className="heading">
                  <h2 className="truncate">
                    {tab === 1
                      ? query
                        ? "Results"
                        : "Explore"
                      : playlist >= 0
                        ? m.playlists[playlist].name
                        : sections[section]}
                  </h2>
                  {!!playable.length && (
                    <div className="flex">
                      <button
                        aria-label="Play all"
                        onClick={() =>
                          m.start(playable[0], playable, section === 4)
                        }
                      >
                        <Play fill="currentColor" size={19} />
                      </button>
                      <button
                        aria-label="Shuffle all"
                        onClick={() =>
                          m.start(
                            playable[
                              Math.floor(Math.random() * playable.length)
                            ],
                            playable,
                            section === 4,
                            true,
                          )
                        }
                      >
                        <Shuffle size={20} />
                      </button>
                    </div>
                  )}
                </div>
                {rows(list)}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
