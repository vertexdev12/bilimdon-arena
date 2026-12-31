package uz.kundalik.app;

import android.app.Activity;
import android.app.NotificationManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONObject;

public class MainActivity extends Activity {
    private static final int EXPORT = 1, IMPORT = 2;
    private WebView web;

    @Override protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        Alarms.channel(this);
        web = new WebView(this);
        web.setBackgroundColor(getColor(R.color.bg));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setTextZoom(100);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        web.addJavascriptInterface(new Bridge(), "Native");
        setContentView(web);
        web.loadUrl("file:///android_asset/index.html");
    }

    @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }

    @SuppressWarnings("deprecation")
    @Override public void onBackPressed() {
        web.evaluateJavascript("appBack()", new ValueCallback<String>() {
            @Override public void onReceiveValue(String handled) { if (!"true".equals(handled)) moveTaskToBack(true); }
        });
    }

    private File data() { return new File(getFilesDir(), "kundalik.json"); }
    // Tiklanayotgan paytda Android sahifani yopib yuborsa ham nusxa matni yo'qolmasin
    private File pending() { return new File(getCacheDir(), "export.json"); }

    private static String read(InputStream in) throws IOException {
        try {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] b = new byte[8192];
            for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } finally { in.close(); }
    }

    private static void write(File f, String s) throws IOException {
        File tmp = new File(f.getPath() + ".tmp");
        FileOutputStream out = new FileOutputStream(tmp);
        try { out.write(s.getBytes(StandardCharsets.UTF_8)); out.getFD().sync(); } finally { out.close(); }
        if (!tmp.renameTo(f)) throw new IOException("rename");
    }

    private void say(final String s) { Toast.makeText(this, s, Toast.LENGTH_LONG).show(); }

    @Override protected void onActivityResult(int req, int res, Intent in) {
        if (res != RESULT_OK || in == null || in.getData() == null) return;
        Uri uri = in.getData();
        try {
            if (req == EXPORT) {
                OutputStream out = getContentResolver().openOutputStream(uri, "wt");
                try { out.write(read(new FileInputStream(pending())).getBytes(StandardCharsets.UTF_8)); } finally { out.close(); }
                pending().delete();
                say("Nusxa saqlandi");
            } else if (req == IMPORT) {
                web.evaluateJavascript("restored(" + JSONObject.quote(read(getContentResolver().openInputStream(uri))) + ")", null);
            }
        } catch (IOException | RuntimeException e) {
            say(req == EXPORT ? "Nusxa saqlanmadi. Boshqa joyni tanlang." : "Fayl ochilmadi. Boshqa faylni tanlang.");
        }
    }

    private void open(final Intent i, final int req) {
        runOnUiThread(new Runnable() { @Override public void run() {
            try { startActivityForResult(i, req); } catch (ActivityNotFoundException e) { say("Telefonda fayl tanlash ilovasi topilmadi."); }
        } });
    }

    private final class Bridge {
        @JavascriptInterface public synchronized String load() throws IOException {
            return data().exists() ? read(new FileInputStream(data())) : null;
        }
        @JavascriptInterface public synchronized boolean save(String s) {
            try { write(data(), s); return true; } catch (IOException e) { return false; }
        }
        @JavascriptInterface public void schedule(String list) { Alarms.run(getApplicationContext(), list); }
        @JavascriptInterface public boolean canNotify() { return getSystemService(NotificationManager.class).areNotificationsEnabled(); }
        @JavascriptInterface public void askNotify() {
            if (Build.VERSION.SDK_INT >= 33 && !canNotify()) requestPermissions(new String[] {"android.permission.POST_NOTIFICATIONS"}, 3);
        }
        @JavascriptInterface public void openNotifySettings() {
            Intent i = Build.VERSION.SDK_INT >= 26 ? new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, getPackageName())
                : new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getPackageName()));
            startActivity(i);
        }
        @JavascriptInterface public void exportFile(String name, String text) {
            try { write(pending(), text); } catch (IOException e) { return; }
            open(new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("application/json").putExtra(Intent.EXTRA_TITLE, name), EXPORT);
        }
        @JavascriptInterface public void importFile() {
            open(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"), IMPORT);
        }
        @JavascriptInterface public void buzz() {
            runOnUiThread(new Runnable() { @Override public void run() { web.performHapticFeedback(HapticFeedbackConstants.VIRTUAL_KEY); } });
        }
        @SuppressWarnings("deprecation")
        @JavascriptInterface public void barColor(String css) {
            final int color;
            try { color = Color.parseColor(css.length() == 4 ? "#" + css.charAt(1) + css.charAt(1) + css.charAt(2) + css.charAt(2) + css.charAt(3) + css.charAt(3) : css); } catch (RuntimeException e) { return; }
            runOnUiThread(new Runnable() { @Override public void run() {
                boolean light = Color.red(color) * 299 + Color.green(color) * 587 + Color.blue(color) * 114 > 150000;
                getWindow().setStatusBarColor(color);
                View v = getWindow().getDecorView();
                int f = v.getSystemUiVisibility();
                v.setSystemUiVisibility(light ? f | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR : f & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR);
            } });
        }
    }
}
