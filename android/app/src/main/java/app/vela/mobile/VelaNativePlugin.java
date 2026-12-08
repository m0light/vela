package app.vela.mobile;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ActivityInfo;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;
import android.util.Base64;
import android.view.Window;
import android.webkit.WebSettings;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;
import androidx.security.crypto.EncryptedSharedPreferences;
import androidx.security.crypto.MasterKey;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

import okhttp3.Call;
import okhttp3.Callback;
import okhttp3.Headers;
import okhttp3.MediaType;
import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.RequestBody;
import okhttp3.Response;
import okhttp3.ResponseBody;

/**
 * The privileged mobile seam. The renderer's only path to the network, SQLite
 * and the Keystore. Provider header rules still live in TypeScript
 * (`provider-declarations.ts`); this class adds exactly the headers it is
 * given, like the Electron main process does for its session.
 */
@CapacitorPlugin(name = "VelaNative")
public class VelaNativePlugin extends Plugin {

    private static final String PREFS_NAME = "vela.secrets";
    private static final Set<String> SECRET_KEYS = new HashSet<>(Arrays.asList(
            "TmdbApiKey",
            "JellyfinToken",
            "OpenSubtitlesApiKey",
            "OpenSubtitlesUsername",
            "OpenSubtitlesPassword",
            "WyzieApiKey"
    ));
    private static final long MAX_TEXT_BYTES = 12L * 1024 * 1024;
    private static final long MAX_BINARY_BYTES = 24L * 1024 * 1024;

    private final OkHttpClient client = new OkHttpClient.Builder().build();
    private final Map<String, Call> calls = new ConcurrentHashMap<>();
    private SQLiteDatabase database;
    private SharedPreferences secrets;
    private VelaPlayer player;

    // ---------------------------------------------------------------------
    // HTTP
    // ---------------------------------------------------------------------

    @PluginMethod
    public void httpRequest(PluginCall call) {
        String id = call.getString("id", UUID.randomUUID().toString());
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("A URL is required");
            return;
        }
        if (!url.startsWith("https://")) {
            // Provider streams and metadata are HTTPS only. Refusing early keeps
            // a resolver bug from downgrading the transport.
            call.reject("Only https URLs are allowed");
            return;
        }

        String method = call.getString("method", "GET");
        String bodyText = call.getString("body");
        JSObject headerObject = call.getObject("headers", new JSObject());
        String userAgent = WebSettings.getDefaultUserAgent(getContext());
        int timeoutMs = call.getInt("timeoutMs", 45000);

        Request.Builder builder = new Request.Builder().url(url);
        for (Iterator<String> keys = headerObject.keys(); keys.hasNext(); ) {
            String key = keys.next();
            String value = headerObject.optString(key, null);
            if (value == null) continue;
            if (isRestrictedHeader(key)) continue;
            builder.header(key, value);
        }
        if (!headerObject.has("User-Agent")) {
            builder.header("User-Agent", userAgent);
        }

        RequestBody body = null;
        if (bodyText != null && !"GET".equals(method) && !"HEAD".equals(method)) {
            MediaType type = MediaType.parse(
                    headerObject.optString("Content-Type", "application/json; charset=utf-8")
            );
            body = RequestBody.create(bodyText, type);
        }
        builder.method(method, body);

        boolean followRedirects = call.getBoolean("followRedirects", true);
        OkHttpClient requestClient = followRedirects
                ? client
                : client.newBuilder().followRedirects(false).followSslRedirects(false).build();
        Call httpCall = requestClient.newCall(builder.build());
        if (timeoutMs > 0) {
            httpCall.timeout().timeout(timeoutMs, java.util.concurrent.TimeUnit.MILLISECONDS);
        }
        calls.put(id, httpCall);

        httpCall.enqueue(new Callback() {
            @Override
            public void onFailure(Call failed, IOException error) {
                calls.remove(id);
                call.reject(error.getMessage() == null ? "Network request failed" : error.getMessage());
            }

            @Override
            public void onResponse(Call answered, Response response) {
                calls.remove(id);
                try (ResponseBody payload = response.body()) {
                    long length = payload == null ? 0 : payload.contentLength();
                    String contentType = response.header("Content-Type", "");
                    boolean textual = isTextual(contentType);
                    long limit = textual ? MAX_TEXT_BYTES : MAX_BINARY_BYTES;
                    if (length > limit) {
                        call.reject("Response is too large for the bridge");
                        return;
                    }

                    byte[] bytes = payload == null ? new byte[0] : payload.bytes();
                    if (bytes.length > limit) {
                        call.reject("Response is too large for the bridge");
                        return;
                    }

                    JSObject result = new JSObject();
                    result.put("status", response.code());
                    result.put("finalUrl", response.request().url().toString());
                    result.put("bodyEncoding", textual ? "utf8" : "base64");
                    result.put("body", textual
                            ? new String(bytes, StandardCharsets.UTF_8)
                            : Base64.encodeToString(bytes, Base64.NO_WRAP));
                    result.put("headers", headersToJson(response.headers()));
                    call.resolve(result);
                } catch (IOException error) {
                    call.reject(error.getMessage() == null ? "Could not read response" : error.getMessage());
                }
            }
        });
    }

    @PluginMethod
    public void httpCancel(PluginCall call) {
        String id = call.getString("id");
        if (id != null) {
            Call running = calls.remove(id);
            if (running != null) running.cancel();
        }
        call.resolve();
    }

    private static boolean isRestrictedHeader(String key) {
        String lower = key.toLowerCase();
        return lower.equals("host") || lower.equals("connection") || lower.equals("content-length")
                || lower.equals("transfer-encoding") || lower.equals("upgrade");
    }

    private static boolean isTextual(String contentType) {
        if (contentType == null || contentType.isEmpty()) return true;
        String lower = contentType.toLowerCase();
        return lower.startsWith("text/")
                || lower.contains("json")
                || lower.contains("xml")
                || lower.contains("javascript")
                || lower.contains("mpegurl")
                || lower.contains("x-mpegurl");
    }

    private static JSObject headersToJson(Headers headers) {
        JSObject result = new JSObject();
        for (String name : headers.names()) {
            result.put(name, String.join(", ", headers.values(name)));
        }
        return result;
    }

    // ---------------------------------------------------------------------
    // SQLite
    // ---------------------------------------------------------------------

    @PluginMethod
    public void dbOpen(PluginCall call) {
        String name = call.getString("name", "vela.db");
        if (name == null || !name.matches("[A-Za-z0-9_.-]+")) {
            call.reject("Invalid database name");
            return;
        }
        try {
            if (database != null && database.isOpen()) database.close();
            database = getContext().openOrCreateDatabase(name, Context.MODE_PRIVATE, null);
            database.setForeignKeyConstraintsEnabled(true);
            database.enableWriteAheadLogging();
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("Could not open the database: " + error.getMessage());
        }
    }

    private SQLiteDatabase requireDatabase() {
        if (database == null || !database.isOpen()) {
            throw new IllegalStateException("The database is not open");
        }
        return database;
    }

    @PluginMethod
    public void dbExecute(PluginCall call) {
        String sql = call.getString("sql");
        if (sql == null || sql.isEmpty()) {
            call.reject("SQL is required");
            return;
        }
        try {
            SQLiteDatabase db = requireDatabase();
            Object[] args = bindArgs(call);
            db.execSQL(sql, args);
            JSObject result = new JSObject();
            try (Cursor cursor = db.rawQuery("SELECT changes(), last_insert_rowid()", null)) {
                if (cursor.moveToFirst()) {
                    result.put("changes", cursor.getLong(0));
                    result.put("lastInsertId", cursor.getLong(1));
                } else {
                    result.put("changes", 0);
                    result.put("lastInsertId", 0);
                }
            }
            call.resolve(result);
        } catch (RuntimeException error) {
            call.reject(error.getMessage() == null ? "Database statement failed" : error.getMessage());
        }
    }

    @PluginMethod
    public void dbQuery(PluginCall call) {
        String sql = call.getString("sql");
        if (sql == null || sql.isEmpty()) {
            call.reject("SQL is required");
            return;
        }
        try {
            SQLiteDatabase db = requireDatabase();
            String[] args = queryBindArgs(call);
            JSObject result = new JSObject();
            org.json.JSONArray rows = new org.json.JSONArray();
            try (Cursor cursor = db.rawQuery(sql, args)) {
                while (cursor.moveToNext()) {
                    JSObject row = new JSObject();
                    for (int index = 0; index < cursor.getColumnCount(); index += 1) {
                        String column = cursor.getColumnName(index);
                        switch (cursor.getType(index)) {
                            case Cursor.FIELD_TYPE_INTEGER:
                                row.put(column, cursor.getLong(index));
                                break;
                            case Cursor.FIELD_TYPE_FLOAT:
                                row.put(column, cursor.getDouble(index));
                                break;
                            case Cursor.FIELD_TYPE_BLOB:
                                row.put(column, Base64.encodeToString(cursor.getBlob(index), Base64.NO_WRAP));
                                break;
                            case Cursor.FIELD_TYPE_NULL:
                                row.put(column, JSONObject.NULL);
                                break;
                            default:
                                row.put(column, cursor.getString(index));
                                break;
                        }
                    }
                    rows.put(row);
                }
            }
            result.put("rows", rows);
            call.resolve(result);
        } catch (RuntimeException error) {
            call.reject(error.getMessage() == null ? "Database query failed" : error.getMessage());
        }
    }

    private static Object[] bindArgs(PluginCall call) {
        org.json.JSONArray params = call.getArray("params");
        if (params == null) return new Object[0];
        Object[] args = new Object[params.length()];
        for (int index = 0; index < params.length(); index += 1) {
            Object value = params.opt(index);
            if (value == null || value == JSONObject.NULL) {
                args[index] = null;
            } else if (value instanceof Number) {
                args[index] = ((Number) value).doubleValue();
            } else {
                args[index] = value.toString();
            }
        }
        return args;
    }

    /** `rawQuery` takes string arguments even though SQLite stores typed values. */
    private static String[] queryBindArgs(PluginCall call) {
        org.json.JSONArray params = call.getArray("params");
        if (params == null) return new String[0];
        String[] args = new String[params.length()];
        for (int index = 0; index < params.length(); index += 1) {
            Object value = params.opt(index);
            if (value == null || value == JSONObject.NULL) {
                args[index] = null;
            } else {
                args[index] = value.toString();
            }
        }
        return args;
    }

    // ---------------------------------------------------------------------
    // Secrets
    // ---------------------------------------------------------------------

    private SharedPreferences secrets() {
        if (secrets != null) return secrets;
        try {
            MasterKey key = new MasterKey.Builder(getContext())
                    .setKeyScheme(MasterKey.KeyScheme.AES256_GCM)
                    .build();
            secrets = EncryptedSharedPreferences.create(
                    getContext(),
                    PREFS_NAME,
                    key,
                    EncryptedSharedPreferences.PrefKeyEncryptionScheme.AES256_SIV,
                    EncryptedSharedPreferences.PrefValueEncryptionScheme.AES256_GCM
            );
            return secrets;
        } catch (Exception error) {
            throw new IllegalStateException("The Android Keystore is unavailable", error);
        }
    }

    private boolean allowedSecret(PluginCall call) {
        String key = call.getString("key");
        if (key == null || !SECRET_KEYS.contains(key)) {
            call.reject("Unknown secret key");
            return false;
        }
        return true;
    }

    @PluginMethod
    public void secretsGet(PluginCall call) {
        if (!allowedSecret(call)) return;
        String key = call.getString("key");
        try {
            JSObject result = new JSObject();
            result.put("value", secrets().getString(key, null));
            call.resolve(result);
        } catch (RuntimeException error) {
            call.reject(error.getMessage());
        }
    }

    @PluginMethod
    public void secretsSet(PluginCall call) {
        if (!allowedSecret(call)) return;
        String key = call.getString("key");
        String value = call.getString("value");
        if (value == null) {
            call.reject("A secret value is required");
            return;
        }
        try {
            if (!secrets().edit().putString(key, value).commit()) {
                call.reject("Could not save the secret");
                return;
            }
            call.resolve();
        } catch (RuntimeException error) {
            call.reject(error.getMessage());
        }
    }

    @PluginMethod
    public void secretsDelete(PluginCall call) {
        if (!allowedSecret(call)) return;
        String key = call.getString("key");
        try {
            secrets().edit().remove(key).apply();
            call.resolve();
        } catch (RuntimeException error) {
            call.reject(error.getMessage());
        }
    }

    // ---------------------------------------------------------------------
    // Player
    // ---------------------------------------------------------------------

    private VelaPlayer player() {
        if (player == null) {
            player = new VelaPlayer(
                    getContext(),
                    getBridge().getWebView(),
                    event -> notifyListeners("playerEvent", event)
            );
        }
        return player;
    }

    @PluginMethod
    public void playerOpen(PluginCall call) {
        String stream = call.getString("stream");
        if (stream == null || !stream.startsWith("https://")) {
            call.reject("Only https streams are allowed");
            return;
        }
        String format = call.getString("format", "hls");
        double startAtSeconds = call.getDouble("startAtSeconds", 0.0);
        boolean autoplay = Boolean.TRUE.equals(call.getBoolean("autoplay", true));

        JSObject headerObject = call.getObject("headers", new JSObject());
        Map<String, String> headers = new HashMap<>();
        for (Iterator<String> keys = headerObject.keys(); keys.hasNext(); ) {
            String key = keys.next();
            String value = headerObject.optString(key, null);
            if (value != null) headers.put(key, value);
        }

        List<ProviderDataSource.Rule> headerRules = new ArrayList<>();
        JSONArray ruleArray = call.getArray("headerRules");
        if (ruleArray != null) {
            for (int index = 0; index < ruleArray.length(); index += 1) {
                JSONObject rule = ruleArray.optJSONObject(index);
                if (rule == null) continue;
                String host = rule.optString("host", null);
                if (host == null || host.isEmpty()) continue;
                String pathPrefix = rule.optString("pathPrefix", null);
                Map<String, String> ruleHeaders = new HashMap<>();
                JSONObject ruleHeaderObject = rule.optJSONObject("headers");
                if (ruleHeaderObject != null) {
                    for (Iterator<String> keys = ruleHeaderObject.keys(); keys.hasNext(); ) {
                        String key = keys.next();
                        String value = ruleHeaderObject.optString(key, null);
                        if (value != null) ruleHeaders.put(key, value);
                    }
                }
                headerRules.add(new ProviderDataSource.Rule(host, pathPrefix, ruleHeaders));
            }
        }

        getBridge().executeOnMainThread(() -> {
            try {
                player().open(stream, format, startAtSeconds, autoplay, headers, headerRules);
                call.resolve();
            } catch (RuntimeException error) {
                call.reject(error.getMessage() == null ? "Could not open the stream" : error.getMessage());
            }
        });
    }

    @PluginMethod
    public void playerClose(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            if (player != null) player.close();
            call.resolve();
        });
    }

    @PluginMethod
    public void playerPlay(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            if (player != null) player.play();
            call.resolve();
        });
    }

    @PluginMethod
    public void playerPause(PluginCall call) {
        getBridge().executeOnMainThread(() -> {
            if (player != null) player.pause();
            call.resolve();
        });
    }

    @PluginMethod
    public void playerSeek(PluginCall call) {
        double seconds = call.getDouble("seconds", 0.0);
        getBridge().executeOnMainThread(() -> {
            if (player != null) player.seekTo(seconds);
            call.resolve();
        });
    }

    @PluginMethod
    public void playerSetVolume(PluginCall call) {
        double volume = call.getDouble("volume", 1.0);
        boolean muted = Boolean.TRUE.equals(call.getBoolean("muted", false));
        getBridge().executeOnMainThread(() -> {
            if (player != null) player.setVolume(volume, muted);
            call.resolve();
        });
    }

    @PluginMethod
    public void playerSetRate(PluginCall call) {
        double rate = call.getDouble("rate", 1.0);
        getBridge().executeOnMainThread(() -> {
            if (player != null) player.setRate(rate);
            call.resolve();
        });
    }

    @PluginMethod
    public void playerSetQuality(PluginCall call) {
        Integer height = call.getInt("height");
        getBridge().executeOnMainThread(() -> {
            if (player != null) player.setQuality(height);
            call.resolve();
        });
    }

    @PluginMethod
    public void playerSetDisplayMode(PluginCall call) {
        String mode = call.getString("mode", "fit");
        getBridge().executeOnMainThread(() -> {
            if (player != null) player.setDisplayMode(mode);
            call.resolve();
        });
    }

    @PluginMethod
    public void playerSetAudio(PluginCall call) {
        String trackId = call.getString("trackId");
        getBridge().executeOnMainThread(() -> {
            if (player != null) player.setAudioTrack(trackId);
            call.resolve();
        });
    }

    @PluginMethod
    public void playerSetSubtitle(PluginCall call) {
        String trackId = call.getString("trackId");
        getBridge().executeOnMainThread(() -> {
            if (player != null) player.setTextTrack(trackId);
            call.resolve();
        });
    }

    // ---------------------------------------------------------------------
    // App
    // ---------------------------------------------------------------------

    @PluginMethod
    public void appOpenExternal(PluginCall call) {
        String url = call.getString("url");
        if (url == null) {
            call.reject("A URL is required");
            return;
        }
        Uri uri = Uri.parse(url);
        if (!"https".equals(uri.getScheme()) && !"http".equals(uri.getScheme())) {
            call.reject("Only http(s) links can open externally");
            return;
        }
        try {
            Intent intent = new Intent(Intent.ACTION_VIEW, uri);
            intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            getContext().startActivity(intent);
            call.resolve();
        } catch (RuntimeException error) {
            call.reject("No app can open that link");
        }
    }

    @PluginMethod
    public void appDataDir(PluginCall call) {
        JSObject result = new JSObject();
        result.put("path", getContext().getApplicationInfo().dataDir);
        call.resolve(result);
    }

    @PluginMethod
    public void appSetFullscreen(PluginCall call) {
        boolean fullscreen = Boolean.TRUE.equals(call.getBoolean("fullscreen", false));
        if (getActivity() == null) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            Window window = getActivity().getWindow();
            WindowCompat.setDecorFitsSystemWindows(window, !fullscreen);
            WindowInsetsControllerCompat controller =
                    WindowCompat.getInsetsController(window, window.getDecorView());
            if (fullscreen) {
                controller.hide(WindowInsetsCompat.Type.systemBars());
                controller.setSystemBarsBehavior(
                        WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
                );
            } else {
                controller.show(WindowInsetsCompat.Type.systemBars());
            }
            call.resolve();
        });
    }

    /**
     * The player's rotate button locks the activity while it is open. `auto`
     * releases the lock so the rest of the app follows the device again.
     */
    @PluginMethod
    public void appSetOrientation(PluginCall call) {
        String orientation = call.getString("orientation", "auto");
        if (getActivity() == null) {
            call.resolve();
            return;
        }
        getActivity().runOnUiThread(() -> {
            int requested;
            if ("landscape".equals(orientation)) {
                requested = ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE;
            } else if ("portrait".equals(orientation)) {
                requested = ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT;
            } else {
                requested = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
            }
            getActivity().setRequestedOrientation(requested);
            call.resolve();
        });
    }

    @PluginMethod
    public void appInfo(PluginCall call) {
        JSObject result = new JSObject();
        result.put("version", BuildConfig.VERSION_NAME);
        result.put("platform", "android");
        call.resolve(result);
    }

    @PluginMethod
    public void appCheckUpdate(PluginCall call) {
        // The distribution channel is a manually installed APK. The update
        // manifest URL lands with the release pipeline; until then the app
        // correctly reports that it is current.
        JSObject result = new JSObject();
        result.put("version", JSONObject.NULL);
        call.resolve(result);
    }

    @Override
    protected void handleOnPause() {
        // ExoPlayer keeps decoding in the background otherwise. Picture-in-
        // picture will opt out of this once the native player owns it.
        if (player != null) player.pauseIfPlaying();
        super.handleOnPause();
    }

    @Override
    protected void handleOnDestroy() {
        for (Call call : calls.values()) call.cancel();
        calls.clear();
        if (player != null) {
            player.release();
            player = null;
        }
        if (database != null) database.close();
        database = null;
        super.handleOnDestroy();
    }
}
