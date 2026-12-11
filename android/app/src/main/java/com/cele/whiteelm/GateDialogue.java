package com.cele.whiteelm;

import android.content.Context;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class GateDialogue {
    private static final String ASSETS = "public/terminal-dialogue/";
    private static final Pattern TOKEN = Pattern.compile("\\{([^{}]*)\\}");
    private final Map<String, JSONObject> events = new HashMap<>();
    private final Map<String, JSONObject> examples = new HashMap<>();

    static final class Text {
        final String role;
        final String name;
        final String action;
        final String line;
        final String details;

        Text(String role, String name, String action, String line, String details) {
            this.role = role;
            this.name = name;
            this.action = action;
            this.line = line;
            this.details = details;
        }
    }

    GateDialogue(Context context) throws IOException, JSONException {
        JSONObject catalog = read(context, "events.json");
        JSONArray listing = catalog.getJSONArray("events");
        for (int index = 0; index < listing.length(); index++) {
            JSONObject event = listing.getJSONObject(index);
            events.put(event.getString("key"), event);
        }
        JSONArray roles = catalog.getJSONArray("roles");
        for (int index = 0; index < roles.length(); index++) {
            String role = roles.getString(index);
            examples.put(role, read(context, "examples/" + role + ".json"));
        }
    }

    Text resolve(JSONObject scene, JSONObject library) {
        String role = scene.optString("role", "myrrh");
        String key = scene.optString("key");
        JSONObject packs = library.optJSONObject("packs");
        JSONObject custom = packs.optJSONObject(role);
        JSONObject example = examples.get(role);
        JSONObject pack = custom == null ? example : custom;
        JSONObject event = events.get(key);
        String name = pack.optString("name");
        JSONArray choices = variants(custom, key);
        if (choices == null) choices = variants(example, key);
        if (choices == null || choices.length() == 0) {
            return new Text(role, name, name + "查看终端。", event.optString("label", "状态已更新") + "。", "");
        }
        int index = (int) ((scene.optString("id").hashCode() & 0xffffffffL) % choices.length());
        JSONObject variant = choices.optJSONObject(index);
        JSONArray allowed = event.optJSONArray("variables");
        JSONObject variables = scene.optJSONObject("variables");
        String address = pack.optString("address");
        String action = expand(variant.optString("action"), variables, address, allowed);
        String line = expand(variant.optString("line"), variables, address, allowed);
        StringBuilder details = new StringBuilder();
        JSONArray reactions = variant.optJSONArray("reactions");
        for (int position = 0; reactions != null && position < reactions.length(); position++) {
            JSONObject reaction = reactions.optJSONObject(position);
            String otherRole = reaction.optString("role");
            JSONObject companion = packs.optJSONObject(otherRole);
            if (companion == null) companion = examples.get(otherRole);
            details.append(companion.optString("name")).append("　")
                .append(expand(reaction.optString("action"), variables, address, allowed));
            if (reaction.has("line")) details.append("“").append(expand(reaction.optString("line"), variables, address, allowed)).append("”");
            details.append('\n');
        }
        details.append(expand(variant.optString("afterAction"), variables, address, allowed));
        return new Text(role, name, action, line, details.toString().trim());
    }

    private static JSONArray variants(JSONObject pack, String key) {
        JSONObject entries = pack == null ? null : pack.optJSONObject("events");
        return entries == null ? null : entries.optJSONArray(key);
    }

    private static String expand(String source, JSONObject variables, String address, JSONArray allowed) {
        Matcher matcher = TOKEN.matcher(source);
        StringBuffer rendered = new StringBuffer();
        while (matcher.find()) {
            String key = matcher.group(1);
            String replacement = "—";
            for (int index = 0; index < allowed.length(); index++) {
                if (key.equals(allowed.optString(index))) {
                    replacement = "address".equals(key) ? address : variables.optString(key, "—");
                    break;
                }
            }
            matcher.appendReplacement(rendered, Matcher.quoteReplacement(replacement));
        }
        matcher.appendTail(rendered);
        return rendered.toString();
    }

    private static JSONObject read(Context context, String name) throws IOException, JSONException {
        try (InputStream bytes = context.getAssets().open(ASSETS + name);
             ByteArrayOutputStream output = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[8192];
            int count;
            while ((count = bytes.read(buffer)) != -1) output.write(buffer, 0, count);
            return new JSONObject(new String(output.toByteArray(), StandardCharsets.UTF_8));
        }
    }
}
