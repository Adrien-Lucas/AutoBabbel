package io.github.adrienlucas.autobabbel;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import androidx.core.content.FileProvider;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Updates the app from inside the app: downloads the new APK, then opens it
 * with the phone's own installer, exactly as when the file is opened by hand.
 * Installing through an install session of our own was tried first: some
 * phones refuse it, or show a confirmation that does nothing.
 */
public class Updater {

    /** Told how the update goes: "downloading" with a percentage, "confirm", "failed" with a reason. */
    public interface Listener {
        void on(String state, int percent, String message);
    }

    private static volatile Listener listener;
    private static volatile boolean running;

    private static void tell(Context context, String state, int percent, String message) {
        if (!"downloading".equals(state)) Prepare.log(context, "update: " + state + (message.isEmpty() ? "" : " (" + message + ")"));
        Listener to = listener;
        if (to != null) to.on(state, percent, message);
    }

    /** Starts an update from this address, unless one is already under way. */
    public static void start(Context context, String address, Listener onProgress) {
        listener = onProgress;
        if (running) return;
        running = true;
        Context app = context.getApplicationContext();
        new Thread(() -> {
            try {
                File apk = download(app, address);
                Uri uri = FileProvider.getUriForFile(app, app.getPackageName() + ".fileprovider", apk);
                Intent open = new Intent(Intent.ACTION_VIEW)
                    .setDataAndType(uri, "application/vnd.android.package-archive")
                    .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                app.startActivity(open);
                tell(app, "confirm", 100, "");
            } catch (Exception failed) {
                tell(app, "failed", 0, failed.getMessage() == null ? failed.getClass().getSimpleName() : failed.getMessage());
            } finally {
                running = false;
            }
        }, "update").start();
    }

    private static File download(Context context, String address) throws Exception {
        if (!address.startsWith("https://")) throw new IllegalArgumentException("Not a secure address");
        File folder = new File(context.getCacheDir(), "update");
        if (!folder.isDirectory() && !folder.mkdirs()) throw new java.io.IOException("No room for the download");
        File apk = new File(folder, "autobabbel.apk");
        HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
        connection.setConnectTimeout(20000);
        connection.setReadTimeout(60000);
        try {
            if (connection.getResponseCode() != 200) throw new java.io.IOException("HTTP " + connection.getResponseCode());
            long total = connection.getContentLengthLong();
            long done = 0;
            int shown = -1;
            byte[] buffer = new byte[65536];
            try (InputStream in = connection.getInputStream(); OutputStream out = new FileOutputStream(apk)) {
                for (int read = in.read(buffer); read >= 0; read = in.read(buffer)) {
                    out.write(buffer, 0, read);
                    done += read;
                    int percent = total > 0 ? (int) (done * 100 / total) : 0;
                    if (percent != shown) {
                        shown = percent;
                        tell(context, "downloading", percent, "");
                    }
                }
            }
            if (total > 0 && done != total) throw new java.io.IOException("Download cut short");
        } finally {
            connection.disconnect();
        }
        return apk;
    }
}
