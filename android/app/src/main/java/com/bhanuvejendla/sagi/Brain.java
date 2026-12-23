package com.bhanuvejendla.sagi;

import android.content.Context;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Qwen, running inside the phone. Everything happens on one background thread. */
final class Brain {
    static { System.loadLibrary("sagi"); }
    interface Piece { void piece(byte[] b); }
    static final ExecutorService line = Executors.newSingleThreadExecutor();
    private static boolean begun;
    static volatile boolean awake;

    static native void init(byte[] libs, byte[] keep);
    static native boolean load(byte[] path, int threads);
    static native void stop();
    static native void ready();
    static native int count(byte[] s);
    static native void warm(byte[] head);
    static native byte[] think(byte[] head, byte[] rest, Piece to);
    static native double[] pace();

    static byte[] b(String s) { return s.getBytes(StandardCharsets.UTF_8); }

    /** Called on the line. */
    static void wake(Context c) {
        if (awake) return;
        if (!begun) { init(b(c.getApplicationInfo().nativeLibraryDir), b(c.getFilesDir().getPath())); begun = true; }
        int cores = Runtime.getRuntime().availableProcessors();
        if (!load(b(Fetch.file(c).getPath()), Math.max(2, Math.min(4, cores - 2)))) throw new IllegalStateException("The AI could not start. Close other apps and try again.");
        awake = true;
    }
}
