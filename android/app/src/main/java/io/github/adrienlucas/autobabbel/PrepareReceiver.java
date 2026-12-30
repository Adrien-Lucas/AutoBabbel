package io.github.adrienlucas.autobabbel;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Woken at the reminder hour, and after a restart of the phone or an update of the app, which both forget every alarm. */
public class PrepareReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        boolean alarm = Prepare.ACTION_ALARM.equals(intent.getAction());
        Prepare.log(context, alarm ? "alarm rang" : "woken: " + intent.getAction());
        // The phone was off at the planned hour: do now what was due then.
        boolean late = !alarm && Prepare.missed(context);
        if (late) Prepare.log(context, "catching up a missed hour");
        if (alarm || late) {
            Prepare.handled(context);
            try {
                context.startForegroundService(new Intent(context, PrepareService.class));
            } catch (Exception refused) {
                // Android would not let the app work now: the reminder alone, the lesson is written at opening.
                Prepare.log(context, "service refused: " + refused.getClass().getSimpleName());
                Prepare.remind(context, Prepare.text(context, "waiting", "Ta leçon du jour t’attend."));
            }
        }
        Prepare.scheduleNext(context);
    }
}
