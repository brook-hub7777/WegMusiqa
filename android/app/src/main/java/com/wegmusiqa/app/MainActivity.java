package com.wegmusiqa.app;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import androidx.activity.EdgeToEdge;
import androidx.activity.SystemBarStyle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    MediaClient mediaClient;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(DeviceMediaPlugin.class);
        super.onCreate(savedInstanceState);
        if (bridge == null) return;
        EdgeToEdge.enable(this, SystemBarStyle.dark(0), SystemBarStyle.dark(0));
        mediaClient = new MediaClient(bridge);
        bridge.setWebViewClient(mediaClient);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override public void handleOnBackPressed() {
                bridge.getWebView().evaluateJavascript(
                    "window.dispatchEvent(new Event('weg-back',{cancelable:true}))",
                    result -> { if (!"false".equals(result)) moveTaskToBack(true); }
                );
            }
        });
    }
}
