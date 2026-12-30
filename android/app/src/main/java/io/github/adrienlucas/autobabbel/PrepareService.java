package io.github.adrienlucas.autobabbel;

import android.annotation.SuppressLint;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Writes the lesson of the day with the app closed. It loads the app's own
 * page, unseen, at the same address as the app, so both share the same stored
 * data. The page writes the lesson and reports; the reminder follows.
 */
public class PrepareService extends Service {

    /** A lesson takes two to three minutes to write. */
    private static final long LIMIT_MS = 8 * 60 * 1000;
    private static final String PAGE = "https://localhost/index.html#prepare";

    private final Handler main = new Handler(Looper.getMainLooper());
    private WebView page;
    private PowerManager.WakeLock awake;
    private boolean running;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(Prepare.ID_WORK, Prepare.working(this), ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC);
            } else {
                startForeground(Prepare.ID_WORK, Prepare.working(this));
            }
        } catch (Exception refused) {
            Prepare.log(this, "foreground refused: " + refused.getClass().getSimpleName());
            Prepare.remind(this, Prepare.text(this, "waiting", "Ta leçon du jour t’attend."));
            stopSelf();
            return START_NOT_STICKY;
        }
        if (running) return START_NOT_STICKY;
        running = true;
        Prepare.log(this, "preparation started");

        PowerManager power = (PowerManager) getSystemService(Context.POWER_SERVICE);
        if (power != null) {
            awake = power.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "autobabbel:prepare");
            awake.acquire(LIMIT_MS + 30_000);
        }
        main.postDelayed(() -> finish("waiting"), LIMIT_MS);
        try {
            load();
        } catch (Exception failed) {
            finish("waiting");
        }
        return START_NOT_STICKY;
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void load() {
        page = new WebView(getApplicationContext());
        WebSettings settings = page.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        page.addJavascriptInterface(new Host(), "AutoBabbelHost");
        page.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (!"localhost".equals(request.getUrl().getHost())) return null;
                return asset(request.getUrl().getPath());
            }
        });
        page.resumeTimers();
        page.loadUrl(PAGE);
    }

    /** The app's files, as packed in the APK. */
    private WebResourceResponse asset(String path) {
        String file = path == null || path.equals("/") ? "index.html" : path.replaceFirst("^/+", "");
        Map<String, String> headers = new HashMap<>();
        headers.put("Cache-Control", "no-cache");
        try {
            InputStream stream = getAssets().open("public/" + file);
            return new WebResourceResponse(mime(file), text(file) ? "UTF-8" : null, 200, "OK", headers, stream);
        } catch (IOException missing) {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", headers, null);
        }
    }

    private static boolean text(String file) {
        return file.endsWith(".html") || file.endsWith(".js") || file.endsWith(".css") || file.endsWith(".json") || file.endsWith(".svg");
    }

    private static String mime(String file) {
        if (file.endsWith(".html")) return "text/html";
        if (file.endsWith(".js")) return "text/javascript";
        if (file.endsWith(".css")) return "text/css";
        if (file.endsWith(".json") || file.endsWith(".webmanifest")) return "application/json";
        if (file.endsWith(".svg")) return "image/svg+xml";
        if (file.endsWith(".png")) return "image/png";
        if (file.endsWith(".mp3")) return "audio/mpeg";
        if (file.endsWith(".ogg") || file.endsWith(".opus")) return "audio/ogg";
        if (file.endsWith(".wav")) return "audio/wav";
        return "application/octet-stream";
    }

    /** What the page calls when it is done. */
    private final class Host {
        @JavascriptInterface
        public void done(String result) {
            main.post(() -> finish(result));
        }
    }

    /** Shows the reminder that fits, then stops everything. Only the first call counts. */
    private void finish(String result) {
        if (!running) return;
        running = false;
        main.removeCallbacksAndMessages(null);
        Prepare.log(this, "preparation ended: " + result);
        if ("ready".equals(result)) Prepare.remind(this, Prepare.text(this, "ready", "Ta leçon du jour est prête."));
        else if (!"none".equals(result)) Prepare.remind(this, Prepare.text(this, "waiting", "Ta leçon du jour t’attend."));
        if (page != null) {
            page.stopLoading();
            page.destroy();
            page = null;
        }
        if (awake != null && awake.isHeld()) awake.release();
        stopForeground(STOP_FOREGROUND_REMOVE);
        stopSelf();
    }

    @Override
    public void onDestroy() {
        // Android stopped the work before its end.
        if (running) finish("waiting");
        super.onDestroy();
    }
}
