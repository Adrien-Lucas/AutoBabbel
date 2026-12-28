package io.github.adrienlucas.autobabbel;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Woken at the reminder hour, and after a restart of the phone or an update of the app, which both forget every alarm. */
public class PrepareReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (Prepare.ACTION_ALARM.equals(intent.getAction())) {
            try {
                context.startForegroundService(new Intent(context, PrepareService.class));
            } catch (Exception refused) {
                // Android would not let the app work now: the reminder alone, the lesson is written at opening.
                Prepare.remind(context, "Ta leçon du jour t’attend.");
            }
        }
        Prepare.scheduleNext(context);
    }
}
