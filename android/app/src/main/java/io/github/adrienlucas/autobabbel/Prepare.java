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

    private Prepare() {}

    /** Replaces the planned moments, in milliseconds since 1970. */
    static void plan(Context context, long[] times) {
        StringBuilder text = new StringBuilder();
        for (long time : times) text.append(time).append(',');
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY_TIMES, text.toString()).apply();
        scheduleNext(context);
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
            return;
        }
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
        NotificationChannel channel = new NotificationChannel(CHANNEL_REMINDER, "Rappel de la leçon", NotificationManager.IMPORTANCE_HIGH);
        channel.setDescription("Une notification par jour, à l’heure choisie.");
        manager.createNotificationChannel(channel);
        Notification notification = new Notification.Builder(context, CHANNEL_REMINDER)
            .setSmallIcon(R.drawable.ic_stat_lesson)
            .setColor(0xFF1D63D6)
            .setContentTitle("C’est l’heure du suédois !")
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
            NotificationChannel channel = new NotificationChannel(CHANNEL_WORK, "Préparation de la leçon", NotificationManager.IMPORTANCE_LOW);
            channel.setDescription("Affichée pendant que le téléphone écrit la leçon du jour.");
            manager.createNotificationChannel(channel);
        }
        return new Notification.Builder(context, CHANNEL_WORK)
            .setSmallIcon(R.drawable.ic_stat_lesson)
            .setColor(0xFF1D63D6)
            .setContentTitle("Préparation de la leçon du jour…")
            .setOngoing(true)
            .setProgress(0, 0, true)
            .build();
    }
}
