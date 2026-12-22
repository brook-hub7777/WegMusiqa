package com.wegmusiqa.app;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.CancellationSignal;
import android.os.OperationCanceledException;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@CapacitorPlugin(name = "WegMedia", permissions = {
    @Permission(alias = "legacy", strings = {Manifest.permission.READ_EXTERNAL_STORAGE}),
    @Permission(alias = "audio", strings = {Manifest.permission.READ_MEDIA_AUDIO}),
    @Permission(alias = "video", strings = {Manifest.permission.READ_MEDIA_VIDEO}),
    @Permission(alias = "selected", strings = {Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED})
})
public final class DeviceMediaPlugin extends Plugin {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private volatile CancellationSignal active;

    private boolean granted(String permission) {
        return getContext().checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean audio() {
        return granted(Build.VERSION.SDK_INT >= 33 ? Manifest.permission.READ_MEDIA_AUDIO
            : Manifest.permission.READ_EXTERNAL_STORAGE);
    }

    private boolean video() {
        return Build.VERSION.SDK_INT < 33 ? audio() : granted(Manifest.permission.READ_MEDIA_VIDEO);
    }

    private boolean selected() {
        return Build.VERSION.SDK_INT >= 34 && granted(Manifest.permission.READ_MEDIA_VISUAL_USER_SELECTED);
    }

    @PluginMethod public void getPlatformVersion(PluginCall call) {
        call.resolve(new JSObject().put("sdk", Build.VERSION.SDK_INT));
    }

    @PluginMethod public void requestMediaPermissions(PluginCall call) {
        if (audio() && video()) {
            permissionResult(call);
            return;
        }
        String[] aliases = Build.VERSION.SDK_INT < 33 ? new String[]{"legacy"}
            : Build.VERSION.SDK_INT == 33 ? new String[]{"audio","video"}
            : new String[]{"audio","video","selected"};
        requestPermissionForAliases(aliases, call, "permissionResult");
    }

    @PermissionCallback private void permissionResult(PluginCall call) {
        call.resolve(new JSObject().put("granted", audio() || video() || selected())
            .put("audio", audio()).put("video", video()).put("selected", selected() && !video()));
    }

    @PluginMethod public void listMedia(PluginCall call) {
        execute(call, "list", java.util.Collections.emptyList());
    }

    @PluginMethod public void removeMedia(PluginCall call) {
        execute(call, "remove", java.util.Collections.emptyList());
    }

    @PluginMethod public void cancelScan(PluginCall call) {
        CancellationSignal signal = active;
        if (signal != null) signal.cancel();
        call.resolve();
    }

    @PluginMethod public void scanMedia(PluginCall call) {
        String mode = call.getString("request", "rescan");
        if ("rescan".equals(mode)) {
            execute(call, mode, java.util.Collections.emptyList());
            return;
        }
        boolean folder = "folder".equals(mode);
        Intent picker = new Intent(folder ? Intent.ACTION_OPEN_DOCUMENT_TREE : Intent.ACTION_OPEN_DOCUMENT)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION);
        if (!folder) {
            picker.addCategory(Intent.CATEGORY_OPENABLE).setType("*/*")
                .putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"audio/*","video/*"})
                .putExtra(Intent.EXTRA_ALLOW_MULTIPLE, call.getInt("replace") == null);
        }
        try {
            startActivityForResult(call, picker, "documentsPicked");
        } catch (RuntimeException e) {
            call.reject("No document picker is available on this device.", e);
        }
    }

    @ActivityCallback private void documentsPicked(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Intent data = result.getData();
        if (result.getResultCode() != Activity.RESULT_OK || data == null) {
            call.reject("Selection canceled", "CANCELED");
            return;
        }
        List<Uri> uris = new ArrayList<>();
        if (data.getClipData() != null) {
            for (int i = 0; i < data.getClipData().getItemCount(); i++) {
                Uri uri = data.getClipData().getItemAt(i).getUri();
                if (uri != null) uris.add(uri);
            }
        } else if (data.getData() != null) uris.add(data.getData());
        uris.removeIf(uri -> !"content".equals(uri.getScheme()));
        if (uris.isEmpty()) {
            call.reject("No readable files selected.");
            return;
        }
        for (Uri uri : uris) {
            try {
                getContext().getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
            } catch (SecurityException ignored) {
                // Temporary providers can still be read until Android expires the grant.
            }
        }
        execute(call, call.getString("request", "files"), uris);
    }

    private void execute(PluginCall call, String action, List<Uri> uris) {
        boolean scanning = !"list".equals(action) && !"remove".equals(action);
        CancellationSignal signal = new CancellationSignal();
        if (scanning) active = signal;
        worker.execute(() -> {
            try {
                MediaIndex index = new MediaIndex(getContext(), signal, p -> notifyListeners("scanProgress", p));
                switch (action) {
                    case "rescan" -> index.rescan(audio(), video() || selected());
                    case "folder" -> index.addTree(uris.get(0));
                    case "files" -> index.importFiles(uris, call.getInt("replace"));
                    case "remove" -> index.remove(call.getInt("id", -1));
                    default -> index.restore(audio(), video() || selected());
                }
                call.resolve(index.snapshot(((MainActivity)getActivity()).mediaClient, !"list".equals(action)));
            } catch (OperationCanceledException e) {
                call.reject("Scan canceled", "CANCELED");
            } catch (SecurityException e) {
                call.reject("Media access was denied. Check Android app permissions.", "DENIED");
            } catch (Exception e) {
                call.reject(e.getMessage() == null ? "Could not read device media." : e.getMessage(), e);
            } finally {
                if (active == signal) active = null;
            }
        });
    }

    @Override protected void handleOnDestroy() {
        if (active != null) active.cancel();
        worker.shutdownNow();
    }
}

