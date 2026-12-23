package com.bhanuvejendla.sagi;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import org.json.JSONArray;
import org.json.JSONObject;

/** Reminders. Android rings them, also when Sagi is closed, and they come back after the phone restarts. */
public final class Bell extends BroadcastReceiver {
    @Override public void onReceive(Context c, Intent i) {
        if (Intent.ACTION_BOOT_COMPLETED.equals(i.getAction())) { set(c, keep(c).getString("list", "[]")); return; }
        String text = i.getStringExtra("text"); if (text == null || i.getData() == null) return;
        NotificationManager m = c.getSystemService(NotificationManager.class); m.createNotificationChannel(new NotificationChannel("bell", "Reminders", NotificationManager.IMPORTANCE_HIGH));
        Notification n = new Notification.Builder(c, "bell").setSmallIcon(R.drawable.bell).setColor(0xffcda53a).setContentTitle("Reminder from Sagi").setContentText(text).setStyle(new Notification.BigTextStyle().bigText(text)).setCategory(Notification.CATEGORY_REMINDER).setAutoCancel(true).setContentIntent(PendingIntent.getActivity(c, 0, new Intent(c, Main.class), PendingIntent.FLAG_IMMUTABLE)).build();
        m.notify(i.getData().toString(), 1, n);
    }

    private static SharedPreferences keep(Context c) { return c.getSharedPreferences("bell", Context.MODE_PRIVATE); }
    private static PendingIntent one(Context c, String id, String text) { return PendingIntent.getBroadcast(c, 0, new Intent(c, Bell.class).setData(Uri.parse("sagi:" + Uri.encode(id))).putExtra("text", text), PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE); }

    static synchronized void set(Context c, String list) {
        AlarmManager m = c.getSystemService(AlarmManager.class);
        try { JSONArray old = new JSONArray(keep(c).getString("list", "[]")); for (int i = 0; i < old.length(); i++) m.cancel(one(c, old.getJSONObject(i).getString("id"), "")); } catch (Exception ignored) { }
        keep(c).edit().putString("list", list).apply();
        try {
            JSONArray l = new JSONArray(list);
            for (int i = 0; i < l.length(); i++) {
                JSONObject t = l.getJSONObject(i); long at = t.getLong("due"); if (at < System.currentTimeMillis() - 86400000L) continue; PendingIntent p = one(c, t.getString("id"), t.getString("text"));
                if (Build.VERSION.SDK_INT < 31 || m.canScheduleExactAlarms()) m.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p); else m.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, p);
            }
        } catch (Exception ignored) { }
    }
}
