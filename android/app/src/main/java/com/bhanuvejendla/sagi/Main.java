package com.bhanuvejendla.sagi;

import android.Manifest;
import android.app.Activity;
import android.content.ClipData;
import android.content.ClipboardManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.pm.PackageManager;
import android.graphics.Insets;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import com.google.zxing.BarcodeFormat;
import com.google.zxing.BinaryBitmap;
import com.google.zxing.DecodeHintType;
import com.google.zxing.PlanarYUVLuminanceSource;
import com.google.zxing.common.HybridBinarizer;
import com.google.zxing.qrcode.QRCodeReader;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/** The window of Sagi. The screens are web pages inside the app; this part gives them the microphone, the voice, the AI and the internet. */
public final class Main extends Activity {
    private static final String HOME = "https://sagi.internal/";
    private final Handler ui = new Handler(Looper.getMainLooper());
    private volatile Hands hands;
    private final ExecutorService net = Executors.newCachedThreadPool();
    private WebView web; private SpeechRecognizer ear, guard; private boolean guards; private int guardBad, picking; private TextToSpeech mouth; private boolean mouthOk, up; private int hearing, saying; private PermissionRequest camera; private Runnable afterAsk;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) WebView.setWebContentsDebuggingEnabled(true);
        WindowManager.LayoutParams wide = getWindow().getAttributes(); wide.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES; getWindow().setAttributes(wide); // up to the camera hole; edges() keeps clear of it
        web = new WebView(this); web.setBackgroundColor(getColor(R.color.paper)); web.getSettings().setJavaScriptEnabled(true); web.getSettings().setMediaPlaybackRequiresUserGesture(false); web.getSettings().setAllowFileAccess(false); web.getSettings().setAllowContentAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return page(r.getUrl().toString()); }
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public boolean onRenderProcessGone(WebView v, android.webkit.RenderProcessGoneDetail d) { recreate(); return true; }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public void onPermissionRequest(PermissionRequest r) { ui.post(() -> { boolean video = r.getResources().length == 1 && PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(r.getResources()[0]); if (!video || !r.getOrigin().toString().startsWith("https://sagi.internal")) { r.deny(); return; } camera = r; need(Manifest.permission.CAMERA, () -> { PermissionRequest k = camera; camera = null; if (k == null) return; if (has(Manifest.permission.CAMERA)) k.grant(new String[]{PermissionRequest.RESOURCE_VIDEO_CAPTURE}); else k.deny(); }); }); }
        });
        web.addJavascriptInterface(new Phone(), "N"); setContentView(web); edges();
        Fetch.changed = () -> nat("model", 0, model()); web.loadUrl(HOME + "index.html");
        mouth = new TextToSpeech(this, s -> mouthOk = s == TextToSpeech.SUCCESS);
        mouth.setOnUtteranceProgressListener(new UtteranceProgressListener() { @Override public void onStart(String i) { } @Override public void onDone(String i) { if (i.endsWith("e")) said(i); } @Override public void onError(String i) { said(i); } @Override public void onStop(String i, boolean k) { said(i); } });
    }
    private void said(String i) { ui.post(() -> { int id = Integer.parseInt(i.substring(0, i.length() - 1)); if (saying == id) { saying = 0; nat("ok", id, ""); } }); }

    /** Keeps the page clear of the clock, the camera hole and the keyboard. */
    private void edges() {
        if (Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
        web.setOnApplyWindowInsetsListener((v, i) -> {
            if (Build.VERSION.SDK_INT >= 30) { Insets s = i.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()), k = i.getInsets(WindowInsets.Type.ime()); float d = getResources().getDisplayMetrics().density; js("document.body.style.padding='" + s.top / d + "px " + s.right / d + "px " + Math.max(s.bottom, k.bottom) / d + "px " + s.left / d + "px';document.documentElement.style.setProperty('--top','" + s.top / d + "px');document.documentElement.style.setProperty('--end','" + Math.max(s.bottom, k.bottom) / d + "px');window.kbd&&kbd(" + k.bottom / d + ")"); }
            return i;
        });
    }
    private WebResourceResponse page(String u) {
        String n = u.startsWith(HOME) ? u.substring(HOME.length()) : ""; Map<String, String> none = Collections.singletonMap("Cache-Control", "no-store");
        String t = n.endsWith(".html") ? "text/html" : n.endsWith(".js") ? "text/javascript" : n.endsWith(".css") ? "text/css" : n.endsWith(".svg") ? "image/svg+xml" : n.endsWith(".png") ? "image/png" : n.endsWith(".webp") ? "image/webp" : "font/woff2";
        try { if (!n.matches("[\\w-]+\\.\\w+")) throw new java.io.IOException(); return new WebResourceResponse(t, "utf-8", 200, "OK", none, getAssets().open(n)); } catch (java.io.IOException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", none, new java.io.ByteArrayInputStream(new byte[0])); }
    }
    private void js(String s) { ui.post(() -> { if (web != null) web.evaluateJavascript(s, null); }); }
    private void nat(String ev, int id, String v) { js("window.nat&&nat(" + JSONObject.quote(ev) + "," + id + "," + JSONObject.quote(v == null ? "" : v).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029") + ")"); }
    private String model() { try { double[] p = Brain.awake ? Brain.pace() : new double[2]; return new JSONObject().put("ready", Fetch.file(this).exists()).put("awake", Brain.awake).put("busy", Fetch.busy).put("part", Fetch.done(this)).put("state", Fetch.state).put("first", p[0]).put("speed", p[1]).toString(); } catch (Exception e) { return "{}"; } }

    // ---- permissions, one at a time
    private boolean has(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }
    private void need(String p, Runnable then) { if (has(p)) { then.run(); return; } afterAsk = then; requestPermissions(new String[]{p}, 7); }
    @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) { Runnable t = afterAsk; afterAsk = null; if (t != null) t.run(); }

    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); }
    @Override protected void onResume() { super.onResume(); if (up) nat("wake", 0, start()); }
    private String start() { boolean t = getIntent() != null && "com.bhanuvejendla.sagi.TALK".equals(getIntent().getAction()); if (t) setIntent(new Intent(Intent.ACTION_MAIN)); return t ? "talk" : ""; }
    @Override public void onBackPressed() { nat("back", 0, ""); }
    @Override protected void onStop() { super.onStop(); unguard(); if (ear != null) ear.cancel(); if (hearing != 0) { int k = hearing; hearing = 0; nat("ok", k, ""); } }
    // Bluetooth was off and is on now, or a computer may find this phone.
    @Override protected void onActivityResult(int q, int r, Intent d) { super.onActivityResult(q, r, d); if (q == 12) { int id = picking; picking = 0; if (id != 0) { if (r != RESULT_OK || d == null || d.getData() == null) nat("ok", id, ""); else net.execute(() -> { try (InputStream in = getContentResolver().openInputStream(d.getData())) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n; while ((n = in.read(b)) > 0) { o.write(b, 0, n); if (o.size() > 3_000_000) throw new java.io.IOException("too long"); } nat("ok", id, o.toString("UTF-8")); } catch (Exception e) { nat("no", id, "I could not read that file."); } }); } return; } if (q == 9 && hands != null) { if (hands.on()) hands.adapter().setName("Sagi"); hands.start(""); if (r == RESULT_CANCELED) nat("hands", 0, "{\"s\":\"shy\"}"); } }
    @Override protected void onDestroy() { if (hands != null) hands.close(); if (ear != null) ear.destroy(); mouth.shutdown(); WebView w = web; web = null; w.destroy(); super.onDestroy(); }

    private static final java.util.Set<String> SITES = new java.util.HashSet<>(java.util.Arrays.asList("news.google.com", "en.wikipedia.org", "api.open-meteo.com", "geocoding-api.open-meteo.com"));
    private static final String AT_HOME = "http://(10|127|192\\.168|172\\.(1[6-9]|2\\d|3[01])|100\\.(6[4-9]|[7-9]\\d|1[01]\\d|12[0-7]))(\\.\\d{1,3}){1,3}:\\d{2,5}/p/(send|read)";
    private static String read(HttpURLConnection c) throws java.io.IOException { try (InputStream in = c.getInputStream()) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[16384]; int n; while ((n = in.read(b)) > 0) { o.write(b, 0, n); if (o.size() > 8_000_000) throw new java.io.IOException("too long"); } return o.toString("UTF-8"); } }

    /** What the pages can ask for. Only the pages inside the app are ever shown, so nobody else can call this. */
    private final class Phone {
        private File box(String n) { return new File(getFilesDir(), n.replaceAll("\\W", "") + ".json"); }
        @JavascriptInterface public String load(String n) { File f = box(n); if (!f.exists()) return "null"; try (InputStream in = new FileInputStream(f)) { byte[] b = new byte[(int) f.length()]; int at = 0, k; while (at < b.length && (k = in.read(b, at, b.length - at)) > 0) at += k; return new String(b, StandardCharsets.UTF_8); } catch (java.io.IOException e) { return "null"; } }
        @JavascriptInterface public synchronized void save(String n, String v) { File f = box(n), p = new File(f.getPath() + ".new"); try (FileOutputStream o = new FileOutputStream(p)) { o.write(v.getBytes(StandardCharsets.UTF_8)); o.getFD().sync(); } catch (java.io.IOException e) { return; } p.renameTo(f); }
        // The backup lies in Downloads, so it is still there after a new install.
        @JavascriptInterface public void backup(int id, String t) { net.execute(() -> {
            if (Build.VERSION.SDK_INT < 29) { ui.post(() -> { share(t); nat("ok", id, "share"); }); return; }
            android.content.ContentValues v = new android.content.ContentValues(); v.put(android.provider.MediaStore.MediaColumns.DISPLAY_NAME, "Sagi backup " + new java.text.SimpleDateFormat("yyyy-MM-dd HH-mm", Locale.US).format(new java.util.Date()) + ".json"); v.put(android.provider.MediaStore.MediaColumns.MIME_TYPE, "application/json"); v.put(android.provider.MediaStore.MediaColumns.RELATIVE_PATH, android.os.Environment.DIRECTORY_DOWNLOADS);
            try { android.net.Uri u = getContentResolver().insert(android.provider.MediaStore.Downloads.EXTERNAL_CONTENT_URI, v); try (OutputStream o = getContentResolver().openOutputStream(u)) { o.write(t.getBytes(StandardCharsets.UTF_8)); } nat("ok", id, "saved"); } catch (Exception e) { nat("no", id, "I could not save the backup on this phone."); } }); }
        @JavascriptInterface public void restore(int id) { ui.post(() -> { picking = id; try { startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json", "text/plain", "application/octet-stream"}), 12); } catch (Exception e) { nat("no", id, "This phone cannot open files."); } }); }
        @JavascriptInterface public String version() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return ""; } }
        @JavascriptInterface public String model() { return Main.this.model(); }
        @JavascriptInterface public void started() { up = true; ui.post(() -> { nat("wake", 0, start()); web.requestApplyInsets(); }); }
        // The companion fills the whole screen and turns with the phone on its stand. A swipe from the edge shows the bars for a moment.
        @JavascriptInterface public void full(boolean on) { ui.post(() -> {
            setRequestedOrientation(on ? android.content.pm.ActivityInfo.SCREEN_ORIENTATION_FULL_SENSOR : android.content.pm.ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED);
            if (Build.VERSION.SDK_INT >= 30) { android.view.WindowInsetsController c = getWindow().getInsetsController(); if (c == null) return; if (on) { c.setSystemBarsBehavior(android.view.WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); c.hide(WindowInsets.Type.systemBars()); } else c.show(WindowInsets.Type.systemBars()); }
            else { int f = View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY, now = getWindow().getDecorView().getSystemUiVisibility(); getWindow().getDecorView().setSystemUiVisibility(on ? now | f : now & ~f); }
        }); }
        // A keyboard and mouse over Bluetooth, for a computer where nothing can be installed. "find" lets a new computer see this phone for five minutes.
        @JavascriptInterface public void hands(String how, String address) { ui.post(() -> {
            if ("stop".equals(how)) { if (hands != null) hands.close(); hands = null; return; } if ("forget".equals(how)) { if (hands != null) hands.forget(); return; }
            Runnable go = () -> { if (Build.VERSION.SDK_INT >= 31 && !has(Manifest.permission.BLUETOOTH_CONNECT)) { nat("hands", 0, "{\"s\":\"no\"}"); return; }
                if (hands == null) hands = new Hands(Main.this, s -> nat("hands", 0, s)); hands.start(address); if (!"find".equals(how) || !hands.has()) return;
                try { if (hands.on()) hands.adapter().setName("Sagi"); startActivityForResult(new Intent(android.bluetooth.BluetoothAdapter.ACTION_REQUEST_DISCOVERABLE).putExtra(android.bluetooth.BluetoothAdapter.EXTRA_DISCOVERABLE_DURATION, 300), 9); } catch (Exception e) { nat("hands", 0, "{\"s\":\"no\"}"); } };
            if (Build.VERSION.SDK_INT < 31) go.run(); else need(Manifest.permission.BLUETOOTH_CONNECT, () -> { if ("find".equals(how) && has(Manifest.permission.BLUETOOTH_CONNECT)) need(Manifest.permission.BLUETOOTH_ADVERTISE, go); else go.run(); });
        }); }
        @JavascriptInterface public boolean press(String steps) { Hands h = hands; return h != null && h.play(steps); }
        @JavascriptInterface public void mouse(int x, int y, int buttons, int wheel) { Hands h = hands; if (h != null) h.mouse(x, y, buttons, wheel); }
        // Why the computer does not answer: this phone has no home network, another network, nothing listens there, or something blocks it.
        // When it moved, the other addresses of this network are asked on Sagi's port only. The code is never sent along.
        @JavascriptInterface public void doctor(int id, String host, int port) { net.execute(() -> { JSONObject o = new JSONObject(); try {
            String me = ""; for (java.net.NetworkInterface n : Collections.list(java.net.NetworkInterface.getNetworkInterfaces())) { if (!n.isUp() || n.isLoopback() || !n.getName().matches("(wlan|eth|ap|rndis|usb).*")) continue; for (java.net.InetAddress a : Collections.list(n.getInetAddresses())) if (a instanceof java.net.Inet4Address && a.isSiteLocalAddress() && (me.isEmpty() || n.getName().startsWith("wlan"))) me = a.getHostAddress(); }
            o.put("me", me); String s = knock(host, port, 2500); o.put("state", s); JSONArray found = new JSONArray();
            if (!me.isEmpty() && !"ok".equals(s)) { String base = me.substring(0, me.lastIndexOf('.') + 1); ExecutorService many = Executors.newFixedThreadPool(48); List<java.util.concurrent.Future<String>> l = new ArrayList<>(); for (int i = 1; i < 255; i++) { String h = base + i; if (h.equals(me)) continue; l.add(many.submit(() -> "ok".equals(knock(h, port, 700)) && sagi(h, port) ? h : "")); } for (java.util.concurrent.Future<String> f : l) { String h = f.get(); if (!h.isEmpty()) found.put(h); } many.shutdown(); }
            o.put("found", found); nat("ok", id, o.toString()); } catch (Exception e) { nat("no", id, String.valueOf(e.getMessage())); } }); }
        private String knock(String h, int p, int ms) { try (java.net.Socket s = new java.net.Socket()) { s.connect(new java.net.InetSocketAddress(h, p), ms); return "ok"; } catch (java.net.ConnectException e) { return "refused"; } catch (java.net.SocketTimeoutException e) { return "silent"; } catch (Exception e) { return "away"; } }
        private boolean sagi(String h, int p) { try { HttpURLConnection c = (HttpURLConnection) new URL("http://" + h + ":" + p + "/").openConnection(); c.setConnectTimeout(1500); c.setReadTimeout(2500); c.setInstanceFollowRedirects(false); try (InputStream in = c.getInputStream()) { byte[] b = new byte[4096]; int n = 0, k; while (n < b.length && (k = in.read(b, n, b.length - n)) > 0) n += k; return new String(b, 0, n, StandardCharsets.UTF_8).contains("Sagi"); } finally { c.disconnect(); } } catch (Exception e) { return false; } }
        // Keys of the desk companion: music, volume, and a way out to the settings of the phone.
        @JavascriptInterface public void media(int key) { if (key != 85 && key != 87 && key != 88) return; android.media.AudioManager a = getSystemService(android.media.AudioManager.class); a.dispatchMediaKeyEvent(new android.view.KeyEvent(android.view.KeyEvent.ACTION_DOWN, key)); a.dispatchMediaKeyEvent(new android.view.KeyEvent(android.view.KeyEvent.ACTION_UP, key)); }
        @JavascriptInterface public void louder(boolean up) { getSystemService(android.media.AudioManager.class).adjustStreamVolume(android.media.AudioManager.STREAM_MUSIC, up ? android.media.AudioManager.ADJUST_RAISE : android.media.AudioManager.ADJUST_LOWER, android.media.AudioManager.FLAG_SHOW_UI); }
        @JavascriptInterface public boolean open(String what) { Intent i; if ("settings".equals(what)) i = new Intent(android.provider.Settings.ACTION_SETTINGS); else return false; try { startActivity(i); return true; } catch (Exception e) { return false; } }
        @JavascriptInterface public void leave() { ui.post(() -> moveTaskToBack(true)); }
        @JavascriptInterface public void awake(boolean on) { ui.post(() -> { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); }); }
        /** Dark or light letters for the clock and the buttons of the phone. */
        @JavascriptInterface public void bars(boolean dark) { ui.post(() -> { int l = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR, now = getWindow().getDecorView().getSystemUiVisibility(); getWindow().getDecorView().setSystemUiVisibility(dark ? now & ~l : now | l); web.setBackgroundColor(dark ? 0xff15182f : 0xfff6f5ee); }); }

        @JavascriptInterface public void download() { ui.post(() -> { Runnable go = () -> { try { startForegroundService(new Intent(Main.this, Fetch.class)); } catch (Exception e) { Fetch.state = "Please open Sagi and try again."; Fetch.changed.run(); } }; if (Build.VERSION.SDK_INT >= 33) need(Manifest.permission.POST_NOTIFICATIONS, go); else go.run(); }); }
        @JavascriptInterface public void pause() { Fetch.pause = true; }
        @JavascriptInterface public int count(String s) { byte[] b = Brain.b(s); return Brain.awake ? Brain.count(b) : b.length / 3; }
        @JavascriptInterface public void warm(String head) { Brain.line.execute(() -> { try { Brain.ready(); Brain.wake(Main.this); Brain.warm(Brain.b(head)); nat("model", 0, Main.this.model()); } catch (Throwable ignored) { } }); }
        @JavascriptInterface public void stop() { Brain.stop(); }
        @JavascriptInterface public void think(int id, String head, String rest) {
            Brain.stop(); Brain.line.execute(() -> {
                try { Brain.ready(); Brain.wake(Main.this); byte[] a = Brain.think(Brain.b(head), Brain.b(rest), p -> nat("piece", id, new String(p, StandardCharsets.UTF_8))); nat("model", 0, Main.this.model()); nat("ok", id, new String(a, StandardCharsets.UTF_8)); }
                catch (Throwable e) { String m = e.getMessage(); nat("no", id, "full".equals(m) ? "full" : e instanceof IllegalStateException && m != null && m.contains(" ") ? m : "The AI stopped. Please try again."); }
            });
        }

        @JavascriptInterface public void get(int id, String u) { net.execute(() -> { try { URL l = new URL(u); if (!"https".equals(l.getProtocol()) || !SITES.contains(l.getHost())) throw new java.io.IOException("no"); HttpURLConnection c = (HttpURLConnection) l.openConnection(); c.setConnectTimeout(12000); c.setReadTimeout(15000); c.setRequestProperty("User-Agent", "SagiAI/1.0 (https://github.com/Bhanu047/sagi-ai)"); if (c.getResponseCode() != 200) throw new java.io.IOException("" + c.getResponseCode()); nat("ok", id, read(c)); } catch (Exception e) { nat("no", id, "net"); } }); }
        /** Only Sagi on the owner's computer: an address at home or in the owner's private network. */
        @JavascriptInterface public void post(int id, String u, String body, String head, int wait) { net.execute(() -> { try { if (!u.matches(AT_HOME)) throw new java.io.IOException("no"); HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection(); c.setInstanceFollowRedirects(false); c.setConnectTimeout(Math.min(wait, 6000)); c.setReadTimeout(wait); c.setRequestMethod("POST"); c.setDoOutput(true); JSONObject h = new JSONObject(head); for (java.util.Iterator<String> i = h.keys(); i.hasNext(); ) { String k = i.next(); c.setRequestProperty(k, h.getString(k)); } byte[] b = Brain.b(body); c.setFixedLengthStreamingMode(b.length); try (OutputStream o = c.getOutputStream()) { o.write(b); } int code = c.getResponseCode(); if (code != 200) nat("no", id, "" + code); else nat("ok", id, read(c)); } catch (Exception e) { nat("no", id, "0"); } }); }

        @JavascriptInterface public void ring(String l) { Bell.set(Main.this, l); }
        @JavascriptInterface public void mayNotify() { if (Build.VERSION.SDK_INT >= 33) ui.post(() -> need(Manifest.permission.POST_NOTIFICATIONS, () -> { })); }
        @JavascriptInterface public void copy(String t) { ui.post(() -> getSystemService(ClipboardManager.class).setPrimaryClip(ClipData.newPlainText("Sagi", t))); }
        @JavascriptInterface public void share(String t) { ui.post(() -> startActivity(Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, t), null))); }
        @JavascriptInterface public String qr(String gray, int w, int h) { try { byte[] y = android.util.Base64.decode(gray, 0); Map<DecodeHintType, Object> k = new HashMap<>(); k.put(DecodeHintType.TRY_HARDER, true); k.put(DecodeHintType.POSSIBLE_FORMATS, Collections.singletonList(BarcodeFormat.QR_CODE)); return new QRCodeReader().decode(new BinaryBitmap(new HybridBinarizer(new PlanarYUVLuminanceSource(y, w, h, 0, 0, w, h, false))), k).getText(); } catch (Exception e) { return ""; } }

        @JavascriptInterface public void listen(int id, String lang, int quiet, boolean longer) { ui.post(() -> need(Manifest.permission.RECORD_AUDIO, () -> hear(id, lang, quiet))); }
        @JavascriptInterface public void guard(boolean on, boolean cloud) { ui.post(() -> { if (!on) { unguard(); return; } if (guards) return; need(Manifest.permission.RECORD_AUDIO, () -> { if (!has(Manifest.permission.RECORD_AUDIO)) { nat("guard", 0, "mic"); return; } guards = true; guardBad = 0; watch(cloud); }); }); }
        @JavascriptInterface public void unlisten() { ui.post(() -> { if (hearing != 0 && ear != null) ear.stopListening(); }); }

        @JavascriptInterface public String voices() { JSONArray l = new JSONArray(); try { List<Voice> v = new ArrayList<>(mouth.getVoices()); v.removeIf(x -> !"en".equals(x.getLocale().getLanguage()) || x.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED)); v.sort((a, b) -> b.getQuality() != a.getQuality() ? b.getQuality() - a.getQuality() : a.getName().compareTo(b.getName())); int n = 0; for (Voice x : v) if (n < 24) l.put(new JSONObject().put("id", x.getName()).put("name", x.getLocale().getDisplayCountry(Locale.US) + " " + ++n + (x.isNetworkConnectionRequired() ? " (online)" : ""))); } catch (Exception ignored) { } return l.toString(); }
        @JavascriptInterface public void say(int id, String t, String v) { ui.post(() -> speak(id, t, v)); }
        @JavascriptInterface public void hush() { ui.post(() -> { int k = saying; saying = 0; mouth.stop(); if (k != 0) nat("ok", k, ""); }); }
    }

    // ---- waiting for "Hey Sagi". It hears on this phone. Only when the owner agrees does it use the online ear of the phone.
    private void unguard() { guards = false; if (guard != null) { try { guard.destroy(); } catch (Exception ignored) { } guard = null; } }
    private void watch(boolean cloud) {
        if (!guards) return; boolean here = Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(this);
        if (!here && !cloud) { guards = false; nat("guard", 0, SpeechRecognizer.isRecognitionAvailable(this) ? "cloud" : "none"); return; }
        if (guard == null) guard = here && !cloud ? SpeechRecognizer.createOnDeviceSpeechRecognizer(this) : SpeechRecognizer.createSpeechRecognizer(this); SpeechRecognizer me = guard;
        Intent how = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE, "en-US").putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true).putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 5).putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        if (Build.VERSION.SDK_INT >= 33) how.putStringArrayListExtra(RecognizerIntent.EXTRA_BIASING_STRINGS, new ArrayList<>(java.util.Arrays.asList("Hey Sagi", "Sagi")));
        me.setRecognitionListener(new RecognitionListener() {
            private void tell(String ev, Bundle b) { ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION); if (guard == me && l != null && !l.isEmpty()) nat(ev, 0, new JSONArray(l).toString()); }
            private void again(int ms) { ui.postDelayed(() -> { if (guards && guard == me) watch(cloud); }, ms); }
            @Override public void onReadyForSpeech(Bundle b) { if (guard == me) { guardBad = 0; nat("guard", 0, "on"); } } @Override public void onBeginningOfSpeech() { } @Override public void onBufferReceived(byte[] b) { } @Override public void onEndOfSpeech() { } @Override public void onEvent(int t, Bundle b) { } @Override public void onRmsChanged(float v) { }
            @Override public void onPartialResults(Bundle b) { tell("near", b); }
            @Override public void onResults(Bundle b) { tell("nearEnd", b); again(120); }
            @Override public void onError(int e) {
                if (guard != me || !guards) return; if (e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) { again(120); return; }
                if (e == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) { unguard(); nat("guard", 0, "mic"); return; }
                if (e == 12 || e == 13) { if (e == 13 && Build.VERSION.SDK_INT >= 33) try { me.triggerModelDownload(how); } catch (Exception ignored) { } unguard(); nat("guard", 0, "lang"); return; }
                if (++guardBad > 8) { unguard(); nat("guard", 0, "bad " + e); return; } try { me.destroy(); } catch (Exception ignored) { } guard = null; ui.postDelayed(() -> { if (guards && guard == null) watch(cloud); }, 700L * guardBad);
            }
        });
        try { me.startListening(how); } catch (Exception e) { unguard(); nat("guard", 0, "bad"); }
    }

    // ---- listening and speaking, with what Android already has
    private void hear(int id, String lang, int quiet) {
        if (!has(Manifest.permission.RECORD_AUDIO)) { nat("no", id, "Please allow the microphone for Sagi in the phone settings."); return; }
        if (!SpeechRecognizer.isRecognitionAvailable(this)) { nat("no", id, "This phone cannot turn speech into words. Please install the Google app."); return; }
        unguard(); if (hearing != 0) { int k = hearing; hearing = 0; nat("ok", k, ""); }
        if (ear != null) ear.destroy(); ear = SpeechRecognizer.createSpeechRecognizer(this); hearing = id; String[] got = {""};
        ear.setRecognitionListener(new RecognitionListener() {
            private String best(Bundle b) { ArrayList<String> l = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION); return l == null || l.isEmpty() ? "" : l.get(0); }
            private void end(String s) { if (hearing != id) return; hearing = 0; nat("ok", id, s.trim()); }
            @Override public void onReadyForSpeech(Bundle b) { } @Override public void onBeginningOfSpeech() { } @Override public void onBufferReceived(byte[] b) { } @Override public void onEndOfSpeech() { } @Override public void onEvent(int t, Bundle b) { }
            @Override public void onRmsChanged(float v) { nat("level", 0, String.format(Locale.US, "%.2f", Math.max(0, Math.min(1, v / 10)))); }
            @Override public void onPartialResults(Bundle b) { String s = best(b); if (!s.isEmpty()) { got[0] = s; nat("words", 0, s); } }
            @Override public void onResults(Bundle b) { String s = best(b); end(s.isEmpty() ? got[0] : s); }
            @Override public void onError(int e) {
                if (hearing != id) return;
                if (e == SpeechRecognizer.ERROR_NO_MATCH || e == SpeechRecognizer.ERROR_SPEECH_TIMEOUT || e == SpeechRecognizer.ERROR_CLIENT || !got[0].isEmpty()) { end(got[0]); return; }
                hearing = 0; nat("no", id, e == SpeechRecognizer.ERROR_NETWORK || e == SpeechRecognizer.ERROR_NETWORK_TIMEOUT ? "Listening needs the internet on this phone, or the offline language in the Google app." : e == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS ? "Please allow the microphone for Sagi in the phone settings." : "I could not listen. Please try again.");
            }
        });
        Intent how = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM).putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang).putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true).putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName()).putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, quiet).putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, quiet);
        // Newer phones hear by themselves when the owner changes the language.
        if (Build.VERSION.SDK_INT >= 34) how.putExtra(RecognizerIntent.EXTRA_ENABLE_LANGUAGE_SWITCH, RecognizerIntent.LANGUAGE_SWITCH_BALANCED).putStringArrayListExtra(RecognizerIntent.EXTRA_LANGUAGE_SWITCH_ALLOWED_LANGUAGES, new ArrayList<>(java.util.Arrays.asList(lang, "te-IN", "hi-IN", "ta-IN", "es-US")));
        ear.startListening(how);
    }
    private void speak(int id, String t, String v) {
        if (saying != 0) { int k = saying; saying = 0; mouth.stop(); nat("ok", k, ""); }
        if (!mouthOk) { nat("no", id, "This phone has no voice yet. Search for Text-to-speech in the phone settings."); return; }
        Voice pick = null; Locale l = v.matches("[a-z]{2}-[A-Z]{2}") ? Locale.forLanguageTag(v) : null;
        try { for (Voice x : mouth.getVoices()) { if (l == null ? x.getName().equals(v) : x.getLocale().getLanguage().equals(l.getLanguage()) && !x.getFeatures().contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED) && !x.isNetworkConnectionRequired() && (pick == null || x.getQuality() > pick.getQuality())) pick = x; } } catch (Exception ignored) { }
        if (pick != null) mouth.setVoice(pick); else if (mouth.setLanguage(l == null ? Locale.US : l) < 0) { nat("no", id, "This phone has no voice for this language. Add it in the phone settings, under Text-to-speech."); return; }
        saying = id; int max = Math.min(3500, TextToSpeech.getMaxSpeechInputLength() - 1), at = 0;
        do { int to = Math.min(t.length(), at + max); if (to < t.length()) { int s = t.lastIndexOf(' ', to); if (s > at) to = s; } mouth.speak(t.substring(at, to), at == 0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD, null, id + (to >= t.length() ? "e" : "p")); at = to; } while (at < t.length());
    }
}
