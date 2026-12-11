package com.cele.whiteelm;

import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.net.Uri;
import android.os.PowerManager;
import android.provider.Settings;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import org.json.JSONObject;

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
    public void resetQuotaUsage(PluginCall call) {
        run(call, now -> {
            gate().resetQuotaUsage(now);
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
    public void restoreSetup(PluginCall call) {
        run(call, now -> {
            gate().restoreSetup(call.getObject("config"), call.getObject("library"), call.getObject("local"), now);
            GateAccessibilityService.stateChanged();
            return new JSObject();
        });
    }

    @PluginMethod
    public void readLocalRestore(PluginCall call) {
        run(call, now -> {
            JSONObject local = gate().localRestore();
            return new JSObject().put("local", local == null ? JSONObject.NULL : local);
        });
    }

    @PluginMethod
    public void saveLocalRestore(PluginCall call) {
        run(call, now -> {
            gate().saveLocalRestore(call.getObject("local"));
            return new JSObject();
        });
    }

    @PluginMethod
    public void openSettings(PluginCall call) {
        Intent intent;
        switch (call.getString("kind", "")) {
            case "usage": intent = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS); break;
            case "service": intent = new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS); break;
            case "battery":
                PowerManager power = getContext().getSystemService(PowerManager.class);
                String packageName = getContext().getPackageName();
                intent = power != null && !power.isIgnoringBatteryOptimizations(packageName)
                    ? new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.fromParts("package", packageName, null))
                    : new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS);
                break;
            case "app":
                intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.fromParts("package", getContext().getPackageName(), null));
                break;
            default: call.reject("未知的手机设置。"); return;
        }
        getActivity().runOnUiThread(() -> {
            try {
                getActivity().startActivity(intent);
                call.resolve();
            } catch (ActivityNotFoundException error) {
                if (Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS.equals(intent.getAction())) {
                    try {
                        getActivity().startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
                        call.resolve();
                        return;
                    } catch (RuntimeException unavailable) {
                        call.reject("此手机未提供电池设置入口。请在系统设置中搜索。", unavailable);
                        return;
                    }
                }
                call.reject("此手机未提供该设置入口。请在系统设置中搜索对应选项。", error);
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
