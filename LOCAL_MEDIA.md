# Local media

On first launch, **Grant Storage Access** opens a folder chooser where supported. **Import individual files** opens a multi-file picker. **Skip for now (use demo library)** retains the demo experience. The same controls remain available in Library.

Use **Library → Music** for songs, albums, artists and music folders. **Videos** shows local video files. **Folders** combines both kinds in a directory tree. The main Search view includes local metadata. Drop files on the library to import them.

## What is stored

- Browser storage is scoped to the site address, including the port. A phone and desktop have independent libraries. Removing site data clears the local index, saved copies and settings.
- IndexedDB stores tags, duration, covers, thumbnails and either file handles or file copies. Local storage remembers the onboarding choice and library preferences. The browser controls actual permission. The app checks the source again when restoring.
- In a secure browser context with directory handles, **Library settings → Rescan Library** walks linked roots again. The browser can ask for access again. For a moved folder, select its new location or relink individual unavailable items.
- Other browsers, including typical HTTP previews over Wi-Fi, use the folder input when available. The saved copies take browser storage space. **Add Folder** again to refresh a folder snapshot. A browser without directory selection can import individual files. A browser cannot silently inspect the rest of a device.
- Identity uses relative path, byte count and last modification time. A changed file at the same linked path keeps its library ID. For independent files the browser supplies only the name, size and modification time. Identical triples are treated as repeats.
- Missing items offer **Relink** and **Remove**. Relinking preserves the track ID and favorites. Removal changes the app library only. A file still inside a linked folder can be discovered again.
- The index accepts MP3, M4A, WAV, FLAC, OGG, AAC, MP4, WebM, MKV and MOV. The browser must be able to decode the specific codecs for playback and thumbnail capture. Untagged files use a cleaned filename and the app mark when artwork is unavailable.

## Native integration

The UI uses `LocalMediaScanner` in [src/services/localMediaScanner.ts](src/services/localMediaScanner.ts). The browser implementation is selected by default. The Android bridge is a contract for a future Capacitor plugin. No APK or native plugin is bundled.

1. Implement the exported `MediaStorePlugin` interface in a Capacitor plugin. Register the plugin and select `androidScanner(plugin)` on Android at the service export. Keep the browser implementation for web.
2. Declare READ_MEDIA_AUDIO and READ_MEDIA_VIDEO for API 33 and above. Declare READ_EXTERNAL_STORAGE with maxSdkVersion 32 for older devices. The adapter supplies the permission names based on the device SDK. Return a denied result if access is unavailable. Keep queries limited to granted collections.
3. Have the plugin query MediaStore, maintain stable numeric IDs at or above 10000, and return WebView-playable media and artwork URLs. Implement file selection for the files action and retain the supplied replacement ID when relinking. Report discovery and reading progress through scanProgress. Respect cancellation and remove only local index entries.
4. Run `npm run test:media` with Chrome for web regressions. Verify actual Android permissions, media URI access, partial grants and process restarts separately on a native build.

## Open UI references

[NowPlaying permission sheet 0371](https://github.com/21ar/open-ui/blob/350e862519e240770e56423bedaddfe9188d7431/guides/shots/0371/DESIGN.md) shows a button press followed by a system prompt. Here the logo and explanation stay centered, and Grant opens the browser chooser. Cancellation or denial keeps retry and skip available. Escape dismisses onboarding or cancels the active scan.

[CRED scanning loader 0590](https://github.com/21ar/open-ui/blob/350e862519e240770e56423bedaddfe9188d7431/guides/shots/0590/DESIGN.md) shows a ring around changing icons. The amber ring here stays centered while actual audio and video counts update. Once discovery finishes, the progress bar reports completed files. The final check and View Library button replace the loader. These timings and controls are app choices. Reduced motion disables decorative travel.
