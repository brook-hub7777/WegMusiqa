import { useState, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { useMusic, tracks } from "./music";
import { Library } from "./Library";
import { Player } from "./Player";
import { Panels, type Panel } from "./Panels";
import "./style.css";
import "./player.css";

function usePalette(src: string) {
  useEffect(() => {
    const image = new Image();
    image.onload = () => {
      const c = document.createElement("canvas");
      c.width = c.height = 12;
      const ctx = c.getContext("2d")!;
      ctx.drawImage(image, 0, 0, 12, 12);
      try {
        for (let i = 0; i < 3; i++) {
          const pixels = ctx.getImageData(4 * i, 0, 4, 12).data;
          let rgb = [0, 0, 0],
            total = 0;
          for (let p = 0; p < pixels.length; p += 4) {
            const a = [pixels[p], pixels[p + 1], pixels[p + 2]],
              weight = 1 + (Math.max(...a) - Math.min(...a)) ** 2;
            total += weight;
            rgb = rgb.map((v, j) => v + a[j] * weight);
          }
          document.documentElement.style.setProperty(
            "--tone" + i,
            "rgb(" + rgb.map((v) => Math.round(v / total)).join(",") + ")",
          );
        }
      } catch {}
    };
    image.src = src;
    return () => {
      image.onload = null;
    };
  }, [src]);
}
function App() {
  const m = useMusic(),
    [open, expand] = useState(false),
    [panel, set] = useState<Panel>(null);
  usePalette(m.track.cover);
  useEffect(() => {
    function back(event: Event) {
      const dialog = document.querySelector<HTMLDialogElement>("dialog[open]");
      if (dialog) {
        event.preventDefault();
        dialog.dispatchEvent(new Event("cancel", { cancelable: true }));
      } else if (open) {
        event.preventDefault();
        document.body.dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", bubbles: true }),
        );
      } else if (
        !document.querySelector("nav button:first-child[aria-current]")
      ) {
        event.preventDefault();
        document
          .querySelector<HTMLButtonElement>("nav button:first-child")
          ?.click();
      }
    }
    window.addEventListener("weg-back", back);
    return () => window.removeEventListener("weg-back", back);
  }, [open]);
  useEffect(() => {
    document.body.style.overflow = open || panel !== null ? "hidden" : "";
  }, [open, panel]);
  function watch(n: number) {
    m.start(
      n,
      m.track.id === n ? m.queue : [n, ...m.queue.filter((id) => id !== n)],
      !!tracks[n].video,
    );
    if (tracks[n].video) expand(true);
  }
  return (
    <>
      <Library m={m} inactive={open} set={set} watch={watch} />
      <Player m={m} open={open} expand={expand} panel={panel} set={set} />
      <Panels m={m} set={set} panel={panel} watch={watch} />
    </>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
