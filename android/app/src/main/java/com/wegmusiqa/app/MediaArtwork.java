package com.wegmusiqa.app;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.Build;
import android.os.CancellationSignal;
import android.util.Size;
import java.io.File;
import java.io.FileOutputStream;
import org.json.JSONObject;

final class MediaArtwork {
    private MediaArtwork() {}

    static File cover(Context context, int id) {
        return new File(context.getFilesDir(), "art-" + id + ".jpg");
    }

    static void read(Context context, Uri uri, JSONObject record, boolean video,
                     boolean needsTags, CancellationSignal signal) {
        File file = cover(context, record.optInt("id"));
        if (file.exists()) file.delete();
        Bitmap image = null;
        if (Build.VERSION.SDK_INT >= 29) {
            try {
                image = context.getContentResolver().loadThumbnail(uri, new Size(600, 600), signal);
            } catch (Exception ignored) { /* Try the embedded picture or a decoded frame. */ }
        }
        if (needsTags || image == null) {
            signal.throwIfCanceled();
            MediaMetadataRetriever tags = new MediaMetadataRetriever();
            try {
                tags.setDataSource(context, uri);
                if (needsTags) {
                    put(tags, record, "title", MediaMetadataRetriever.METADATA_KEY_TITLE);
                    put(tags, record, "album", MediaMetadataRetriever.METADATA_KEY_ALBUM);
                    put(tags, record, "artist", MediaMetadataRetriever.METADATA_KEY_ARTIST);
                    String millis = tags.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION);
                    if (millis != null) record.put("duration", Long.parseLong(millis) / 1000.0);
                }
                if (image == null && video) {
                    image = tags.getScaledFrameAtTime(0, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, 720, 720);
                } else if (image == null) {
                    byte[] bytes = tags.getEmbeddedPicture();
                    if (bytes != null) {
                        BitmapFactory.Options options = new BitmapFactory.Options();
                        options.inJustDecodeBounds = true;
                        BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
                        options.inSampleSize = 1;
                        while (Math.max(options.outWidth, options.outHeight) / options.inSampleSize > 900)
                            options.inSampleSize *= 2;
                        options.inJustDecodeBounds = false;
                        image = BitmapFactory.decodeByteArray(bytes, 0, bytes.length, options);
                    }
                }
            } catch (Exception ignored) {
                // The catalog can still present filename metadata and the app mark.
            } finally {
                try { tags.release(); } catch (Exception ignored) {}
            }
        }
        if (image == null) return;
        try (FileOutputStream output = new FileOutputStream(file)) {
            image.compress(Bitmap.CompressFormat.JPEG, 85, output);
        } catch (Exception ignored) {
            file.delete();
        } finally {
            image.recycle();
        }
    }

    private static void put(MediaMetadataRetriever reader, JSONObject record, String key, int tag) throws Exception {
        String value = reader.extractMetadata(tag);
        if (value != null && !value.trim().isEmpty()) record.put(key, value);
    }
}

