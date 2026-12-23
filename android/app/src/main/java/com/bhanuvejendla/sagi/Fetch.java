package com.bhanuvejendla.sagi;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.security.MessageDigest;

/** Gets Qwen once, also while the screen is off. The file has a fixed version and is checked before it is used. */
public final class Fetch extends Service {
    private static final String FROM = "https://huggingface.co/unsloth/Qwen3.5-2B-GGUF/resolve/f6d5376be1edb4d416d56da11e5397a961aca8ae/Qwen3.5-2B-Q4_K_M.gguf";
    private static final String SUM = "aaf42c8b7c3cab2bf3d69c355048d4a0ee9973d48f16c731c0520ee914699223";
    private static final long SIZE = 1280835840L;
    static volatile boolean busy, pause;
    static volatile String state = "";
    static volatile Runnable changed = () -> { };

    static File file(Context c) { return new File(c.getFilesDir(), "qwen3.5-2b.gguf"); }
    static File part(Context c) { return new File(c.getFilesDir(), "qwen.part"); }
    static double done(Context c) { return Math.min(1, part(c).length() / (double) SIZE); }

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent i, int flags, int id) {
        show(0);
        if (busy) return START_NOT_STICKY;
        busy = true; pause = false; state = "Downloading"; changed.run();
        new Thread(() -> {
            try { get(); state = ""; } catch (Exception e) { state = pause ? "Paused" : e instanceof IllegalStateException ? e.getMessage() : "The download stopped. Check your internet and press Go on."; }
            busy = false; changed.run(); stopForeground(STOP_FOREGROUND_REMOVE); stopSelf();
        }).start();
        return START_NOT_STICKY;
    }

    private void get() throws Exception {
        File p = part(this), f = file(this); if (f.exists()) return;
        if (getFilesDir().getUsableSpace() < SIZE - p.length() + 300_000_000L) throw new IllegalStateException("There is not enough free space. Sagi needs 2 GB.");
        long last = 0;
        for (int tries = 0; p.length() < SIZE; tries++) {
            HttpURLConnection c = (HttpURLConnection) new URL(FROM).openConnection(); c.setConnectTimeout(20000); c.setReadTimeout(30000); long at = p.length();
            if (at > 0) c.setRequestProperty("Range", "bytes=" + at + "-");
            try {
                int code = c.getResponseCode(); if (code != 200 && code != 206) throw new java.io.IOException("" + code);
                try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(p, code == 206)) {
                    byte[] b = new byte[1 << 16]; int n;
                    while ((n = in.read(b)) > 0) { out.write(b, 0, n); if (pause) throw new java.io.IOException("paused"); if (System.currentTimeMillis() - last > 700) { last = System.currentTimeMillis(); show((int) (done(this) * 100)); changed.run(); } }
                }
                if (p.length() > at) tries = 0;
            } catch (java.io.IOException e) { if (pause || tries >= 5) throw e; Thread.sleep(3000); } finally { c.disconnect(); }
        }
        state = "Checking the file"; changed.run();
        MessageDigest d = MessageDigest.getInstance("SHA-256"); try (InputStream in = new FileInputStream(p)) { byte[] b = new byte[1 << 20]; int n; while ((n = in.read(b)) > 0) d.update(b, 0, n); }
        StringBuilder s = new StringBuilder(); for (byte x : d.digest()) s.append(String.format("%02x", x));
        if (!SUM.contentEquals(s)) { p.delete(); throw new IllegalStateException("The download was damaged. Please try again."); }
        if (!p.renameTo(f)) throw new IllegalStateException("The file could not be saved.");
    }

    private void show(int percent) {
        NotificationManager m = getSystemService(NotificationManager.class); m.createNotificationChannel(new NotificationChannel("get", "Downloads", NotificationManager.IMPORTANCE_LOW));
        Notification n = new Notification.Builder(this, "get").setSmallIcon(android.R.drawable.stat_sys_download).setContentTitle("Downloading Sagi's AI").setProgress(100, percent, false).setOngoing(true).setOnlyAlertOnce(true).setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, Main.class), PendingIntent.FLAG_IMMUTABLE)).build();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC); else startForeground(1, n);
    }
}
