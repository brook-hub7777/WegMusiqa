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

## Android

The [scanner adapter](src/services/localMediaScanner.ts) selects the [WegMedia plugin](android/app/src/main/java/com/wegmusiqa/app/DeviceMediaPlugin.java) inside Capacitor. The web version continues to use browser pickers.

- **Grant Storage Access** starts a device-wide MediaStore scan. Android 13 and newer request music and video access separately. Android 14 and newer can also grant access to selected videos. Android 8 through 12 use read-only external storage access. You can decline and still use individual files or the demos.
- **Import** and **Add Folder** launch Android document pickers. The app requests persistent read access to the selections. Some providers grant only temporary access.
- **Library → Library settings → Rescan Library** checks accessible MediaStore collections and linked folders. Use Android Settings → Apps → WegMusiqa → Permissions to change a denied permission.
- The app stores metadata and sampled artwork in private app storage. It streams indexed media through a local WebView route with byte-range support. Removing an entry leaves your original file intact. Clearing app data or uninstalling clears the index.
- To test on a phone, scan a known song and video, seek in both, relaunch the app, then move a file and rescan. Test partial permissions and relinking separately. Browser tests do not exercise the Android permission dialogs or MediaStore provider.

## Open UI references

[NowPlaying permission sheet 0371](https://github.com/21ar/open-ui/blob/350e862519e240770e56423bedaddfe9188d7431/guides/shots/0371/DESIGN.md) shows a button press followed by a system prompt. Here the logo and explanation stay centered, and Grant opens the browser chooser. Cancellation or denial keeps retry and skip available. Escape dismisses onboarding or cancels the active scan.

[CRED scanning loader 0590](https://github.com/21ar/open-ui/blob/350e862519e240770e56423bedaddfe9188d7431/guides/shots/0590/DESIGN.md) shows a ring around changing icons. The amber ring here stays centered while actual audio and video counts update. Once discovery finishes, the progress bar reports completed files. The final check and View Library button replace the loader. These timings and controls are app choices. Reduced motion disables decorative travel.

