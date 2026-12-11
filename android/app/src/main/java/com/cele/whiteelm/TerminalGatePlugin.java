package com.cele.whiteelm;

import android.content.Intent;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "TerminalGate")
public class TerminalGatePlugin extends Plugin {
    private GateController gate() { return GateController.get(getContext()); }

    @PluginMethod
    public void snapshot(PluginCall call) { run(call, now -> gate().snapshot(now)); }

    @PluginMethod
    public void configure(PluginCall call) {
        run(call, now -> {
            gate().configure(call.getObject("config"), now);
            return changed(now);
        });
    }

    @PluginMethod
    public void startFocus(PluginCall call) { start(call, "focus"); }

    @PluginMethod
    public void startTemporary(PluginCall call) { start(call, "temporary"); }

    private void start(PluginCall call, String kind) {
        run(call, now -> {
            gate().start(kind, call.getString("id"), call.getInt("minutes", 0), call.getString("role"), now);
            return changed(now);
        });
    }

    @PluginMethod
    public void stopTemporary(PluginCall call) {
        run(call, now -> {
            gate().stopTemporary();
            return changed(now);
        });
    }

    @PluginMethod
    public void draw(PluginCall call) {
        run(call, now -> {
            JSObject result = gate().draw(call.getString("id"), call.getData().optLong("at"), call.getString("role"), now);
            GateAccessibilityService.stateChanged();
            return result;
        });
    }

    @PluginMethod
    public void readLibrary(PluginCall call) {
        run(call, now -> new JSObject().put("library", gate().library()));
    }

    @PluginMethod
    public void writeLibrary(PluginCall call) {
        run(call, now -> {
            gate().setLibrary(call.getObject("library"));
            GateAccessibilityService.stateChanged();
            return new JSObject();
        });
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        String kind = call.getString("kind");
        String action = "usage".equals(kind) ? Settings.ACTION_USAGE_ACCESS_SETTINGS : Settings.ACTION_ACCESSIBILITY_SETTINGS;
        getActivity().runOnUiThread(() -> {
            try {
                getActivity().startActivity(new Intent(action));
                call.resolve();
            } catch (RuntimeException error) { call.reject("无法打开系统权限设置。", error); }
        });
    }

    private JSObject changed(long now) {
        GateAccessibilityService.stateChanged();
        return gate().snapshot(now);
    }

    private interface Operation { JSObject apply(long now) throws Exception; }

    private void run(PluginCall call, Operation operation) {
        try { call.resolve(operation.apply(System.currentTimeMillis())); }
        catch (Exception error) { call.reject(error.getMessage() == null ? "门禁操作暂时中断。" : error.getMessage(), error); }
    }
}
