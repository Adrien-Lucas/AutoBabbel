package io.github.adrienlucas.autobabbel;

import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Updates the app from inside the app: downloads the new APK straight into an
 * install session and hands it to Android. Where Android allows an app to
 * update itself without asking, nothing more is needed; otherwise its own
 * confirmation screen opens.
 */
public class Updater extends BroadcastReceiver {

    /** Told how the update goes: "downloading" with a percentage, "installing", "confirm", "failed" with a reason. */
    public interface Listener {
        void on(String state, int percent, String message);
    }

    private static final String ACTION_STATUS = "io.github.adrienlucas.autobabbel.UPDATE_STATUS";
    private static volatile Listener listener;
    private static volatile boolean running;

    private static void tell(String state, int percent, String message) {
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
                run(app, address);
            } catch (Exception failed) {
                running = false;
                tell("failed", 0, failed.getMessage() == null ? failed.getClass().getSimpleName() : failed.getMessage());
            }
        }, "update").start();
    }

    private static void run(Context context, String address) throws Exception {
        if (!address.startsWith("https://")) throw new IllegalArgumentException("Not a secure address");
        PackageInstaller installer = context.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(context.getPackageName());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        }
        int id = installer.createSession(params);
        PackageInstaller.Session session = installer.openSession(id);
        try {
            HttpURLConnection connection = (HttpURLConnection) new URL(address).openConnection();
            connection.setConnectTimeout(20000);
            connection.setReadTimeout(60000);
            try {
                if (connection.getResponseCode() != 200) throw new java.io.IOException("HTTP " + connection.getResponseCode());
                long total = connection.getContentLengthLong();
                long done = 0;
                int shown = -1;
                byte[] buffer = new byte[65536];
                try (InputStream in = connection.getInputStream(); OutputStream out = session.openWrite("autobabbel.apk", 0, total > 0 ? total : -1)) {
                    for (int read = in.read(buffer); read >= 0; read = in.read(buffer)) {
                        out.write(buffer, 0, read);
                        done += read;
                        int percent = total > 0 ? (int) (done * 100 / total) : 0;
                        if (percent != shown) {
                            shown = percent;
                            tell("downloading", percent, "");
                        }
                    }
                    session.fsync(out);
                }
            } finally {
                connection.disconnect();
            }
            tell("installing", 100, "");
            Intent status = new Intent(context, Updater.class).setAction(ACTION_STATUS);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
            session.commit(PendingIntent.getBroadcast(context, id, status, flags).getIntentSender());
        } catch (Exception failed) {
            session.abandon();
            throw failed;
        } finally {
            session.close();
        }
    }

    /** Android's answer to the install. A success is never seen: the app is replaced, so it is stopped. */
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!ACTION_STATUS.equals(intent.getAction())) return;
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                ? intent.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class)
                : (Intent) intent.getParcelableExtra(Intent.EXTRA_INTENT);
            running = false;
            if (confirm == null) {
                tell("failed", 0, "Android gave no confirmation screen");
                return;
            }
            try {
                context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
                tell("confirm", 100, "");
            } catch (Exception refused) {
                tell("failed", 0, "Android would not open its confirmation screen");
            }
            return;
        }
        running = false;
        if (status != PackageInstaller.STATUS_SUCCESS) {
            String why = intent.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE);
            tell("failed", 0, status == PackageInstaller.STATUS_FAILURE_ABORTED ? "cancelled" : why == null ? "status " + status : why);
        }
    }
}
