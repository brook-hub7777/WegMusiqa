# WegMusiqa

WegMusiqa is a React and TypeScript music and video player. A floating mini-player expands into Now Playing while playback continues. The interface adapts to the current artwork and supports touch, keyboard navigation, and reduced motion.

## Android debug build

The Capacitor Android app uses the application ID `com.wegmusiqa.app`. The minimum Android version is 8.0 (API 26). MediaStore access is implemented in Java. See [Local media](LOCAL_MEDIA.md) for permissions, file selection and device testing.

On Windows, install Node.js, JDK 25 and Android SDK Platform 37 with Build Tools 37.0.0. Set `JAVA_HOME` and `ANDROID_HOME` to the installation directories. From the project root run

```powershell
npm ci
npm run android:debug
```

The script type-checks and bundles the web app, syncs it to Capacitor and builds `android/app/build/outputs/apk/debug/app-debug.apk`. For a connected test device with USB debugging enabled, run `adb install -r android/app/build/outputs/apk/debug/app-debug.apk`. This APK uses a debug signing key and is for testing.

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

