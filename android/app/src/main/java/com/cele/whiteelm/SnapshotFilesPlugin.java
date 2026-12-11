package com.cele.whiteelm;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResult;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

@CapacitorPlugin(name = "SnapshotFiles")
public class SnapshotFilesPlugin extends Plugin {
    private static final int MAX_BYTES = 16 * 1024 * 1024;

    @PluginMethod
    public void save(PluginCall call) {
        String text = call.getString("text");
        if (text == null) {
            call.reject("存档为空。");
            return;
        }
        Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType(call.getString("mime", "text/plain"))
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "WhiteElm-snapshot.txt"));
        startActivityForResult(call, intent, "writeSelected");
    }

    @PluginMethod
    public void open(PluginCall call) {
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("*/*");
        startActivityForResult(call, intent, "readSelected");
    }

    @ActivityCallback
    private void writeSelected(PluginCall call, ActivityResult result) {
        Uri file = selected(call, result);
        if (file == null) return;
        try (OutputStream out = getContext().getContentResolver().openOutputStream(file, "wt")) {
            if (out == null) throw new IllegalStateException();
            out.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            call.resolve(new JSObject().put("ok", true));
        } catch (Exception e) {
            call.reject("无法写入选定的文件。", e);
        }
    }

    @ActivityCallback
    private void readSelected(PluginCall call, ActivityResult result) {
        Uri file = selected(call, result);
        if (file == null) return;
        try (InputStream in = getContext().getContentResolver().openInputStream(file)) {
            if (in == null) throw new IllegalStateException();
            ByteArrayOutputStream contents = new ByteArrayOutputStream();
            byte[] buffer = new byte[8192];
            int count;
            while ((count = in.read(buffer)) != -1) {
                if (contents.size() + count > MAX_BYTES) {
                    call.reject("存档文件超过 16 MB。");
                    return;
                }
                contents.write(buffer, 0, count);
            }
            call.resolve(new JSObject().put("ok", true).put("text", contents.toString("UTF-8")));
        } catch (Exception e) {
            call.reject("无法读取选定的文件。", e);
        }
    }

    private Uri selected(PluginCall call, ActivityResult result) {
        if (call == null) return null;
        Uri file = result.getData() == null ? null : result.getData().getData();
        if (result.getResultCode() == Activity.RESULT_OK && file != null) return file;
        call.resolve(new JSObject().put("ok", false));
        return null;
    }
}
