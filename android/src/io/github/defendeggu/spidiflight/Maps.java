package io.github.defendeggu.spidiflight;

import android.content.Context;
import android.content.pm.ApplicationInfo;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.DataInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.regex.Pattern;

/**
 * Map modules in the storage of the app (concept M12), the same rules as server/src/maps.ts: which ones exist, where
 * they are and their checksums is part of the game (maps.json), the page can only name one. A module is complete
 * or not there at all. One for the whole app: a download goes on when the activity is made anew.
 */
final class Maps {
    private static final String TAG = "SpidiFlight";
    /** start of the file of a module, see scripts/pack-region.mjs */
    private static final byte[] MAGIC = "SPIDIMAP1\n".getBytes(StandardCharsets.US_ASCII);
    private static final int MAX_HEAD = 8 * 1024 * 1024;
    private static final int STALL_MS = 60_000;
    private static final Pattern FILE = Pattern.compile("(?:[a-z0-9]+/){0,2}-?[a-z0-9]+(?:_-?[0-9]+)?(?:\\.[a-f0-9]{8})?\\.(?:bin|json)");
    private static final Pattern FOLDER = Pattern.compile("[a-z0-9]{2,20}-[a-f0-9]{8}");
    private static final Pattern ID = Pattern.compile("[a-z0-9]{2,20}");
    private static final Pattern SHA = Pattern.compile("[a-f0-9]{64}");

    private static Maps one;

    static synchronized Maps of(Context context) {
        if (one == null) one = new Maps(context.getApplicationContext());
        return one;
    }

    private static final class Entry {
        String id, name, url, sha256;
        long size;

        String folder() {
            return id + "-" + sha256.substring(0, 8);
        }
    }

    private final File dir;
    private final Entry[] entries;
    private String busy;
    private double share;
    private String failed;

    private Maps(Context context) {
        // no backup to the cloud: it can be loaded again
        dir = new File(context.getNoBackupFilesDir(), "maps");
        entries = read(context);
        // left over from a stop in the middle of a download
        for (String name : names()) if (name.endsWith(".part")) delete(new File(dir, name));
    }

    private static Entry[] read(Context context) {
        // the test build gets its module from the computer with the emulator
        boolean test = (context.getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0;
        try (InputStream in = context.getAssets().open("game/maps.json")) {
            JSONArray list = new JSONArray(new String(all(in), StandardCharsets.UTF_8));
            Entry[] out = new Entry[list.length()];
            for (int i = 0; i < out.length; i++) {
                JSONObject o = list.getJSONObject(i);
                Entry e = out[i] = new Entry();
                e.id = o.getString("id");
                e.name = o.getString("name");
                e.url = o.getString("url");
                e.sha256 = o.getString("sha256");
                e.size = o.getLong("size");
                if (!ID.matcher(e.id).matches() || !SHA.matcher(e.sha256).matches() || !(test || e.url.startsWith("https://"))) throw new JSONException("Eintrag " + i);
            }
            return out;
        } catch (IOException | JSONException e) {
            return new Entry[0];
        }
    }

    private static byte[] all(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] b = new byte[65536];
        for (int n; (n = in.read(b)) > 0; ) out.write(b, 0, n);
        return out.toByteArray();
    }

    private String[] names() {
        String[] names = dir.list();
        return names == null ? new String[0] : names;
    }

    /** Is this the folder of some version of the module? */
    private static boolean version(Entry e, String name) {
        return name.startsWith(e.id + "-") && name.length() == e.id.length() + 9 && FOLDER.matcher(name).matches();
    }

    /** Answer for /api/maps, as in shared/src/terrain/maps.ts (MapsInfo). */
    synchronized String info() {
        try {
            JSONArray maps = new JSONArray();
            for (Entry e : entries) {
                boolean ready = new File(dir, e.folder()).isDirectory(), old = false;
                for (String n : names()) old |= !ready && version(e, n);
                maps.put(new JSONObject().put("id", e.id).put("name", e.name).put("size", e.size).put("old", old)
                        .put("folder", ready ? e.folder() : JSONObject.NULL)
                        .put("loading", e.id.equals(busy) ? share : JSONObject.NULL)
                        .put("error", e.id.equals(failed) ? "Die Karte liess sich nicht vollständig laden" : JSONObject.NULL));
            }
            return new JSONObject().put("change", "free").put("maps", maps).toString();
        } catch (JSONException e) {
            throw new IllegalStateException(e);
        }
    }

    /** File behind /maps/…, null for anything else. */
    InputStream open(String path) throws IOException {
        String[] p = path.split("/", 4);
        if (p.length < 4 || !FOLDER.matcher(p[2]).matches() || !FILE.matcher(p[3]).matches()) return null;
        return new FileInputStream(new File(new File(dir, p[2]), p[3]));
    }

    synchronized void change(String action, String id) {
        if (busy != null) return;
        for (Entry e : entries) {
            if (!e.id.equals(id)) continue;
            failed = null;
            if ("remove".equals(action)) {
                for (String n : names()) if (version(e, n)) delete(new File(dir, n));
            } else if ("load".equals(action) && !new File(dir, e.folder()).isDirectory()) {
                busy = e.id;
                share = 0;
                new Thread(() -> run(e), "Karte").start();
            }
        }
    }

    private void run(Entry e) {
        boolean ok = false;
        try {
            load(e);
            ok = true;
        } catch (IOException | JSONException | NoSuchAlgorithmException | RuntimeException x) {
            Log.w(TAG, "Karte " + e.id, x);
        }
        synchronized (this) {
            busy = null;
            if (!ok) failed = e.id;
        }
    }

    private void load(Entry e) throws IOException, JSONException, NoSuchAlgorithmException {
        File target = new File(dir, e.folder()), file = new File(dir, e.folder() + ".file.part"), folder = new File(dir, e.folder() + ".part");
        if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("kein Platz");
        try {
            download(e, file);
            unpack(file, folder);
            if (!folder.renameTo(target)) throw new IOException("umbenennen");
            for (String n : names()) if (version(e, n) && !n.equals(e.folder())) delete(new File(dir, n));
        } finally {
            delete(file);
            delete(folder);
        }
    }

    private void download(Entry e, File file) throws IOException, NoSuchAlgorithmException {
        HttpURLConnection c = (HttpURLConnection) new URL(e.url).openConnection();
        c.setConnectTimeout(STALL_MS);
        c.setReadTimeout(STALL_MS);
        try (InputStream in = c.getInputStream(); OutputStream out = new FileOutputStream(file)) {
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            byte[] b = new byte[65536];
            long size = 0;
            for (int n; (n = in.read(b)) > 0; ) {
                size += n;
                if (size > e.size) throw new IOException("zu gross");
                sha.update(b, 0, n);
                out.write(b, 0, n);
                synchronized (this) {
                    share = Math.min(0.97, (double) size / e.size);
                }
            }
            StringBuilder hex = new StringBuilder();
            for (byte x : sha.digest()) hex.append(String.format("%02x", x));
            if (size != e.size || !hex.toString().equals(e.sha256)) throw new IOException("Prüfsumme stimmt nicht");
        } finally {
            c.disconnect();
        }
    }

    private static void unpack(File file, File folder) throws IOException, JSONException {
        try (DataInputStream in = new DataInputStream(new BufferedInputStream(new FileInputStream(file), 1 << 16))) {
            byte[] magic = new byte[MAGIC.length];
            in.readFully(magic);
            int n = Integer.reverseBytes(in.readInt());
            if (!java.util.Arrays.equals(magic, MAGIC) || n < 0 || n > MAX_HEAD) throw new IOException("keine Karte");
            byte[] head = new byte[n];
            in.readFully(head);
            JSONArray files = new JSONArray(new String(head, StandardCharsets.UTF_8));
            for (int i = 0; i < files.length(); i++) {
                JSONArray f = files.getJSONArray(i);
                String name = f.getString(0);
                long bytes = f.getLong(1);
                if (!FILE.matcher(name).matches() || bytes < 0 || bytes > file.length()) throw new IOException("unerlaubter Dateiname");
                byte[] data = new byte[(int) bytes];
                in.readFully(data);
                File to = new File(folder, name), parent = to.getParentFile();
                if (!parent.isDirectory() && !parent.mkdirs()) throw new IOException("kein Platz");
                try (OutputStream out = new FileOutputStream(to)) {
                    out.write(data);
                }
            }
            if (in.read() >= 0) throw new IOException("Datei zu lang");
        }
    }

    private static void delete(File f) {
        File[] inside = f.listFiles();
        if (inside != null) for (File x : inside) delete(x);
        if (f.exists() && !f.delete()) Log.w(TAG, "nicht gelöscht: " + f);
    }
}
