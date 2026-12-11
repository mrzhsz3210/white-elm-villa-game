package com.cele.whiteelm;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    private static final String CANCEL_OPEN_DIALOG = """
        (() => {
            const dialogs = document.querySelectorAll('dialog[open]');
            const dialog = dialogs[dialogs.length - 1];
            if (!dialog) return false;
            dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
            return true;
        })()
        """;

    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SnapshotFilesPlugin.class);
        registerPlugin(TerminalGatePlugin.class);
        super.onCreate(savedInstanceState);
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null) {
                    defaultBack();
                    return;
                }
                getBridge().getWebView().evaluateJavascript(CANCEL_OPEN_DIALOG, handled -> {
                    if (!"true".equals(handled)) defaultBack();
                });
            }

            private void defaultBack() {
                setEnabled(false);
                try { getOnBackPressedDispatcher().onBackPressed(); }
                finally { setEnabled(true); }
            }
        });
    }
}
