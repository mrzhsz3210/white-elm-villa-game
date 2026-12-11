package com.cele.whiteelm;

import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.provider.AlarmClock;
import android.provider.ContactsContract;
import android.provider.Settings;
import android.provider.Telephony;
import android.telecom.TelecomManager;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

final class GateApps {
    static final class Entry {
        final String id;
        final String name;
        final boolean protectedApp;

        Entry(String id, String name, boolean protectedApp) {
            this.id = id;
            this.name = name;
            this.protectedApp = protectedApp;
        }
    }

    private final Context context;
    private long checkedAt;
    private Map<String, Entry> cache = new LinkedHashMap<>();

    GateApps(Context context) {
        this.context = context;
    }

    Map<String, Entry> list(long now) {
        if (checkedAt > 0 && now >= checkedAt && now - checkedAt < 3_000L) return cache;
        PackageManager manager = context.getPackageManager();
        Set<String> protectedApps = new HashSet<>();
        protectedApps.add(context.getPackageName());
        TelecomManager telecom = context.getSystemService(TelecomManager.class);
        if (telecom != null) protectedApps.add(telecom.getDefaultDialerPackage());
        protectedApps.add(Telephony.Sms.getDefaultSmsPackage(context));
        for (Intent intent : new Intent[] {
            new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME),
            new Intent(Intent.ACTION_DIAL, Uri.parse("tel:")),
            new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:")),
            new Intent(Intent.ACTION_VIEW, ContactsContract.Contacts.CONTENT_URI),
            new Intent(AlarmClock.ACTION_SHOW_ALARMS),
            new Intent(AlarmClock.ACTION_SET_ALARM),
            new Intent(Settings.ACTION_SETTINGS),
        }) {
            for (ResolveInfo info : manager.queryIntentActivities(intent, 0)) {
                protectedApps.add(info.activityInfo.packageName);
            }
        }
        Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
        List<Entry> apps = new ArrayList<>();
        for (ResolveInfo info : manager.queryIntentActivities(launcher, 0)) {
            ApplicationInfo app = info.activityInfo.applicationInfo;
            if (!app.enabled || !info.activityInfo.enabled) continue;
            boolean system = (app.flags & (ApplicationInfo.FLAG_SYSTEM | ApplicationInfo.FLAG_UPDATED_SYSTEM_APP)) != 0;
            apps.add(new Entry(app.packageName, app.loadLabel(manager).toString(), system || protectedApps.contains(app.packageName)));
        }
        Collections.sort(apps, (left, right) -> left.name.compareTo(right.name));
        Map<String, Entry> indexed = new LinkedHashMap<>();
        for (Entry app : apps) indexed.put(app.id, app);
        cache = indexed;
        checkedAt = now;
        return cache;
    }
}
