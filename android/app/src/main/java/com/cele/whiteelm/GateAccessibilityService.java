package com.cele.whiteelm;

import android.accessibilityservice.AccessibilityService;
import android.app.KeyguardManager;
import android.content.Intent;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.PixelFormat;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.text.TextUtils;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;
import org.json.JSONObject;
import java.io.IOException;
import java.io.InputStream;

public class GateAccessibilityService extends AccessibilityService {
    private static volatile GateAccessibilityService current;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final Runnable tick = () -> refresh();
    private final Runnable dismissHint = this::hideHint;
    private GateController gate;
    private GateDialogue dialogue;
    private WindowManager windows;
    private String foreground;
    private View overlay;
    private View hintView;
    private String overlayId;
    private TextView timer;
    private TextView action;
    private TextView line;
    private TextView details;
    private volatile boolean failed;

    static boolean connected() {
        GateAccessibilityService service = current;
        return service != null && !service.failed;
    }

    static void stateChanged() {
        GateAccessibilityService service = current;
        if (service != null) service.handler.post(service.tick);
    }

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        gate = GateController.get(this);
        windows = getSystemService(WindowManager.class);
        failed = false;
        current = this;
        try { dialogue = new GateDialogue(this); }
        catch (Exception error) { Log.w("WhiteElmGate", "Dialogue assets unavailable."); }
        foreground = gate.foreground(System.currentTimeMillis());
        refresh();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (gate == null || event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        CharSequence name = event.getPackageName();
        if (name == null) return;
        // Adding the overlay also produces window events from our own package.
        if ((overlay != null || hintView != null) && getPackageName().contentEquals(name) && !MainActivity.class.getName().contentEquals(
            event.getClassName() == null ? "" : event.getClassName())) return;
        if (!name.toString().equals(foreground)) hideHint();
        foreground = name.toString();
        failed = false;
        refresh();
    }

    private void refresh() {
        handler.removeCallbacks(tick);
        if (current != this) return;
        PowerManager power = getSystemService(PowerManager.class);
        KeyguardManager keyguard = getSystemService(KeyguardManager.class);
        try {
            long now = System.currentTimeMillis();
            boolean visible = power != null && power.isInteractive() && (keyguard == null || !keyguard.isKeyguardLocked());
            GateController.Block block = visible ? gate.block(foreground, now) : null;
            if (block == null) hide();
            else show(block, now);
            GateController.Hint hint = gate.takeHint();
            if (!visible || block != null) hideHint();
            else if (hint != null) showHint(hint);
        } catch (RuntimeException error) {
            failed = true;
            hide();
            hideHint();
            Log.w("WhiteElmGate", "Gate overlay interrupted.", error);
        }
        if (foreground != null && !foreground.equals(getPackageName())) handler.postDelayed(tick, 750L);
    }

    private void showHint(GateController.Hint hint) {
        hideHint();
        GateDialogue.Text text = speech(hint.scene);
        String message = text == null ? hint.summary : hint.summary + "\n" + text.name + "：" + text.line;
        TextView view = label(message, 15, 0xfff7efff, false);
        view.setGravity(Gravity.START);
        view.setMaxLines(5);
        view.setEllipsize(TextUtils.TruncateAt.END);
        view.setPadding(dp(16), dp(11), dp(16), dp(11));
        GradientDrawable background = new GradientDrawable();
        background.setColor(0xff21182d);
        background.setCornerRadius(dp(15));
        background.setStroke(dp(1), 0xff594768);
        view.setBackground(background);
        int width = Math.min(dp(420), getResources().getDisplayMetrics().widthPixels - dp(24));
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(width, -2,
            WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY, WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE |
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE | WindowManager.LayoutParams.FLAG_SECURE, PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL;
        params.y = dp(66);
        params.setTitle("白榆轻提示");
        try {
            windows.addView(view, params);
            hintView = view;
            handler.postDelayed(dismissHint, 5_000L);
        } catch (RuntimeException error) {
            Toast.makeText(this, hint.summary, Toast.LENGTH_SHORT).show();
        }
    }

    private void hideHint() {
        handler.removeCallbacks(dismissHint);
        if (hintView == null) return;
        try { windows.removeViewImmediate(hintView); }
        catch (IllegalArgumentException alreadyRemoved) { /* The system can remove it during unbind. */ }
        hintView = null;
    }

    private void show(GateController.Block block, long now) {
        String id = block.scene.optString("id") + ":" + block.scene.optString("role");
        GateDialogue.Text text = speech(block.scene);
        if (!id.equals(overlayId) || overlay == null) {
            hide();
            FrameLayout root = new FrameLayout(this);
            root.setBackgroundColor(Color.rgb(11, 8, 17));
            boolean illustrated = addIllustration(root, block.scene);
            ScrollView screen = new ScrollView(this);
            screen.setFillViewport(true);
            root.addView(screen, new FrameLayout.LayoutParams(-1, -1));
            LinearLayout card = new LinearLayout(this);
            card.setOrientation(LinearLayout.VERTICAL);
            card.setPadding(dp(24), dp(36), dp(24), dp(30));
            card.setGravity(illustrated ? Gravity.BOTTOM | Gravity.CENTER_HORIZONTAL : Gravity.CENTER);
            screen.addView(card, new ScrollView.LayoutParams(-1, -2));
            TextView reason = label(block.reason, 14, 0xffff8eaa, false);
            card.addView(reason);
            card.addView(label(block.name, 28, 0xfff7efff, true));
            timer = label("", 19, 0xffe1d5f2, false);
            card.addView(timer);
            if (text != null) {
                LinearLayout beat = new LinearLayout(this);
                beat.setOrientation(LinearLayout.VERTICAL);
                beat.setPadding(dp(16), dp(12), dp(16), dp(14));
                GradientDrawable background = new GradientDrawable();
                background.setColor(0xff21182d);
                background.setCornerRadius(dp(18));
                background.setStroke(dp(1), 0xff493857);
                beat.setBackground(background);
                LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(-1, -2);
                params.setMargins(0, dp(24), 0, dp(18));
                card.addView(beat, params);
                int accent = "fennel".equals(text.role) ? 0xffe0e6ee : "tonka".equals(text.role) ? 0xffd8b4fe : 0xffc4b5fd;
                beat.addView(label(text.name, 14, accent, false));
                action = label("", 15, 0xffd0c0dd, true);
                beat.addView(action);
                line = label("", 19, 0xfff7efff, true);
                beat.addView(line);
                details = label("", 14, 0xffd0c0dd, true);
                beat.addView(details);
            }
            button(card, "返回桌面", () -> {
                if (performGlobalAction(GLOBAL_ACTION_HOME)) { foreground = null; hide(); }
            });
            button(card, "打开白榆终端", () -> {
                startActivity(new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP));
                foreground = getPackageName();
                hide();
            });
            WindowManager.LayoutParams window = new WindowManager.LayoutParams(-1, -1,
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_SECURE | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                PixelFormat.OPAQUE);
            window.setTitle("白榆门禁");
            windows.addView(root, window);
            overlay = root;
            overlayId = id;
        }
        timer.setText(GateController.clock(block.until - now) + "  ·  截至 " + GateController.deadline(block.until));
        if (line != null && text != null) {
            action.setText(text.action);
            line.setText("“" + text.line + "”");
            details.setText(text.details);
            details.setVisibility(text.details.isEmpty() ? View.GONE : View.VISIBLE);
        }
    }

    private boolean addIllustration(FrameLayout root, JSONObject scene) {
        String role = scene.optString("role");
        if (!"myrrh".equals(role) && !"tonka".equals(role) && !"fennel".equals(role)) return false;
        String key = scene.optString("key");
        String kind = "gate.blocked".equals(key) ? "quota" : "gate.manual_start".equals(key) ? "temporary" : "focus";
        String asset = "public/assets/terminal-art/" + role + "-" + kind + ".webp";
        try (InputStream input = getAssets().open(asset)) {
            Bitmap bitmap = BitmapFactory.decodeStream(input);
            if (bitmap == null) return false;
            ImageView art = new ImageView(this);
            art.setImageBitmap(bitmap);
            art.setScaleType(ImageView.ScaleType.CENTER_CROP);
            art.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            root.addView(art, new FrameLayout.LayoutParams(-1, -1));
            View shade = new View(this);
            shade.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
                new int[] { 0x0d0b0811, 0x280b0811, 0xcd0b0811, 0xff0b0811 }));
            shade.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
            root.addView(shade, new FrameLayout.LayoutParams(-1, -1));
            return true;
        } catch (IOException error) {
            Log.w("WhiteElmGate", "Block illustration unavailable.");
            return false;
        }
    }

    private GateDialogue.Text speech(JSONObject scene) {
        if (dialogue == null) return null;
        try { return dialogue.resolve(scene, gate.library()); }
        catch (RuntimeException error) { return null; }
    }

    private int dp(int value) { return Math.round(value * getResources().getDisplayMetrics().density); }

    private TextView label(String value, int size, int color, boolean serif) {
        TextView view = new TextView(this);
        view.setText(value);
        view.setTextColor(color);
        view.setTextSize(size);
        view.setGravity(Gravity.CENTER);
        view.setPadding(0, dp(5), 0, dp(5));
        if (serif) view.setTypeface(Typeface.SERIF);
        return view;
    }

    private void button(LinearLayout layout, String title, Runnable action) {
        Button button = new Button(this);
        button.setText(title);
        button.setAllCaps(false);
        button.setOnClickListener(view -> action.run());
        layout.addView(button, new LinearLayout.LayoutParams(-1, -2));
    }

    private void hide() {
        if (overlay != null) {
            try { windows.removeViewImmediate(overlay); }
            catch (IllegalArgumentException alreadyRemoved) { /* The system can remove it during unbind. */ }
            overlay = null;
        }
        timer = null;
        action = null;
        line = null;
        details = null;
        overlayId = null;
    }

    @Override public void onInterrupt() { handler.post(tick); }

    @Override
    public boolean onUnbind(Intent intent) {
        if (current == this) current = null;
        handler.removeCallbacks(tick);
        hide();
        hideHint();
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        if (current == this) current = null;
        handler.removeCallbacks(tick);
        hide();
        hideHint();
        super.onDestroy();
    }
}
