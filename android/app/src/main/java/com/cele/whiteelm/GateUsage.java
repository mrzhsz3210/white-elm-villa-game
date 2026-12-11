package com.cele.whiteelm;

import android.app.AppOpsManager;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.os.Build;
import android.os.Process;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;

final class GateUsage {
    private static final long LOOKBACK = 86_400_000L;
    private final Context context;
    private long fetchedAt;
    private long fetchedFrom;
    private Ledger cache;

    private static final class Interval {
        final long start;
        final Set<String> activities = new HashSet<>();
        Interval(long start) { this.start = start; }
    }

    static final class Ledger {
        final long start;
        final Map<String, Long> totals = new HashMap<>();
        final Map<String, Interval> open = new HashMap<>();
        String foreground;

        Ledger(long start) { this.start = start; }

        void close(String app, long at) {
            Interval interval = open.remove(app);
            if (interval == null) return;
            long used = Math.max(0, at - Math.max(interval.start, start));
            totals.put(app, total(app) + used);
        }

        long used(String app, long now) {
            Interval interval = open.get(app);
            return total(app) +
                (interval == null ? 0L : Math.max(0, now - Math.max(start, interval.start)));
        }

        private long total(String app) {
            Long total = totals.get(app);
            return total == null ? 0L : total;
        }
    }

    GateUsage(Context context) { this.context = context; }

    boolean permitted() {
        AppOpsManager ops = context.getSystemService(AppOpsManager.class);
        if (ops == null) return false;
        int mode = Build.VERSION.SDK_INT >= 29
            ? ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.getPackageName())
            : ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), context.getPackageName());
        return mode == AppOpsManager.MODE_ALLOWED;
    }

    Ledger read(long start, long now) {
        if (!permitted()) { cache = null; return null; }
        if (now <= start) return new Ledger(start);
        if (cache != null && fetchedFrom == start && now >= fetchedAt && now - fetchedAt < 2_000L) return cache;
        Ledger result = scan(start, now);
        fetchedFrom = start;
        fetchedAt = now;
        cache = result;
        return result;
    }

    String foreground(long now) {
        Ledger ledger = permitted() ? scan(now - LOOKBACK, now) : null;
        return ledger == null ? null : ledger.foreground;
    }

    private Ledger scan(long start, long now) {
        UsageStatsManager manager = context.getSystemService(UsageStatsManager.class);
        if (manager == null) return null;
        UsageEvents events;
        try {
            events = manager.queryEvents(Math.max(0, start - LOOKBACK), now);
        } catch (SecurityException error) {
            return null;
        }
        if (events == null) return null;
        Ledger ledger = new Ledger(start);
        UsageEvents.Event event = new UsageEvents.Event();
        while (events.hasNextEvent() && events.getNextEvent(event)) {
            String app = event.getPackageName();
            String activity = event.getClassName();
            long at = event.getTimeStamp();
            switch (event.getEventType()) {
                case UsageEvents.Event.ACTIVITY_RESUMED:
                    if (app == null) break;
                    Interval resumed = ledger.open.get(app);
                    if (resumed == null) {
                        resumed = new Interval(at);
                        ledger.open.put(app, resumed);
                    }
                    resumed.activities.add(activity);
                    ledger.foreground = app;
                    break;
                case UsageEvents.Event.ACTIVITY_PAUSED:
                case UsageEvents.Event.ACTIVITY_STOPPED:
                    Interval interval = ledger.open.get(app);
                    if (interval != null) {
                        interval.activities.remove(activity);
                        if (interval.activities.isEmpty()) ledger.close(app, at);
                    }
                    if (app != null && app.equals(ledger.foreground) && !ledger.open.containsKey(app)) ledger.foreground = null;
                    break;
                case UsageEvents.Event.SCREEN_NON_INTERACTIVE:
                case UsageEvents.Event.KEYGUARD_SHOWN:
                case UsageEvents.Event.DEVICE_SHUTDOWN:
                case UsageEvents.Event.DEVICE_STARTUP:
                    for (String openApp : new HashSet<>(ledger.open.keySet())) ledger.close(openApp, at);
                    ledger.foreground = null;
                    break;
                default:
                    break;
            }
        }
        return ledger;
    }
}
