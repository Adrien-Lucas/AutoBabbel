package io.github.adrienlucas.autobabbel;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

/** The moments at which the phone prepares the lesson, and the notifications it shows about it. */
final class Prepare {

    static final String ACTION_ALARM = "io.github.adrienlucas.autobabbel.PREPARE";
    /** The same channel as the test reminder sent from the app. */
    static final String CHANNEL_REMINDER = "lesson";
    static final String CHANNEL_WORK = "prepare";
    static final int ID_REMINDER = 2000;
    static final int ID_WORK = 2001;

    private static final String PREFS = "prepare";
    private static final String KEY_TIMES = "times";
    private static final String KEY_HANDLED = "handled";
    private static final String KEY_LOG = "log";
    private static final String KEY_TEXT = "text.";

    /** Keeps a notification text in the app's language, as the app last gave it. */
    static void setText(Context context, String name, String value) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_TEXT + name, value).apply();
    }

    /** A notification text in the app's language; the French one until the app has given its own. */
    static String text(Context context, String name, String french) {
        String kept = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_TEXT + name, "");
        return kept == null || kept.isEmpty() ? french : kept;
    }
    /** A missed hour is caught up the same day only. */
    private static final long CATCH_UP_MS = 14L * 60 * 60 * 1000;

    private Prepare() {}

    /** Replaces the planned moments, in milliseconds since 1970. */
    static void plan(Context context, long[] times) {
        StringBuilder text = new StringBuilder();
        for (long time : times) text.append(time).append(',');
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_TIMES, text.toString()).apply();
        scheduleNext(context);
    }

    /** Keeps a short diary of what happened in the background, for the diagnostic copied from the settings. */
    static void log(Context context, String what) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        String[] lines = (prefs.getString(KEY_LOG, "") + new java.text.SimpleDateFormat("dd/MM HH:mm:ss", java.util.Locale.ROOT).format(new java.util.Date()) + " " + what).split("\n");
        StringBuilder kept = new StringBuilder();
        for (int i = Math.max(0, lines.length - 30); i < lines.length; i++) kept.append(lines[i]).append('\n');
        prefs.edit().putString(KEY_LOG, kept.toString()).apply();
    }

    static String diary(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY_LOG, "");
    }

    /** The hour was dealt with: nothing to catch up for it. */
    static void handled(Context context) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong(KEY_HANDLED, System.currentTimeMillis()).apply();
    }

    /** True when a planned hour passed today without the phone doing anything, because it was off. */
    static boolean missed(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        long since = prefs.getLong(KEY_HANDLED, 0);
        for (String part : prefs.getString(KEY_TIMES, "").split(",")) {
            try {
                long time = Long.parseLong(part.trim());
                if (time <= now && time > since && now - time <= CATCH_UP_MS) return true;
            } catch (NumberFormatException ignored) {
                // An empty piece of the list.
            }
        }
        return false;
    }

    /** Sets the alarm for the next planned moment, or removes it when none is left. */
    static void scheduleNext(Context context) {
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (alarms == null) return;
        Intent intent = new Intent(context, PrepareReceiver.class).setAction(ACTION_ALARM);
        PendingIntent pending = PendingIntent.getBroadcast(context, 1, intent, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);

        SharedPreferences prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        long now = System.currentTimeMillis();
        long next = -1;
        for (String part : prefs.getString(KEY_TIMES, "").split(",")) {
            try {
                long time = Long.parseLong(part.trim());
                if (time > now && (next < 0 || time < next)) next = time;
            } catch (NumberFormatException ignored) {
                // An empty piece of the list.
            }
        }
        if (next < 0) {
            alarms.cancel(pending);
            log(context, "no hour left to plan");
            return;
        }
        log(context, "alarm set for " + new java.text.SimpleDateFormat("dd/MM HH:mm", java.util.Locale.ROOT).format(new java.util.Date(next)));
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarms.canScheduleExactAlarms()) {
                alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pending);
            } else {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pending);
            }
        } catch (SecurityException refused) {
            alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, next, pending);
        }
    }

    private static PendingIntent openApp(Context context) {
        Intent open = new Intent(context, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(context, 2, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** The daily reminder. */
    static void remind(Context context, String body) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager == null) return;
        NotificationChannel channel = new NotificationChannel(CHANNEL_REMINDER, text(context, "channel", "Rappel de la leçon"), NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription(text(context, "channelNote", "Une notification par jour, à l’heure choisie."));
        manager.createNotificationChannel(channel);
        Notification notification = new Notification.Builder(context, CHANNEL_REMINDER)
            .setSmallIcon(R.drawable.ic_stat_lesson)
            .setColor(0xFF1D63D6)
            .setContentTitle(text(context, "title", "C’est l’heure du suédois !"))
            .setContentText(body)
            .setContentIntent(openApp(context))
            .setAutoCancel(true)
            .build();
        try {
            manager.notify(ID_REMINDER, notification);
        } catch (SecurityException refused) {
            // Notifications are not allowed: the app asks again at its next opening.
        }
    }

    /** The quiet notification Android requires while the lesson is being written. */
    static Notification working(Context context) {
        NotificationManager manager = context.getSystemService(NotificationManager.class);
        if (manager != null) {
            NotificationChannel channel = new NotificationChannel(CHANNEL_WORK, text(context, "work", "Préparation de la leçon"), NotificationManager.IMPORTANCE_LOW);
            channel.setDescription(text(context, "workNote", "Affichée pendant que le téléphone écrit la leçon du jour."));
            manager.createNotificationChannel(channel);
        }
        return new Notification.Builder(context, CHANNEL_WORK)
            .setSmallIcon(R.drawable.ic_stat_lesson)
            .setColor(0xFF1D63D6)
            .setContentTitle(text(context, "working", "Préparation de la leçon du jour…"))
            .setOngoing(true)
            .setProgress(0, 0, true)
            .build();
    }
}
