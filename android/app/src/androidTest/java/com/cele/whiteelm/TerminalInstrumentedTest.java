package com.cele.whiteelm;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertTrue;
import static org.junit.Assert.fail;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.SystemClock;
import androidx.test.core.app.ActivityScenario;
import androidx.test.ext.junit.runners.AndroidJUnit4;
import androidx.test.filters.SdkSuppress;
import androidx.test.platform.app.InstrumentationRegistry;
import java.io.InputStream;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.Test;
import org.junit.runner.RunWith;

@RunWith(AndroidJUnit4.class)
public class TerminalInstrumentedTest {
    @Test
    public void offlinePackageContainsWebAppAndNativeDialogue() throws Exception {
        Context app = InstrumentationRegistry.getInstrumentation().getTargetContext();
        assertEquals("com.cele.whiteelm", app.getPackageName());
        assertEquals(PackageManager.PERMISSION_DENIED,
                app.getPackageManager().checkPermission(Manifest.permission.INTERNET, app.getPackageName()));
        try (InputStream html = app.getAssets().open("public/index.html")) {
            assertTrue("Empty terminal entry point", html.read() != -1);
        }
        // Parse the event catalog and every bundled example through the production reader.
        new GateDialogue(app);
    }

    // The stock API 29 image has an older WebView than the frontend's Chrome 87 target.
    @Test
    @SdkSuppress(minSdkVersion = 35)
    public void terminalRendersInsideTheNativeWebView() throws Exception {
        try (ActivityScenario<MainActivity> window = ActivityScenario.launch(MainActivity.class)) {
            long deadline = SystemClock.elapsedRealtime() + 45_000;
            while (SystemClock.elapsedRealtime() < deadline) {
                AtomicBoolean ready = new AtomicBoolean();
                CountDownLatch result = new CountDownLatch(1);
                window.onActivity(activity -> {
                    assertNotNull(activity.getBridge());
                    activity.getBridge().getWebView().evaluateJavascript(
                            "!!(document.querySelector('#root h1') && "
                            + "document.querySelector('nav[aria-label=终端导航] button[aria-current=page]'))",
                            value -> {
                                ready.set("true".equals(value));
                                result.countDown();
                            });
                });
                if (result.await(2, TimeUnit.SECONDS) && ready.get()) return;
                SystemClock.sleep(250);
            }
            fail("The terminal heading and active navigation button did not render");
        }
    }
}
