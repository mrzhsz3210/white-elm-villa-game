package com.cele.whiteelm;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(SnapshotFilesPlugin.class);
        registerPlugin(TerminalGatePlugin.class);
        super.onCreate(savedInstanceState);
    }
}
