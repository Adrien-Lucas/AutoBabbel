package io.github.adrienlucas.autobabbel;

import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.Arrays;
import java.util.List;
import java.util.Locale;

/**
 * What the reminders need beyond the notification permission: an exemption
 * from battery restrictions and, on some makers' phones, their own
 * "autostart" switch, which Android gives no way to read.
 */
@CapacitorPlugin(name = "AppSetup")
public class AppSetupPlugin extends Plugin {

    /** Makers whose phones stop apps unless the user allows them to start by themselves. */
    private static final List<String> AUTOSTART_MAKERS = Arrays.asList("xiaomi", "redmi", "poco", "oppo", "realme", "oneplus", "vivo", "huawei", "honor");

    /** The makers' autostart screens, most common first. Package then activity. */
    private static final String[][] AUTOSTART_SCREENS = {
        { "com.miui.securitycenter", "com.miui.permcenter.autostart.AutoStartManagementActivity" },
        { "com.coloros.safecenter", "com.coloros.safecenter.permission.startup.StartupAppListActivity" },
        { "com.coloros.safecenter", "com.coloros.safecenter.startupapp.StartupAppListActivity" },
        { "com.oppo.safe", "com.oppo.safe.permission.startup.StartupAppListActivity" },
        { "com.oneplus.security", "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity" },
        { "com.vivo.permissionmanager", "com.vivo.permissionmanager.activity.BgStartUpManagerActivity" },
        { "com.iqoo.secure", "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity" },
        { "com.huawei.systemmanager", "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity" },
        { "com.huawei.systemmanager", "com.huawei.systemmanager.optimize.process.ProtectActivity" },
        { "com.hihonor.systemmanager", "com.hihonor.systemmanager.startupmgr.ui.StartupNormalAppListActivity" },
    };

    private boolean batteryUnrestricted() {
        PowerManager power = (PowerManager) getContext().getSystemService(Context.POWER_SERVICE);
        return power == null || power.isIgnoringBatteryOptimizations(getContext().getPackageName());
    }

    private Intent appDetails() {
        return new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + getContext().getPackageName()));
    }

    /** Starts the first screen that exists on this phone. */
    private boolean open(Intent... candidates) {
        for (Intent intent : candidates) {
            try {
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                getContext().startActivity(intent);
                return true;
            } catch (Exception missing) {
                // Not on this phone, or not allowed: the next one.
            }
        }
        return false;
    }

    @PluginMethod
    public void status(PluginCall call) {
        JSObject result = new JSObject();
        result.put("battery", batteryUnrestricted());
        result.put("autostart", AUTOSTART_MAKERS.contains(Build.MANUFACTURER.toLowerCase(Locale.ROOT)));
        result.put("diary", Prepare.diary(getContext()));
        result.put("maker", Build.MANUFACTURER + " " + Build.MODEL + ", Android " + Build.VERSION.RELEASE);
        call.resolve(result);
    }

    @PluginMethod
    public void askBattery(PluginCall call) {
        if (batteryUnrestricted()) {
            call.resolve();
            return;
        }
        Intent ask = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:" + getContext().getPackageName()));
        if (open(ask, new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS), appDetails())) call.resolve();
        else call.reject("No battery settings screen on this phone");
    }

    @PluginMethod
    public void openAutostart(PluginCall call) {
        Intent[] screens = new Intent[AUTOSTART_SCREENS.length + 1];
        for (int i = 0; i < AUTOSTART_SCREENS.length; i++) {
            screens[i] = new Intent().setComponent(new ComponentName(AUTOSTART_SCREENS[i][0], AUTOSTART_SCREENS[i][1]));
        }
        // The app's own page in the settings always exists, and has the switch on most of these phones.
        screens[AUTOSTART_SCREENS.length] = appDetails();
        if (open(screens)) call.resolve();
        else call.reject("No autostart screen on this phone");
    }

    private static final String[] ICONS = {"All", "Sv", "En", "Fr"};

    /** Shows the app in the launcher under one of its logos: "all", "sv", "en" or "fr". */
    @PluginMethod
    public void icon(PluginCall call) {
        String wanted = call.getString("name", "all");
        Context context = getContext();
        android.content.pm.PackageManager packages = context.getPackageManager();
        boolean known = false;
        for (String icon : ICONS) known = known || icon.equalsIgnoreCase(wanted);
        if (!known) wanted = "all";
        // The wanted entry is enabled before the others are disabled, so the app is never without one.
        for (int pass = 0; pass < 2; pass++) {
            for (String icon : ICONS) {
                boolean on = icon.equalsIgnoreCase(wanted);
                if (on != (pass == 0)) continue;
                ComponentName alias = new ComponentName(context, MainActivity.class.getName().replace("MainActivity", "Icon" + icon));
                int state = on ? android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_ENABLED : android.content.pm.PackageManager.COMPONENT_ENABLED_STATE_DISABLED;
                if (packages.getComponentEnabledSetting(alias) != state) {
                    packages.setComponentEnabledSetting(alias, state, android.content.pm.PackageManager.DONT_KILL_APP);
                }
            }
        }
        call.resolve();
    }

    /** Replaces the moments at which the lesson is prepared and the reminder shown. */
    @PluginMethod
    public void plan(PluginCall call) {
        JSArray list = call.getArray("times", new JSArray());
        long[] times = new long[list.length()];
        for (int i = 0; i < times.length; i++) times[i] = list.optLong(i, 0);
        // The texts of the notifications, in the app's language.
        JSObject texts = call.getObject("texts", new JSObject());
        java.util.Iterator<String> names = texts.keys();
        while (names.hasNext()) {
            String name = names.next();
            Prepare.setText(getContext(), name, texts.optString(name, ""));
        }
        Prepare.plan(getContext(), times);
        call.resolve();
    }

    /** Downloads and installs the app published at this address. Progress comes as "update" events. */
    @PluginMethod
    public void update(PluginCall call) {
        String url = call.getString("url", "");
        Updater.start(getContext(), url, (state, percent, message) -> {
            JSObject event = new JSObject();
            event.put("state", state);
            event.put("percent", percent);
            event.put("message", message);
            notifyListeners("update", event);
        });
        call.resolve();
    }

    /** Prepares the lesson now, to try what happens at the reminder hour. */
    @PluginMethod
    public void prepareNow(PluginCall call) {
        try {
            getContext().startForegroundService(new Intent(getContext(), PrepareService.class));
            call.resolve();
        } catch (Exception refused) {
            call.reject("Android refused to start the preparation");
        }
    }
}
