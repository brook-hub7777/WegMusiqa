# WegMusiqa

WegMusiqa is a React and TypeScript music and video player. A floating mini-player expands into Now Playing while playback continues. The interface adapts to the current artwork and supports touch, keyboard navigation, and reduced motion.

## Repository status

The initial public revision contains the project overview and contributor instructions. The application source and media are in the local working copy pending a separate push.

## Running the application from a full checkout

Install Node.js and npm, then run the following commands from the project root.

```sh
npm ci
npm run dev
```

Open the local address Vite prints. Run `npm run build` to check types and build the production preview. Run `npm run preview` to serve it. The Playwright tests use installed Chrome and run with `npm test`.

## Player controls

| Key | Action |
| --- | --- |
| Space | Play or pause |
| Left / Right | Seek five seconds |
| Up / Down | Adjust volume |
| M | Mute or restore volume |
| F | Toggle fullscreen for a video |
| L / Q | Open lyrics or the queue |
| Escape | Close the current panel or collapse the player |

The local demo sessions include timed lyrics and two waveform videos. External previews require internet access. Output selection is simulated. The browser stores playlists, favorites, and listening history locally.
