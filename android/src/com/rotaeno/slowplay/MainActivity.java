package com.rotaeno.slowplay;

import android.app.Activity;
import android.content.ContentResolver;
import android.content.Intent;
import android.database.Cursor;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.OpenableColumns;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.MimeTypeMap;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.ConsoleMessage;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

@SuppressWarnings("deprecation") // Legacy immersive mode and Activity result APIs for API 24.
public final class MainActivity extends Activity {
    private static final String ENTRY = "file:///android_asset/www/index.html";
    private static final String TAG = "SlowPlay";
    private static final int PICK_CHART = 101;
    private static final int PICK_AUDIO = 102;
    private final ExecutorService imports = Executors.newSingleThreadExecutor();
    private WebView webView;
    private boolean picking;
    private boolean restored;
    private volatile Uri lastAudioUri;
    private SensorManager senses;
    private final DeviceRotation rotation = new DeviceRotation();

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        picking = state != null && state.getBoolean("picking");
        webView = new WebView(this);
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setAllowFileAccess(true);
        settings.setAllowFileAccessFromFileURLs(true);
        settings.setAllowUniversalAccessFromFileURLs(true);
        settings.setAllowContentAccess(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage m) {
                Log.i("SlowPlayJS", m.message() + "  @" + m.lineNumber());
                return true;
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public void onPageFinished(WebView view, String url) {
                restoreLastImports();
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // Do not navigate to another document with the native bridge attached.
                return true;
            }

            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                String scheme = uri.getScheme();
                if ("https".equalsIgnoreCase(scheme) && "appassets.local".equalsIgnoreCase(uri.getAuthority())) {
                    String path = uri.getPath();
                    if (path != null && path.startsWith("/www/")) {
                        return LocalFiles.serveAsset(getAssets(), path.substring("/www/".length()));
                    }
                    return LocalFiles.serve(getFilesDir(), request,
                            getPreferences(MODE_PRIVATE).getString("audioMime", "audio/mpeg"));
                }
                if (("file".equals(scheme) && uri.toString().startsWith("file:///android_asset/www/"))
                        || "data".equals(scheme) || "blob".equals(scheme)) {
                    return null;
                }
                return LocalFiles.error(403, "Forbidden");
            }
        });
        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");
        setContentView(webView);
        webView.loadUrl(ENTRY);
        enterImmersiveMode();
        senses = (SensorManager) getSystemService(SENSOR_SERVICE);
    }

    @Override
    protected void onResume() {
        super.onResume();
        startSensors();
    }

    @Override
    protected void onPause() {
        stopSensors();
        super.onPause();
    }

    private void startSensors() {
        if (senses == null) senses = (SensorManager) getSystemService(SENSOR_SERVICE);
        if (senses == null) return;
        Sensor rot = senses.getDefaultSensor(Sensor.TYPE_ROTATION_VECTOR);
        if (rot == null) rot = senses.getDefaultSensor(Sensor.TYPE_GAME_ROTATION_VECTOR);
        if (rot != null) senses.registerListener(rotation, rot, SensorManager.SENSOR_DELAY_GAME);
        Sensor gyro = senses.getDefaultSensor(Sensor.TYPE_GYROSCOPE);
        if (gyro != null) senses.registerListener(rotation, gyro, SensorManager.SENSOR_DELAY_GAME);
    }

    private void stopSensors() {
        if (senses != null) senses.unregisterListener(rotation);
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        state.putBoolean("picking", picking);
        super.onSaveInstanceState(state);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) enterImmersiveMode();
    }

    private void enterImmersiveMode() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController controller = getWindow().getInsetsController();
            if (controller != null) {
                controller.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
                controller.hide(WindowInsets.Type.systemBars());
            }
        } else {
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null) {
            webView.evaluateJavascript("window.onAndroidBack && window.onAndroidBack()", result -> {
                if ("false".equals(result)) finish();
            });
        }
    }

    @Override
    protected void onDestroy() {
        imports.shutdown();
        if (webView != null) {
            webView.removeJavascriptInterface("AndroidBridge");
            setContentView(new View(this));
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    private final class Bridge {
        @JavascriptInterface
        public void pickFile(String kind) {
            if (!"chart".equals(kind) && !"audio".equals(kind)) return;
            runOnUiThread(() -> openPicker(kind));
        }

        /** "desk" = gravity/compass heading (phone flat on a table), "hand" = integrated twist. */
        @JavascriptInterface
        public float getRotationDeg(String mode) {
            if ("desk".equals(mode)) return rotation.desktopDeg();
            if ("hand".equals(mode)) return rotation.handheldDeg();
            return 0f;
        }

        @JavascriptInterface
        public void calibrateRotation() {
            rotation.calibrate();
        }

        @JavascriptInterface
        public String getRotationSupport() {
            return rotation.support();
        }

        @JavascriptInterface
        public String getAppVersion() {
            return "1.0";
        }

        /**
         * Fallback for WebView builds whose media pipeline bypasses
         * shouldInterceptRequest: hand back the original document URI so the
         * audio element can read it directly through the persisted grant.
         */
        @JavascriptInterface
        public String getFallbackAudioUrl() {
            Uri uri = lastAudioUri;
            return uri == null ? "" : uri.toString();
        }

        @JavascriptInterface
        public void keepScreenOn(boolean on) {
            runOnUiThread(() -> {
                if (webView == null) return;
                if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            });
        }
    }

    private void openPicker(String kind) {
        if (picking || webView == null || isFinishing()) return;
        boolean chart = "chart".equals(kind);
        Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT)
                .addCategory(Intent.CATEGORY_OPENABLE)
                .setType(chart ? "*/*" : "audio/*");
        try {
            picking = true;
            startActivityForResult(intent, chart ? PICK_CHART : PICK_AUDIO);
        } catch (RuntimeException exception) {
            picking = false;
            Log.w(TAG, "Could not open document picker", exception);
            notifyPicked(kind, -1, "");
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != PICK_CHART && requestCode != PICK_AUDIO) return;
        boolean chart = requestCode == PICK_CHART;
        String kind = chart ? "chart" : "audio";
        Uri uri = resultCode == RESULT_OK && data != null ? data.getData() : null;
        if (uri == null) {
            picking = false;
            notifyPicked(kind, -1, "");
        } else {
            // Picker state is no longer needed for Activity recreation after a result is delivered.
            picking = false;
            if (!chart) {
                // Keep a durable grant so the media fallback path stays readable.
                try {
                    getContentResolver().takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION);
                } catch (SecurityException exception) {
                    Log.w(TAG, "Could not persist audio read grant", exception);
                }
                lastAudioUri = uri;
            }
            imports.execute(() -> importFile(kind, chart, uri));
        }
    }

    private void importFile(String kind, boolean chart, Uri uri) {
        File temp = null;
        try {
            ContentResolver resolver = getContentResolver();
            String name = displayName(resolver, uri);
            String mime = chart ? null : audioMime(resolver, uri, name);
            temp = File.createTempFile(kind + "-", ".tmp", getFilesDir());
            long size = 0;
            try (InputStream input = resolver.openInputStream(uri);
                 FileOutputStream output = new FileOutputStream(temp)) {
                if (input == null) throw new IOException("Provider returned no stream");
                byte[] buffer = new byte[64 * 1024];
                int count;
                while ((count = input.read(buffer)) != -1) {
                    output.write(buffer, 0, count);
                    size += count;
                }
            }
            File destination = new File(getFilesDir(), chart ? "chart.txt" : "audio.dat");
            // Publish only the completed copy; an open stream for the old file stays valid.
            if (!temp.renameTo(destination)) throw new IOException("Could not publish imported file");
            if (!chart) getPreferences(MODE_PRIVATE).edit().putString("audioMime", mime).apply();
            long copied = size;
            runOnUiThread(() -> notifyPicked(kind, copied, name));
        } catch (IOException | RuntimeException exception) {
            Log.w(TAG, "Could not import " + kind, exception);
            runOnUiThread(() -> notifyPicked(kind, -1, ""));
        } finally {
            if (temp != null && temp.exists() && !temp.delete()) {
                Log.w(TAG, "Could not remove temporary import");
            }
        }
    }

    private static String displayName(ContentResolver resolver, Uri uri) {
        try (Cursor cursor = resolver.query(uri, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) {
            if (cursor != null && cursor.moveToFirst() && !cursor.isNull(0)) return cursor.getString(0);
        }
        String name = uri.getLastPathSegment();
        return name != null ? name : "";
    }

    private static String audioMime(ContentResolver resolver, Uri uri, String name) {
        int dot = name.lastIndexOf('.');
        if (dot >= 0) {
            String ext = name.substring(dot + 1).toLowerCase(Locale.ROOT);
            switch (ext) {
                case "ogg": case "oga": case "opus": return "audio/ogg";
                case "m4a": return "audio/mp4";
                case "wav": return "audio/wav";
                default:
                    String mime = MimeTypeMap.getSingleton().getMimeTypeFromExtension(ext);
                    if (mime != null && mime.startsWith("audio/")) return mime;
            }
        }
        String mime = resolver.getType(uri);
        return mime != null && mime.matches("audio/[A-Za-z0-9.+_-]+") ? mime : "audio/mpeg";
    }

    /** Re-open whatever was imported last time, so a session survives app restarts. */
    private void restoreLastImports() {
        if (restored || webView == null) return;
        restored = true;
        File chart = new File(getFilesDir(), "chart.txt");
        if (chart.isFile() && chart.length() > 0) {
            notifyPicked("chart", chart.length(), "上次载入的谱面");
        }
        File audio = new File(getFilesDir(), "audio.dat");
        if (audio.isFile() && audio.length() > 0) {
            notifyPicked("audio", audio.length(), "上次载入的音频");
        }
    }

    private void notifyPicked(String kind, long size, String name) {
        if (webView == null || isFinishing()) return;
        String escapedName = JSONObject.quote(name).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
        webView.evaluateJavascript("if (typeof window.onFilePicked === 'function') window.onFilePicked("
                + JSONObject.quote(kind) + "," + size + "," + escapedName + ")", null);
    }

    /**
     * Turns the phone's own rotation into the chart rotation Rotaeno applies:
     * "desk" uses the heading of the device (gravity/compass, phone lying flat),
     * "hand" integrates the twist around the axis perpendicular to the screen.
     */
    static final class DeviceRotation implements SensorEventListener {
        private final float[] matrix = new float[9];
        private final float[] orient = new float[3];
        private float azimuth = 0f;
        private float azimuthRaw = 0f;
        private boolean haveAzimuth = false;
        private float deskOffset = 0f;
        private float twist = 0f;
        private float twistOffset = 0f;
        private long lastGyroNs = 0L;
        private boolean haveGyroSample = false;
        private boolean haveRotationVector = false;
        volatile boolean hasGyroSensor = false;

        @Override
        public void onSensorChanged(SensorEvent event) {
            int type = event.sensor.getType();
            if (type == Sensor.TYPE_ROTATION_VECTOR || type == Sensor.TYPE_GAME_ROTATION_VECTOR) {
                SensorManager.getRotationMatrixFromVector(matrix, event.values);
                SensorManager.getOrientation(matrix, orient);
                float az = (float) Math.toDegrees(orient[0]);
                if (!haveAzimuth) {
                    azimuth = 0f;
                    azimuthRaw = az;
                    haveAzimuth = true;
                }
                float delta = az - azimuthRaw;
                while (delta > 180f) delta -= 360f;
                while (delta < -180f) delta += 360f;
                azimuth += delta;
                azimuthRaw = az;
                haveRotationVector = true;
            } else if (type == Sensor.TYPE_GYROSCOPE) {
                long now = event.timestamp;
                if (haveGyroSample) {
                    float dt = (now - lastGyroNs) / 1.0e9f;
                    if (dt > 0f && dt < 0.25f) {
                        twist += (float) Math.toDegrees(event.values[2] * dt);
                    }
                }
                lastGyroNs = now;
                haveGyroSample = true;
                hasGyroSensor = true;
            }
        }

        @Override
        public void onAccuracyChanged(Sensor sensor, int accuracy) { }

        float desktopDeg() { return azimuth - deskOffset; }

        float handheldDeg() { return twist - twistOffset; }

        void calibrate() {
            deskOffset = azimuth;
            twistOffset = twist;
        }

        String support() {
            StringBuilder out = new StringBuilder();
            if (haveRotationVector) out.append("rot");
            if (hasGyroSensor) out.append(out.length() > 0 ? "+gyro" : "gyro");
            return out.length() == 0 ? "none" : out.toString();
        }
    }
}
