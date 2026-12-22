export type Kind = "audio" | "video";
export function mediaKind(name: string): Kind | undefined {
  if (/\.(mp3|m4a|wav|flac|ogg|aac)$/i.test(name)) return "audio";
  if (/\.(mp4|webm|mkv|mov)$/i.test(name)) return "video";
}
export interface Tags {
  title: string;
  artist: string;
  album: string;
  duration: number;
  cover?: Blob;
}

// Decode one frame locally. A malformed or unsupported stream must not hold up the scan.
function probe(
  file: File,
  kind: Kind,
): Promise<Pick<Tags, "duration" | "cover">> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement(kind);
    let done = false;
    function finish(cover?: Blob) {
      if (done) return;
      done = true;
      clearTimeout(timeout);
      const duration = Number.isFinite(el.duration) ? el.duration : 0;
      el.removeAttribute("src");
      el.load();
      URL.revokeObjectURL(url);
      resolve({ duration, cover });
    }
    const timeout = setTimeout(() => finish(), 6000);
    el.muted = true;
    el.preload = kind === "video" ? "auto" : "metadata";
    el.onerror = () => finish();
    el.onloadedmetadata = () => {
      if (!(el instanceof HTMLVideoElement)) {
        finish();
        return;
      }
      el.playsInline = true;
      el.currentTime = Math.min(1, el.duration * 0.15) || 0;
    };
    el.onseeked = () => {
      if (!(el instanceof HTMLVideoElement) || !el.videoWidth) {
        finish();
        return;
      }
      const canvas = document.createElement("canvas");
      const scale = Math.min(1, 720 / Math.max(el.videoWidth, el.videoHeight));
      canvas.width = Math.max(1, Math.round(scale * el.videoWidth));
      canvas.height = Math.max(1, Math.round(scale * el.videoHeight));
      try {
        canvas
          .getContext("2d")!
          .drawImage(el, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => finish(blob ?? undefined), "image/jpeg", 0.86);
      } catch {
        finish();
      }
    };
    el.src = url;
  });
}
export async function readTags(file: File, kind: Kind): Promise<Tags> {
  const clean = file.name
    .replace(/\.[^.]+$/, "")
    .replace(/_/g, " ")
    .replace(/^\d{1,3}[ .-]+(?=\D)/, "")
    .replace(/\s+/g, " ")
    .trim();
  const parts = clean.split(/\s+[-–—]\s+/);
  const tags: Tags = {
    title: parts.slice(1).join(" - ") || clean || file.name,
    artist: parts.length > 1 ? parts[0] : "Unknown artist",
    album: "Unknown album",
    duration: 0,
  };
  try {
    const { parseBlob } = await import("music-metadata");
    const { common, format } = await parseBlob(file, {
      skipCovers: kind === "video",
      duration: false,
    });
    tags.title = common.title?.trim() || tags.title;
    tags.artist =
      common.artist?.trim() || common.albumartist?.trim() || tags.artist;
    tags.album = common.album?.trim() || tags.album;
    if (format.duration && Number.isFinite(format.duration))
      tags.duration = format.duration;
    const picture =
      common.picture?.find((p) => p.type === "Cover (front)") ??
      common.picture?.[0];
    if (picture && kind === "audio" && picture.data.length < 16000000) {
      tags.cover = new Blob([new Uint8Array(picture.data)], {
        type: picture.format,
      });
    }
  } catch {
    /* Untagged files and unknown containers still get a browser probe. */
  }
  if (kind === "video" || !tags.duration) {
    const decoded = await probe(file, kind);
    tags.duration = decoded.duration || tags.duration;
    tags.cover = decoded.cover ?? tags.cover;
  }
  return tags;
}
