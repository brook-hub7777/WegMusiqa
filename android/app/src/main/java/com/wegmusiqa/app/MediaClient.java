package com.wegmusiqa.app;

import android.content.ContentResolver;
import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.io.ByteArrayInputStream;
import java.io.FilterInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

// Only indexed media may be requested. Never interpret a URL as a filesystem path.
final class MediaClient extends BridgeWebViewClient {
    record Source(Uri uri, String mime, long length) {}
    private final ContentResolver resolver;
    private final Uri origin;
    private volatile Map<String, Source> sources = new HashMap<>();

    MediaClient(Bridge bridge) {
        super(bridge);
        resolver = bridge.getContext().getContentResolver();
        origin = Uri.parse(bridge.getLocalUrl());
    }

    void publish(Map<String, Source> snapshot) {
        sources = snapshot;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        String path = url.getPath();
        if (!origin.getScheme().equals(url.getScheme()) || !origin.getAuthority().equals(url.getAuthority())
            || path == null || !path.startsWith("/_weg_media/")) {
            return super.shouldInterceptRequest(view, request);
        }
        Source src = sources.get(path);
        if (src == null || request.isForMainFrame()) return error(404);
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-store");
        headers.put("X-Content-Type-Options", "nosniff");
        headers.put("Content-Security-Policy", "sandbox");
        long offset = 0, end = src.length - 1;
        String range = null;
        for (var h : request.getRequestHeaders().entrySet()) {
            if (h.getKey().equalsIgnoreCase("Range")) range = h.getValue();
        }
        boolean partial = range != null && src.length > 0;
        if (partial) {
            try {
                if (!range.startsWith("bytes=")) return error(416);
                String[] pair = range.substring(6).split("-", -1);
                if (pair.length != 2) return error(416);
                if (pair[0].isEmpty()) offset = Math.max(0, src.length - Long.parseLong(pair[1]));
                else {
                    offset = Long.parseLong(pair[0]);
                    if (!pair[1].isEmpty()) end = Math.min(end, Long.parseLong(pair[1]));
                }
                if (offset < 0 || offset > end) return error(416);
                headers.put("Content-Range", "bytes " + offset + "-" + end + "/" + src.length);
            } catch (NumberFormatException badRange) {
                return error(416);
            }
        }
        long count = end - offset + 1;
        if (src.length > 0) {
            headers.put("Content-Length", Long.toString(count));
            headers.put("Accept-Ranges", "bytes");
        }
        InputStream stream = null;
        try {
            stream = resolver.openInputStream(src.uri);
            if (stream == null) return error(404);
            while (offset > 0) {
                long moved = stream.skip(offset);
                if (moved == 0) {
                    if (stream.read() < 0) throw new IOException("End of media");
                    moved = 1;
                }
                offset -= moved;
            }
            return new WebResourceResponse(src.mime, null, partial ? 206 : 200,
                partial ? "Partial Content" : "OK", headers, partial ? new Slice(stream, count) : stream);
        } catch (IOException | RuntimeException unavailable) {
            if (stream != null) try { stream.close(); } catch (IOException ignored) {}
            return error(404);
        }
    }

    private static WebResourceResponse error(int status) {
        return new WebResourceResponse("text/plain", "UTF-8", status,
            status == 404 ? "Not Found" : "Range Not Satisfiable", new HashMap<>(),
            new ByteArrayInputStream(new byte[0]));
    }

    private static final class Slice extends FilterInputStream {
        long left;
        Slice(InputStream stream, long size) { super(stream); left = size; }
        @Override public int read() throws IOException {
            if (left == 0) return -1;
            int value = super.read();
            if (value >= 0) left--;
            return value;
        }
        @Override public int read(byte[] buf, int start, int size) throws IOException {
            if (left == 0) return -1;
            int n = super.read(buf, start, (int) Math.min(left, size));
            if (n > 0) left -= n;
            return n;
        }
    }
}
