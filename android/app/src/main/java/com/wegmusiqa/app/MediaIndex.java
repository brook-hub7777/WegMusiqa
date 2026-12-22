package com.wegmusiqa.app;

import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.OperationCanceledException;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.MediaStore;
import android.util.AtomicFile;
import android.webkit.MimeTypeMap;
import com.getcapacitor.JSObject;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.function.Consumer;
import org.json.JSONArray;
import org.json.JSONObject;

// Created on the plugin's serial worker for each operation. Only a completed scan replaces the index.
final class MediaIndex {
    private final Context context;
    private final ContentResolver resolver;
    private final CancellationSignal cancel;
    private final Consumer<JSObject> notify;
    private final AtomicFile database;
    private final Map<Integer,JSONObject> records = new LinkedHashMap<>();
    private final Map<String,Integer> locations = new HashMap<>();
    private final Set<String> trees = new LinkedHashSet<>();
    private final Set<String> visited = new HashSet<>();
    private final List<JSONObject> pending = new ArrayList<>();
    private int next = 10001, audio, video, processed, skipped;

    MediaIndex(Context context, CancellationSignal cancel, Consumer<JSObject> notify) throws Exception {
        this.context = context;
        this.resolver = context.getContentResolver();
        this.cancel = cancel;
        this.notify = notify;
        database = new AtomicFile(new File(context.getFilesDir(), "media-index.json"));
        if (!database.getBaseFile().exists()) return;
        JSONObject state = new JSONObject(new String(database.readFully(), StandardCharsets.UTF_8));
        next = state.getInt("next");
        JSONArray items = state.getJSONArray("tracks");
        for (int i=0; i<items.length(); i++) {
            JSONObject row = items.getJSONObject(i);
            int id = row.getInt("id");
            records.put(id, row);
            locations.put(row.getString("uri"), id);
            locations.put(row.getString("location"), id);
        }
        JSONArray roots = state.getJSONArray("trees");
        for (int i=0; i<roots.length(); i++) trees.add(roots.getString(i));
    }

    private void progress(boolean reading) {
        notify.accept(new JSObject().put("audio", audio).put("video", video)
            .put("processed", processed).put("skipped", skipped)
            .put("phase", reading ? "reading" : "finding"));
    }

    private static String field(Cursor cursor, String name, String fallback) {
        int i = cursor.getColumnIndex(name);
        if (i < 0 || cursor.isNull(i)) return fallback;
        String s = cursor.getString(i);
        return s == null || s.trim().isEmpty() || s.equals("<unknown>") ? fallback : s;
    }

    private static long number(Cursor cursor, String name) {
        int i = cursor.getColumnIndex(name);
        return i < 0 || cursor.isNull(i) ? 0 : cursor.getLong(i);
    }

    void restore(boolean canAudio, boolean canVideo) throws Exception {
        for (JSONObject row : records.values()) {
            if (row.optString("source").equals("store")) {
                if (!(row.optString("kind").equals("video") ? canVideo : canAudio))
                    row.put("unavailable", true);
            } else checkDocument(row);
        }
    }

    private void checkDocument(JSONObject row) throws Exception {
        try (var fd = resolver.openAssetFileDescriptor(Uri.parse(row.getString("uri")), "r", cancel)) {
            row.put("unavailable", fd == null);
        } catch (OperationCanceledException e) { throw e; }
        catch (Exception inaccessible) { row.put("unavailable", true); }
    }

    void rescan(boolean canAudio, boolean canVideo) throws Exception {
        for (JSONObject row : records.values()) {
            if ("file".equals(row.optString("source"))) checkDocument(row);
            else row.put("unavailable", true);
        }
        if (canAudio) queryStore(MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, false);
        if (canVideo) queryStore(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, true);
        for (String tree : trees) {
            try { walk(Uri.parse(tree)); }
            catch (OperationCanceledException e) { throw e; }
            catch (SecurityException | IOException e) { skipped++; }
        }
    }

    private void queryStore(Uri collection, boolean isVideo) throws Exception {
        boolean scoped = Build.VERSION.SDK_INT >= 29;
        List<String> columns = new ArrayList<>(Arrays.asList("_id","_display_name","mime_type","_size",
            "date_modified","title","duration","artist","album"));
        if (scoped) {
            columns.add("relative_path");
            columns.add("volume_name");
        } else columns.add("_data");
        String filter = "_size > 0" + (scoped ? " AND is_pending = 0" : "");
        try (Cursor c = resolver.query(collection, columns.toArray(new String[0]), filter, null,
            "_display_name ASC", cancel)) {
            if (c == null) throw new IOException("Android could not open the media library.");
            while (c.moveToNext()) {
                cancel.throwIfCanceled();
                String name = field(c, "_display_name", "Untitled");
                String path = field(c, "relative_path", "") + name;
                if (!scoped) {
                    String full = field(c, "_data", name);
                    path = full.replaceFirst("^/storage/(emulated/\\d+|[^/]+)/", "");
                }
                String volume = field(c, "volume_name", "external_primary");
                Uri base = collection;
                if (scoped) base = isVideo ? MediaStore.Video.Media.getContentUri(volume)
                                           : MediaStore.Audio.Media.getContentUri(volume);
                Uri uri = ContentUris.withAppendedId(base, number(c, "_id"));
                record(c, uri, "store", path, volume + ":" + path, null);
            }
        } catch (SecurityException denied) {
            // Android may revoke one collection while the other is being read.
            skipped++;
        }
    }

    void addTree(Uri tree) throws Exception {
        trees.add(tree.toString());
        String id = DocumentsContract.getTreeDocumentId(tree);
        for (JSONObject row : records.values()) {
            if (tree.toString().equals(row.optString("source"))) row.put("unavailable", true);
        }
        walk(tree);
    }

    private void walk(Uri tree) throws Exception {
        String root = DocumentsContract.getTreeDocumentId(tree);
        String label = root.substring(Math.max(root.lastIndexOf('/'),root.indexOf(':'))+1);
        walk(tree, root, label.isEmpty() ? "Folder" : label, new HashSet<>());
    }

    private void walk(Uri tree, String parent, String folder, Set<String> seen) throws Exception {
        if (!seen.add(parent)) return;
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree, parent);
        try (Cursor c = resolver.query(children, null, null, null, null, cancel)) {
            if (c == null) throw new IOException("Folder unavailable.");
            while (c.moveToNext()) {
                cancel.throwIfCanceled();
                String id = field(c, Document.COLUMN_DOCUMENT_ID, "");
                if (id.isEmpty()) continue;
                String path = folder + "/" + field(c, "_display_name", "Untitled");
                if (Document.MIME_TYPE_DIR.equals(field(c, "mime_type", ""))) {
                    walk(tree, id, path, seen);
                } else {
                    Uri uri = DocumentsContract.buildDocumentUriUsingTree(tree, id);
                    record(c, uri, tree.toString(), path, location(uri), null);
                }
            }
        }
    }

    private String location(Uri uri) {
        if ("com.android.externalstorage.documents".equals(uri.getAuthority())) {
            String doc = DocumentsContract.getDocumentId(uri);
            int split = doc.indexOf(':');
            if (split > 0) {
                String volume = doc.substring(0,split).toLowerCase(Locale.ROOT);
                return ("primary".equals(volume) ? "external_primary" : volume) + doc.substring(split);
            }
        }
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                Uri canonical = MediaStore.getMediaUri(context, uri);
                if (canonical != null) {
                    try (Cursor c = resolver.query(canonical, new String[]{"volume_name","relative_path","_display_name"}, null, null, null)) {
                        if (c != null && c.moveToFirst())
                            return field(c, "volume_name","external_primary") + ":" + field(c,"relative_path","") + field(c,"_display_name","");
                    }
                }
            } catch (RuntimeException ignored) {}
        }
        return uri.toString();
    }

    void importFiles(List<Uri> uris, Integer replace) throws Exception {
        for (Uri uri : uris) {
            cancel.throwIfCanceled();
            try (Cursor c = resolver.query(uri, null, null, null, null, cancel)) {
                if (c == null || !c.moveToFirst()) { skipped++; continue; }
                record(c, uri, "file", field(c,"_display_name","Untitled"), location(uri), replace);
            }
            if (replace != null) break;
        }
        if (audio + video == 0) throw new IOException("Choose readable audio or video files.");
    }

    private void record(Cursor c, Uri uri, String source, String path, String location, Integer replace) throws Exception {
        String name = field(c, "_display_name", "Untitled");
        String mime = field(c, "mime_type", "");
        if (!mime.startsWith("audio/") && !mime.startsWith("video/")) {
            mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(
                name.substring(name.lastIndexOf('.') + 1).toLowerCase(Locale.ROOT));
        }
        if (mime == null || !(mime.startsWith("audio/") || mime.startsWith("video/"))) return;
        if (!visited.add(location)) return;
        boolean movie = mime.startsWith("video/");
        String kind = movie ? "video" : "audio";
        Integer prior = locations.get(location);
        if (prior == null) prior = locations.get(uri.toString());
        if (replace != null) {
            if (!records.containsKey(replace) || !records.get(replace).optString("kind").equals(kind))
                throw new IOException("Choose a file of the same media type.");
            if (prior != null && !prior.equals(replace)) throw new IOException("That item is already in your library.");
            prior = replace;
        }
        int id = prior == null ? next++ : prior;
        long size = number(c, "_size");
        long modified = source.equals("store") ? number(c,"date_modified")*1000L : number(c,"last_modified");
        JSONObject old = records.get(id);
        boolean changed = old == null || !location.equals(old.optString("location"))
            || size != old.optLong("size") || modified != old.optLong("modified") || replace != null;
        JSONObject row = changed ? new JSONObject() : old;
        if (changed) {
            String clean = name.replaceFirst("\\.[^.]+$", "").replace('_',' ').trim();
            row.put("id",id).put("kind",kind).put("title",field(c,"title",clean))
                .put("artist",field(c,"artist","Unknown artist")).put("album",field(c,"album","Unknown album"))
                .put("duration",number(c,"duration") / 1000.0).put("size",size).put("modified",modified);
            pending.add(row);
        }
        row.put("uri",uri.toString()).put("mime",mime).put("location",location)
            .put("source",source).put("path",path).put("unavailable",false);
        records.put(id,row);
        locations.put(location,id);
        locations.put(uri.toString(),id);
        if (movie) video++; else audio++;
        if (!changed) processed++;
        if (audio+video <= 5 || (audio+video)%32 == 0) progress(false);
    }

    void remove(int id) {
        records.remove(id);
        MediaArtwork.cover(context,id).delete();
    }

    JSObject snapshot(MediaClient client, boolean save) throws Exception {
        if (save) {
            progress(true);
            for (JSONObject row : pending) {
                cancel.throwIfCanceled();
                MediaArtwork.read(context, Uri.parse(row.getString("uri")), row, "video".equals(row.getString("kind")),
                    !"store".equals(row.optString("source")) || row.optDouble("duration") <= 0, cancel);
                if (++processed % 8 == 0) progress(true);
            }
            progress(true);
            cancel.throwIfCanceled();
            JSONObject state = new JSONObject().put("next",next).put("tracks",new JSONArray(records.values()))
                .put("trees",new JSONArray(trees));
            FileOutputStream out = database.startWrite();
            try {
                out.write(state.toString().getBytes(StandardCharsets.UTF_8));
                database.finishWrite(out);
            } catch (IOException e) { database.failWrite(out); throw e; }
        }
        Map<String,MediaClient.Source> sources = new HashMap<>();
        JSONArray tracks = new JSONArray();
        for (JSONObject row : records.values()) {
            int id = row.getInt("id");
            String route = "/_weg_media/" + id + "/" + row.optLong("modified") + "-" + row.optLong("size");
            boolean missing = row.optBoolean("unavailable");
            if (!missing) sources.put(route, new MediaClient.Source(Uri.parse(row.getString("uri")),
                row.getString("mime"), row.optLong("size")));
            File art = MediaArtwork.cover(context,id);
            String cover = "/masinko.svg";
            if (!missing && art.isFile()) {
                cover = route + ".jpg";
                sources.put(cover, new MediaClient.Source(Uri.fromFile(art),"image/jpeg",art.length()));
            }
            JSONObject item = new JSONObject(row,new String[]{"id","kind","path","title","album","artist","duration","unavailable"});
            tracks.put(item.put("url", missing ? "" : route).put("cover",cover));
        }
        client.publish(sources);
        return new JSObject().put("tracks",tracks);
    }
}
