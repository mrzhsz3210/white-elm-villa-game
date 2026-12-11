package com.cele.whiteelm;

import android.accessibilityservice.AccessibilityServiceInfo;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.PowerManager;
import android.view.accessibility.AccessibilityManager;
import com.getcapacitor.JSObject;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import java.security.SecureRandom;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Date;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;

final class GateController {
    static final long MINUTE = 60_000L;
    private static final long LOCK_TIME = 15 * MINUTE;
    private static GateController instance;
    private final Context context;
    private final SharedPreferences prefs;
    private final GateApps apps;
    private final GateUsage usage;
    private final SecureRandom random = new SecureRandom();
    private JSObject state;
    private JSONObject library;
    private JSObject lastEvent;
    private long lastEventAt;
    private final Map<String, Long> warnedWindow = new HashMap<>();
    private Hint pendingHint;

    static synchronized GateController get(Context context) {
        if (instance == null) instance = new GateController(context.getApplicationContext());
        return instance;
    }

    private GateController(Context context) {
        this.context = context;
        prefs = context.getSharedPreferences("white-elm.terminal.gate.v1", Context.MODE_PRIVATE);
        apps = new GateApps(context);
        usage = new GateUsage(context);
    }

    private JSObject state() {
        if (state != null) return state;
        String saved = prefs.getString("sessions", null);
        try {
            state = saved == null ? new JSObject().put("config", new JSObject()
                .put("schedule", new JSObject().put("enabled", true).put("from", 1320).put("to", 420))
                .put("quotas", new JSObject()).put("protectedApps", new JSONArray()))
                .put("draws", new JSObject()) : new JSObject(saved);
            return state;
        } catch (JSONException error) {
            throw new IllegalStateException("原生门禁记录无法读取。", error);
        }
    }

    private JSObject editingState() {
        try { return new JSObject(state().toString()); }
        catch (JSONException error) { throw new IllegalStateException("门禁记录无法复制。", error); }
    }

    private void save(JSObject next) {
        if (!prefs.edit().putString("sessions", next.toString()).commit()) throw new IllegalStateException("无法保存门禁记录。");
        state = next;
    }

    synchronized void resetQuotaUsage(long now) {
        save(editingState().put("quotaResetAt", Math.max(now, state().optLong("quotaResetAt"))));
        warnedWindow.clear();
        pendingHint = null;
        if (lastEvent != null && ("gate.warning".equals(lastEvent.optString("key")) ||
            "gate.app_first_release".equals(lastEvent.optString("key")) ||
            "gate.blocked".equals(lastEvent.optString("key")))) lastEvent = null;
    }

    private static long quotaStart(JSONObject saved, long periodStart) {
        return Math.max(periodStart, saved.optLong("quotaResetAt"));
    }

    synchronized JSONObject library() {
        if (library != null) return library;
        try {
            library = new JSONObject(prefs.getString("library", "{\"duty\":\"myrrh\",\"packs\":{}}"));
            return library;
        } catch (JSONException error) {
            throw new IllegalStateException("角色包存储无法读取。", error);
        }
    }

    synchronized void setLibrary(JSONObject value) {
        if (value == null || !validRole(value.optString("duty")) || value.optJSONObject("packs") == null) {
            throw new IllegalArgumentException("值班配置无效。");
        }
        if (!prefs.edit().putString("library", value.toString()).commit()) throw new IllegalStateException("无法保存角色包。");
        library = value;
    }

    synchronized String foreground(long now) { return usage.foreground(now); }

    static final class Hint {
        final String summary;
        final JSObject scene;
        Hint(String summary, JSObject scene) { this.summary = summary; this.scene = scene; }
    }

    synchronized Hint takeHint() {
        Hint hint = pendingHint;
        pendingHint = null;
        return hint;
    }

    private boolean serviceEnabled() {
        AccessibilityManager manager = context.getSystemService(AccessibilityManager.class);
        if (manager == null) return false;
        ComponentName target = new ComponentName(context, GateAccessibilityService.class);
        for (AccessibilityServiceInfo service : manager.getEnabledAccessibilityServiceList(AccessibilityServiceInfo.FEEDBACK_ALL_MASK)) {
            if (target.equals(ComponentName.unflattenFromString(service.getId()))) return true;
        }
        return false;
    }

    private boolean ready() {
        return usage.permitted() && serviceEnabled() && GateAccessibilityService.connected();
    }

    synchronized JSObject snapshot(long now) {
        JSObject saved = state();
        JSONObject config = saved.optJSONObject("config");
        JSONObject scheduled = schedule(config.optJSONObject("schedule"), now);
        JSONObject temporary = saved.optJSONObject("temporary");
        JSONObject window = scheduled == null ? active(temporary, now) : scheduled;
        boolean haveUsage = usage.permitted();
        boolean enabled = serviceEnabled();
        boolean connected = GateAccessibilityService.connected();
        PowerManager power = context.getSystemService(PowerManager.class);
        Object batteryOptimizationExempt = power == null ? JSONObject.NULL :
            power.isIgnoringBatteryOptimizations(context.getPackageName());
        long usageStart = quotaStart(saved, window == null ? localTime(now, 0, 0) : window.optLong("start"));
        GateUsage.Ledger ledger = haveUsage ? usage.read(usageStart, now) : null;
        boolean available = haveUsage && enabled && connected && ledger != null;
        if (available && !prefs.getBoolean("everReady", false)) prefs.edit().putBoolean("everReady", true).apply();
        String health = available ? "ready" : prefs.getBoolean("everReady", false) || enabled ? "interrupted" : haveUsage ? "stats" : "setup";
        JSONArray listed = new JSONArray();
        for (GateApps.Entry app : apps.list(now).values()) {
            listed.put(new JSObject().put("id", app.id).put("name", app.name)
                .put("protected", app.protectedApp)
                .put("usedMs", ledger == null ? JSONObject.NULL : ledger.used(app.id, now)));
        }
        JSONArray locks = new JSONArray();
        for (JSONObject lock : liveLocks(saved, now)) locks.put(lock);
        return new JSObject().put("health", health).put("usageAccess", haveUsage).put("serviceEnabled", enabled)
            .put("serviceConnected", connected).put("batteryOptimizationExempt", batteryOptimizationExempt)
            .put("quotaResetAt", nullable(saved.opt("quotaResetAt")))
            .put("config", config).put("apps", listed)
            .put("focus", nullable(saved.optJSONObject("focus"))).put("temporary", nullable(temporary))
            .put("scheduled", nullable(scheduled)).put("locks", locks)
            .put("event", nullable(now - lastEventAt <= 2 * MINUTE ? lastEvent : null));
    }

    synchronized void configure(JSONObject config, long now) {
        JSObject saved = state();
        if (active(saved.optJSONObject("focus"), now) != null || !liveLocks(saved, now).isEmpty()) {
            throw new IllegalStateException("锁定到期后可修改管控清单。");
        }
        if (config == null) throw new IllegalArgumentException("请选择管控配置。");
        JSONObject schedule = config.optJSONObject("schedule");
        JSONObject quotas = config.optJSONObject("quotas");
        JSONArray whitelist = config.optJSONArray("protectedApps");
        if (schedule == null || quotas == null || whitelist == null || !(schedule.opt("enabled") instanceof Boolean) ||
            !validMinutes(schedule.opt("from"), 0, 1439) || !validMinutes(schedule.opt("to"), 0, 1439) ||
            schedule.optInt("from") == schedule.optInt("to")) {
            throw new IllegalArgumentException("排班或配额配置无效。");
        }
        Map<String, GateApps.Entry> available = apps.list(now);
        JSONObject previousQuotas = saved.optJSONObject("config").optJSONObject("quotas");
        for (Iterator<String> ids = quotas.keys(); ids.hasNext();) {
            String id = ids.next();
            GateApps.Entry app = available.get(id);
            if (!validMinutes(quotas.opt(id), 1, 1440) ||
                (app == null && !previousQuotas.has(id)) ||
                (app != null && app.protectedApp && !previousQuotas.has(id))) {
                throw new IllegalArgumentException("此应用无法加入管控：" + id);
            }
        }
        for (int index = 0; index < whitelist.length(); index++) {
            if (!(whitelist.opt(index) instanceof String)) throw new IllegalArgumentException("白名单格式无效。");
        }
        save(editingState().put("config", config));
    }

    synchronized void start(String kind, String id, int minutes, String role, long now) {
        checkRequest(id, role);
        if (minutes < 1 || minutes > 1440) throw new IllegalArgumentException("时长应在 1–1440 分钟内。");
        JSONObject previous = state().optJSONObject(kind);
        if (active(previous, now) != null || (previous != null && id.equals(previous.optString("id")))) return;
        if ("focus".equals(kind) && !ready()) throw new IllegalStateException("拦截服务尚未就绪。");
        save(editingState().put(kind, new JSObject().put("id", id).put("role", role)
            .put("start", now).put("end", now + minutes * MINUTE)));
    }

    synchronized void stopTemporary() {
        save(editingState().put("temporary", JSONObject.NULL));
    }

    synchronized JSObject draw(String id, long occurredAt, String role, long now) throws JSONException {
        checkRequest(id, role);
        JSObject saved = state();
        JSONObject existing = saved.optJSONObject("draws").optJSONObject(id);
        if (existing != null) return JSObject.fromJSONObject(existing.optJSONObject("result"));
        long end = occurredAt + LOCK_TIME;
        JSObject result = new JSObject();
        JSObject lock = null;
        if (occurredAt <= 0 || occurredAt > now || now >= end || !ready()) {
            result.put("status", "failed");
        } else {
            JSONObject config = saved.optJSONObject("config");
            JSONObject quotaWindow = schedule(config.optJSONObject("schedule"), now);
            if (quotaWindow == null) quotaWindow = active(saved.optJSONObject("temporary"), now);
            GateUsage.Ledger ledger = quotaWindow == null ? null : usage.read(quotaStart(saved, quotaWindow.optLong("start")), now);
            List<GateApps.Entry> candidates = new ArrayList<>();
            if (active(saved.optJSONObject("focus"), now) == null) {
                List<JSONObject> locks = liveLocks(saved, now);
                for (GateApps.Entry app : apps.list(now).values()) {
                    int quota = config.optJSONObject("quotas").optInt(app.id);
                    if (protectedApp(app, config) || quota <= 0 || singleLock(locks, app.id) != null) continue;
                    if (ledger != null && ledger.used(app.id, now) >= quota * MINUTE) continue;
                    candidates.add(app);
                }
            }
            if (candidates.isEmpty()) result.put("status", "empty");
            else {
                GateApps.Entry app = candidates.get(random.nextInt(candidates.size()));
                lock = new JSObject().put("id", id).put("role", role).put("appId", app.id).put("appName", app.name)
                    .put("start", occurredAt).put("end", end);
                result.put("status", "locked").put("appId", app.id).put("appName", app.name).put("endsAt", end);
            }
        }
        JSObject next = editingState();
        next.optJSONObject("draws").put(id, new JSObject().put("result", result).put("lock", nullable(lock)));
        save(next);
        return result;
    }

    static final class Block {
        final JSObject scene;
        final String name;
        final String reason;
        final long until;
        Block(JSObject scene, String name, String reason, long until) {
            this.scene = scene;
            this.name = name;
            this.reason = reason;
            this.until = until;
        }
    }

    synchronized Block block(String appId, long now) {
        if (appId == null || !ready()) return null;
        GateApps.Entry app = apps.list(now).get(appId);
        JSObject saved = state();
        JSONObject config = saved.optJSONObject("config");
        if (app == null || protectedApp(app, config)) return null;
        int quota = config.optJSONObject("quotas").optInt(appId);
        if (quota <= 0) return null;
        String role = library().optString("duty", "myrrh");
        JSONObject focus = active(saved.optJSONObject("focus"), now);
        if (focus != null) {
            long end = focus.optLong("end");
            return block("gate.focus_blocked", "focus:" + focus.optString("id") + ":" + appId, role, app, "手动反锁", end, now,
                new JSObject().put("app", app.name).put("scope", "娱乐").put("remaining", clock(end - now)).put("endsAt", deadline(end)));
        }
        JSONObject single = singleLock(liveLocks(saved, now), appId);
        if (single != null) {
            long end = single.optLong("end");
            return block("smoke.lock_blocked", "draw:" + single.optString("id") + ":" + appId, role, app, "抽签锁定", end, now,
                new JSObject().put("drawApp", app.name).put("singleLockRemaining", clock(end - now)).put("singleLockUntil", deadline(end)));
        }
        JSONObject window = schedule(config.optJSONObject("schedule"), now);
        if (window == null) window = active(saved.optJSONObject("temporary"), now);
        if (window == null) return null;
        long start = quotaStart(saved, window.optLong("start"));
        GateUsage.Ledger ledger = usage.read(start, now);
        if (ledger == null) return null;
        long used = ledger.used(appId, now);
        long remaining = quota * MINUTE - used;
        if (remaining > 0) {
            if (remaining <= 5 * MINUTE) {
                if (!Long.valueOf(start).equals(warnedWindow.put(appId, start))) {
                    hint("gate.warning", "warning:" + start + ":" + appId, role, app, quota, remaining, now);
                }
            } else {
                String released = "firstRelease:" + appId;
                if (prefs.getLong(released, 0L) != start && prefs.edit().putLong(released, start).commit()) {
                    hint("gate.app_first_release", "release:" + start + ":" + appId, role, app, quota, remaining, now);
                }
            }
            return null;
        }
        return block("gate.blocked", "quota:" + start + ":" + appId, role, app, "本时段配额用完", window.optLong("end"), now,
            new JSObject().put("app", app.name).put("quota", duration(quota * MINUTE)).put("used", duration(used)));
    }

    private void hint(String key, String id, String role, GateApps.Entry app, int quota, long remaining, long now) {
        String left = clock(remaining);
        lastEventAt = now;
        lastEvent = event(key, id, role, new JSObject()
            .put("app", app.name).put("remaining", left).put("quota", duration(quota * MINUTE)));
        pendingHint = new Hint(app.name + " · 配额剩余 " + left, lastEvent);
    }

    private Block block(String key, String id, String role, GateApps.Entry app, String reason, long end, long now, JSObject variables) {
        lastEventAt = now;
        lastEvent = event(key, id, role, variables);
        return new Block(lastEvent, app.name, reason, end);
    }

    private static JSObject event(String key, String id, String role, JSObject variables) {
        return new JSObject().put("key", key).put("id", id).put("role", role).put("variables", variables);
    }

    private static JSONObject schedule(JSONObject schedule, long now) {
        if (!schedule.optBoolean("enabled")) return null;
        int from = schedule.optInt("from");
        int to = schedule.optInt("to");
        boolean crossesMidnight = to < from;
        boolean previous = crossesMidnight && now < localTime(now, from, 0);
        return active(new JSObject().put("start", localTime(now, from, previous ? -1 : 0))
            .put("end", localTime(now, to, crossesMidnight && !previous ? 1 : 0)), now);
    }

    private static long localTime(long now, int minutes, int dayShift) {
        Calendar calendar = Calendar.getInstance();
        calendar.setTimeInMillis(now);
        calendar.add(Calendar.DAY_OF_YEAR, dayShift);
        calendar.set(Calendar.HOUR_OF_DAY, minutes / 60);
        calendar.set(Calendar.MINUTE, minutes % 60);
        calendar.set(Calendar.SECOND, 0);
        calendar.set(Calendar.MILLISECOND, 0);
        return calendar.getTimeInMillis();
    }

    private static boolean protectedApp(GateApps.Entry app, JSONObject config) {
        if (app.protectedApp) return true;
        JSONArray list = config.optJSONArray("protectedApps");
        for (int index = 0; index < list.length(); index++) if (app.id.equals(list.optString(index))) return true;
        return false;
    }

    private static List<JSONObject> liveLocks(JSONObject state, long now) {
        List<JSONObject> locks = new ArrayList<>();
        JSONObject draws = state.optJSONObject("draws");
        for (Iterator<String> ids = draws.keys(); ids.hasNext();) {
            JSONObject lock = active(draws.optJSONObject(ids.next()).optJSONObject("lock"), now);
            if (lock != null) locks.add(lock);
        }
        return locks;
    }

    private static JSONObject singleLock(List<JSONObject> locks, String app) {
        for (JSONObject lock : locks) if (app.equals(lock.optString("appId"))) return lock;
        return null;
    }

    private static JSONObject active(JSONObject window, long now) {
        return window != null && now >= window.optLong("start") && now < window.optLong("end") ? window : null;
    }

    private static Object nullable(Object value) { return value == null ? JSONObject.NULL : value; }
    private static boolean validMinutes(Object value, int min, int max) {
        if (!(value instanceof Number)) return false;
        double number = ((Number) value).doubleValue();
        return min <= number && number <= max && number == Math.floor(number);
    }

    private static void checkRequest(String id, String role) {
        if (id == null || !id.matches("[a-f0-9]{32}") || !validRole(role)) throw new IllegalArgumentException("请求编号或角色无效。");
    }

    static boolean validRole(String role) {
        return "myrrh".equals(role) || "tonka".equals(role) || "fennel".equals(role);
    }

    static String deadline(long end) { return new SimpleDateFormat("MM/dd HH:mm", Locale.ROOT).format(new Date(end)); }

    static String clock(long ms) {
        long seconds = Math.max(0L, (ms + 999L) / 1000L);
        return String.format(Locale.ROOT, "%02d:%02d", seconds / 60, seconds % 60);
    }

    private static String duration(long ms) {
        long seconds = Math.max(0L, (ms + 999L) / 1000L);
        StringBuilder label = new StringBuilder();
        if (seconds >= 3600) label.append(seconds / 3600).append(" 小时 ");
        if (seconds % 3600 >= 60) label.append(seconds % 3600 / 60).append(" 分 ");
        if (seconds % 60 != 0 || label.length() == 0) label.append(seconds % 60).append(" 秒");
        return label.toString().trim();
    }
}
