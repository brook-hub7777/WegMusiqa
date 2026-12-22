import { useState, useRef, useEffect, useLayoutEffect } from "react";
import catalog from "./catalog.json";
import verses from "./verses.json";
export interface Track {
  id: number;
  title: string;
  album: string;
  artist: string;
  cover: string;
  duration: number;
  audio?: string;
  video?: string;
  link?: string;
  lyrics?: { at: number; text: string }[];
}
export interface Playlist {
  name: string;
  ids: number[];
}
export const tracks: Track[] = [
  ...catalog.map(({ url, ...t }) => ({
    ...t,
    cover: "/" + t.id + ".jpg",
    ...(t.album === "Music Video" ? { video: url } : { audio: url }),
  })),
  ...["Golden Hour", "Blue Echo", "Mountain Air"].map((title, k) => ({
    id: 18 + k,
    title,
    artist: "Weg Sessions",
    album: "Afterglow",
    duration: 48,
    cover: "/sessions/" + k + ".jpg",
    audio: "/sessions/" + k + ".m4a",
    video: k < 2 ? "/sessions/" + k + ".mp4" : undefined,
    lyrics: verses[k].map((text, i) => ({ text, at: i * 4 + 1 })),
  })),
];
export const sessions = [18, 19, 20];
export const all = [...sessions, ...catalog.map((t) => t.id)];
export const time = (v: number) =>
  Math.floor(v / 60) + ":" + String(Math.floor(v % 60)).padStart(2, "0");
export const clamp = (n: number, a: number, b: number) =>
  Math.max(a, Math.min(n, b));
export function stored<T>(name: string, init: T) {
  const [state, set] = useState<T>(() => {
    try {
      return JSON.parse(localStorage.getItem(name) ?? "null") ?? init;
    } catch {
      return init;
    }
  });
  useLayoutEffect(() => {
    try {
      localStorage.setItem(name, JSON.stringify(state));
    } catch {}
  }, [name, state]);
  return [state, set] as const;
}
export function mix(ids: number[]) {
  const a = [...ids];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function useMusic() {
  const [id, select] = useState(18),
    [queue, order] = useState(all),
    [history, past] = stored<number[]>("history", []);
  const [favorites, fav] = stored("favorites", [0, 1, 5]),
    [recent, remember] = stored<number[]>("recent", []);
  const [playlists, save] = stored<Playlist[]>("playlists", [
    { name: "Afterglow", ids: sessions },
    { name: "Late Night", ids: [2, 4, 1, 9, 10] },
    { name: "On Repeat", ids: [3, 0, 11, 5, 6, 7] },
  ]);
  const [playing, play] = useState(false),
    [waiting, buffer] = useState(false),
    [error, fail] = useState(false);
  const [position, seek] = useState(0),
    [length, duration] = useState(48),
    [volume, level] = stored("volume", 0.72);
  const [speed, rate] = useState(1),
    [repeat, loop] = useState(0),
    [random, shuffle] = useState(false);
  const [video, show] = useState(false),
    [deadline, timer] = useState(0);
  const audio = useRef<HTMLAudioElement>(null!),
    film = useRef<HTMLVideoElement>(null!),
    original = useRef(all),
    oldVol = useRef(0.72);
  const track = tracks[id],
    index = queue.indexOf(id),
    upcoming = queue.slice(index + 1);
  const current = () => (track.video ? film.current : audio.current);
  const adjacent = (dir: number) =>
    queue[(index + dir + queue.length) % queue.length];
  function configure(m: HTMLMediaElement) {
    m.playbackRate = speed;
    m.volume = volume;
    m.muted = volume === 0;
  }
  useEffect(() => {
    configure(current());
  }, [speed, volume, id]);
  useEffect(() => {
    if (!deadline) return;
    const tid = setTimeout(
      () => {
        audio.current.pause();
        film.current.pause();
        timer(0);
      },
      Math.max(0, deadline - Date.now()),
    );
    return () => clearTimeout(tid);
  }, [deadline]);
  function heart(n: number) {
    fav((f) => (f.includes(n) ? f.filter((i) => i !== n) : [n, ...f]));
  }
  function mute() {
    if (volume) oldVol.current = volume;
    level(volume ? 0 : oldVol.current);
  }
  function jump(v: number) {
    const t = clamp(v, 0, length);
    current().currentTime = t;
    seek(t);
  }
  function run(m: HTMLMediaElement) {
    configure(m);
    fail(false);
    buffer(true);
    m.play().catch((e) => {
      if (e.name !== "AbortError") {
        fail(true);
        buffer(false);
        play(false);
      }
    });
  }
  function start(n: number, ids?: number[], mode = video, shuffled = false) {
    if (ids) {
      original.current = ids;
      order(shuffled ? [n, ...mix(ids.filter((i) => i !== n))] : ids);
      shuffle(shuffled);
    }
    const next = tracks[n],
      m = next.video ? film.current : audio.current;
    current().pause();
    if (n !== id || error) {
      m.src = next.video || next.audio!;
      select(n);
      duration(next.link ? 30 : next.duration);
    }
    show(!!next.video && mode);
    m.currentTime = 0;
    seek(0);
    run(m);
  }
  function step(dir: number) {
    start(adjacent(dir));
  }
  function toggle() {
    const m = current();
    if (error) start(id);
    else if (m.paused) run(m);
    else {
      m.pause();
      buffer(false);
    }
  }
  function randomize() {
    if (random) {
      const base = original.current;
      order([id, ...base.filter((n) => n !== id)]);
    } else {
      original.current = queue;
      order([id, ...mix(queue.filter((i) => i !== id))]);
    }
    shuffle(!random);
  }
  function update(ids: number[]) {
    const next = [
      ...queue.slice(0, index + 1).filter((n) => !ids.includes(n)),
      ...ids,
    ];
    original.current = next;
    order(next);
  }
  function place(n: number, where: "next" | "last" | "remove") {
    if (n === id) return;
    const a = upcoming.filter((i) => i !== n);
    if (where === "next") a.unshift(n);
    if (where === "last") a.push(n);
    update(a);
  }
  function events(isVideo: boolean) {
    const active = () => !!track.video === isVideo;
    const m = () => (isVideo ? film.current : audio.current);
    return {
      onTimeUpdate: () => {
        if (active()) seek(m().currentTime);
      },
      onLoadedMetadata: () => {
        if (active() && Number.isFinite(m().duration)) duration(m().duration);
      },
      onWaiting: () => {
        if (active()) buffer(true);
      },
      onPlay: () => {
        if (active()) play(true);
      },
      onPlaying: () => {
        if (active()) {
          play(true);
          fail(false);
          buffer(false);
          remember((a) => [id, ...a.filter((n) => n !== id)]);
          past((a) => (a[0] === id ? a : [id, ...a].slice(0, 80)));
        }
      },
      onPause: () => {
        if (active() && m().paused) {
          play(false);
          buffer(false);
        }
      },
      onError: () => {
        if (active()) {
          play(false);
          buffer(false);
          fail(true);
        }
      },
      onEnded: () => {
        if (active()) {
          if (repeat === 2) start(id);
          else if (upcoming.length || repeat) step(1);
          else play(false);
        }
      },
    };
  }
  return {
    track,
    id,
    queue,
    history,
    favorites,
    recent,
    playlists,
    save,
    playing,
    waiting,
    error,
    position,
    length,
    volume,
    level,
    speed,
    rate,
    repeat,
    loop,
    random,
    video,
    show,
    deadline,
    timer,
    audio,
    film,
    adjacent,
    upcoming,
    heart,
    mute,
    jump,
    start,
    step,
    toggle,
    randomize,
    update,
    place,
    events,
  };
}
export type Music = ReturnType<typeof useMusic>;
