package com.bhanuvejendla.sagi;

import android.bluetooth.BluetoothAdapter;
import android.bluetooth.BluetoothDevice;
import android.bluetooth.BluetoothHidDevice;
import android.bluetooth.BluetoothHidDeviceAppSdpSettings;
import android.bluetooth.BluetoothManager;
import android.bluetooth.BluetoothProfile;
import android.content.Context;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * This phone as a Bluetooth keyboard and mouse, for a computer where nothing can be installed. The computer sees an ordinary keyboard.
 * It only presses keys that the owner tapped on the deck. It cannot read anything from the computer.
 */
@SuppressWarnings("MissingPermission")
final class Hands extends BluetoothHidDevice.Callback implements BluetoothProfile.ServiceListener {
    interface Told { void state(String json); }
    // Keyboard (1), sound, music and brightness (2), mouse with a wheel (3).
    private static final byte[] MAP = hex("05010906a1018501050719e029e71500250175019508810295017508810195067508150026ff000507190029ff8100c0"
        + "050c0901a10185021500 26ff0319002aff03751095018100c0".replace(" ", "")
        + "05010902a10185030901a100050919012903150025019503750181029501750581030501093009310938158125 7f750895038106c0c0".replace(" ", ""));
    private static byte[] hex(String s) { byte[] b = new byte[s.length() / 2]; for (int i = 0; i < b.length; i++) b[i] = (byte) Integer.parseInt(s.substring(i * 2, i * 2 + 2), 16); return b; }

    private final Context ctx; private final Told told; private final BluetoothAdapter blue; private final ExecutorService line = Executors.newSingleThreadExecutor();
    private volatile BluetoothHidDevice hid; private volatile BluetoothDevice pc; private volatile boolean ready; private String last = ""; private boolean asked;

    Hands(Context c, Told t) { ctx = c; told = t; BluetoothManager m = c.getSystemService(BluetoothManager.class); blue = m == null ? null : m.getAdapter(); }
    boolean on() { return blue != null && blue.isEnabled(); }
    boolean has() { return blue != null; }
    BluetoothAdapter adapter() { return blue; }

    /** Starts being a keyboard, and goes back to the computer from last time when its address is given. */
    synchronized void start(String address) {
        if (address != null && !address.isEmpty()) last = address;
        if (blue == null) { say("none", ""); return; } if (!blue.isEnabled()) { say("off", ""); return; }
        if (hid == null) { if (!asked) { asked = true; if (!blue.getProfileProxy(ctx, this, BluetoothProfile.HID_DEVICE)) { asked = false; say("none", ""); } } return; }
        if (!ready) register(); else if (pc == null) back(); else say("on", name(pc));
    }
    private void register() {
        BluetoothHidDeviceAppSdpSettings s = new BluetoothHidDeviceAppSdpSettings("Sagi", "Sagi control deck", "Sagi", BluetoothHidDevice.SUBCLASS1_COMBO, MAP);
        if (!hid.registerApp(s, null, null, line, this)) say("none", "");
    }
    private void back() { if (!BluetoothAdapter.checkBluetoothAddress(last)) { say("ready", ""); return; } say("wait", ""); try { hid.connect(blue.getRemoteDevice(last)); } catch (Exception e) { say("ready", ""); } }
    @Override public void onServiceConnected(int p, BluetoothProfile x) { hid = (BluetoothHidDevice) x; try { register(); } catch (SecurityException e) { say("no", ""); } }
    @Override public void onServiceDisconnected(int p) { hid = null; ready = false; pc = null; asked = false; say("off", ""); }
    @Override public void onAppStatusChanged(BluetoothDevice d, boolean r) { ready = r; if (r) { if (d != null && last.isEmpty()) last = d.getAddress(); back(); } else { pc = null; say("off", ""); } }
    @Override public void onConnectionStateChanged(BluetoothDevice d, int s) {
        if (s == BluetoothProfile.STATE_CONNECTED) { pc = d; last = d.getAddress(); say("on", name(d)); }
        else if (s == BluetoothProfile.STATE_DISCONNECTED && (pc == null || pc.equals(d))) { pc = null; say("ready", ""); }
    }
    @Override public void onGetReport(BluetoothDevice d, byte type, byte id, int n) { BluetoothHidDevice h = hid; if (h != null) h.replyReport(d, type, id, new byte[id == 1 ? 8 : id == 2 ? 2 : 4]); }
    private static String name(BluetoothDevice d) { String n = null; try { n = d.getName(); } catch (SecurityException e) { } return n == null ? "computer" : n; }
    private void say(String s, String n) { try { told.state(new JSONObject().put("s", s).put("name", n).put("at", last).toString()); } catch (Exception e) { } }

    /** Steps, one after the other: ["k", modifiers, key], ["c", sound or music key], ["t", "text"], ["w", milliseconds]. */
    boolean play(String json) {
        if (pc == null) return false; final JSONArray l; try { l = new JSONArray(json); } catch (Exception e) { return false; }
        line.execute(() -> { try { for (int i = 0; i < l.length() && pc != null; i++) { JSONArray s = l.getJSONArray(i); switch (s.getString(0)) {
            case "k": key(s.getInt(1), s.getInt(2)); break; case "w": Thread.sleep(Math.min(3000, s.getInt(1))); break;
            case "c": int u = s.getInt(1); send(2, new byte[]{(byte) u, (byte) (u >> 8)}); Thread.sleep(18); send(2, new byte[2]); Thread.sleep(18); break;
            case "t": for (char c : s.getString(1).toCharArray()) type(c); break; default: } } } catch (Exception e) { } finally { try { send(1, new byte[8]); } catch (Exception e) { } } });
        return true;
    }
    private void send(int id, byte[] b) { BluetoothHidDevice h = hid; BluetoothDevice d = pc; if (h != null && d != null) h.sendReport(d, id, b); }
    private void key(int mod, int k) throws InterruptedException {
        if (mod != 0) { send(1, new byte[]{(byte) mod, 0, 0, 0, 0, 0, 0, 0}); Thread.sleep(14); }
        send(1, new byte[]{(byte) mod, 0, (byte) k, 0, 0, 0, 0, 0}); Thread.sleep(22); if (mod != 0) { send(1, new byte[]{(byte) mod, 0, 0, 0, 0, 0, 0, 0}); Thread.sleep(10); } send(1, new byte[8]); Thread.sleep(12);
    }
    private static final String PLAIN = "-=[]\\ ;'`,./", SHIFT = "_+{}| :\"~<>?", DIGIT = ")!@#$%^&*(";
    private static final int[] AT = {45, 46, 47, 48, 49, 44, 51, 52, 53, 54, 55, 56};
    private void type(char c) throws InterruptedException {
        int i; if (c >= 'a' && c <= 'z') key(0, 4 + c - 'a'); else if (c >= 'A' && c <= 'Z') key(2, 4 + c - 'A'); else if (c >= '1' && c <= '9') key(0, 30 + c - '1'); else if (c == '0') key(0, 39);
        else if ((i = PLAIN.indexOf(c)) >= 0) key(0, AT[i]); else if ((i = SHIFT.indexOf(c)) >= 0) key(2, AT[i]); else if ((i = DIGIT.indexOf(c)) >= 0) key(2, i == 0 ? 39 : 29 + i);
        else if (c == '\n') key(2, 40); // a new line, never "send"
    }
    void mouse(int x, int y, int buttons, int wheel) { if (pc != null) line.execute(() -> send(3, new byte[]{(byte) (buttons & 7), clip(x), clip(y), clip(wheel)})); }
    private static byte clip(int v) { return (byte) Math.max(-127, Math.min(127, v)); }
    void forget() { BluetoothHidDevice h = hid; BluetoothDevice d = pc; last = ""; if (h != null && d != null) h.disconnect(d); }
    void close() { BluetoothHidDevice h = hid; if (h != null) { try { h.unregisterApp(); } catch (Exception e) { } blue.closeProfileProxy(BluetoothProfile.HID_DEVICE, h); } hid = null; pc = null; ready = false; asked = false; }
}
