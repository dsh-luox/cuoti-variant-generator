package com.cuoti.variant;

import android.app.Activity;
import android.content.ClipData;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Matrix;
import android.net.Uri;
import android.os.Bundle;
import android.provider.MediaStore;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;
import android.view.View;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

import androidx.core.content.FileProvider;
import androidx.exifinterface.media.ExifInterface;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.nio.charset.StandardCharsets;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * 错题变式 · 手机版 v0.1
 *
 * 原生壳非常薄：
 *  - 全屏 WebView 加载内置的界面（assets/www，离线可用）
 *  - 原生桥：安全保存 API Key、直连 DeepSeek HTTPS、系统相机 / 相册
 *  - 所有大模型请求由手机直接发往官方 api.deepseek.com，不经任何自有服务器
 */
public class MainActivity extends Activity {
    private static final String TAG = "CuotiVariant";
    private static final int REQ_CAMERA = 1001;
    private static final int REQ_GALLERY = 1002;
    private static final String PREFS = "cuoti_secure_prefs";
    private static final String BLOB_KEY = "api_key_blob";
    private static final String KEY_ALIAS = "cuoti_api_key_master";
    private static final String API_BASE = "https://api.deepseek.com";
    private static final int MAX_EDGE = 1600;

    private WebView webView;
    private Uri cameraUri;
    private File cameraFile;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        webView = new WebView(this);
        webView.setBackgroundColor(Color.rgb(247, 241, 232));
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setTextZoom(100);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setMediaPlaybackRequiresUserGesture(true);

        webView.addJavascriptInterface(new Bridge(), "CuotiNative");
        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleExternalUri(request.getUrl());
            }

            @SuppressWarnings("deprecation")
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleExternalUri(Uri.parse(url));
            }
        });
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onConsoleMessage(ConsoleMessage message) {
                Log.d(TAG, message.message() + " @" + message.lineNumber());
                return true;
            }
        });

        // 本机调试时可以连 Chrome DevTools；不暴露到公网。
        WebView.setWebContentsDebuggingEnabled(true);
        setContentView(webView);
        webView.loadUrl("file:///android_asset/www/index.html");
    }

    private boolean handleExternalUri(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme();
        if ("http".equals(scheme) || "https".equals(scheme)) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, uri));
            } catch (Exception e) {
                Toast.makeText(this, "没有可用的浏览器", Toast.LENGTH_SHORT).show();
            }
            return true;
        }
        return false;
    }

    @Override
    public void onBackPressed() {
        if (webView == null) {
            super.onBackPressed();
            return;
        }
        webView.evaluateJavascript("(window.__nativeHandleBack ? window.__nativeHandleBack() : false)", new ValueCallback<String>() {
            @Override
            public void onReceiveValue(String value) {
                if (!"true".equals(value)) {
                    // 交给系统：返回键在首页再按一次会退出 App
                    MainActivity.super.onBackPressed();
                }
            }
        });
    }

    @Override
    protected void onDestroy() {
        try {
            if (webView != null) {
                webView.removeJavascriptInterface("CuotiNative");
                webView.destroy();
            }
        } catch (Exception ignored) { }
        webView = null;
        super.onDestroy();
    }

    /* ─────────────────────── JS bridge ─────────────────────── */

    private class Bridge {
        @JavascriptInterface
        public String getKey() {
            return readKey();
        }

        @JavascriptInterface
        public boolean saveKey(String key) {
            return saveKeyInternal(key);
        }

        @JavascriptInterface
        public void testKey(final String requestId, final String key) {
            new Thread(new Runnable() {
                @Override public void run() { doTestKey(requestId, key); }
            }).start();
        }

        @JavascriptInterface
        public void chat(final String requestId, final String key, final String body) {
            new Thread(new Runnable() {
                @Override public void run() { doChat(requestId, key, body); }
            }).start();
        }

        @JavascriptInterface
        public void pickImage(final String mode) {
            runOnUiThread(new Runnable() {
                @Override public void run() { pickImageInternal(mode); }
            });
        }
    }

    /* ─────────────────────── secure API key ─────────────────────── */

    private SecretKey getMasterKey() throws Exception {
        java.security.KeyStore ks = java.security.KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        java.security.KeyStore.Entry entry = ks.getEntry(KEY_ALIAS, null);
        if (entry instanceof java.security.KeyStore.SecretKeyEntry) {
            return ((java.security.KeyStore.SecretKeyEntry) entry).getSecretKey();
        }
        KeyGenerator kg = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        KeyGenParameterSpec.Builder builder = new KeyGenParameterSpec.Builder(
                KEY_ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256);
        kg.init(builder.build());
        return kg.generateKey();
    }

    private boolean saveKeyInternal(String key) {
        if (key == null) return false;
        String k = key.trim();
        if (k.isEmpty()) return false;
        try {
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.ENCRYPT_MODE, getMasterKey());
            byte[] iv = c.getIV();
            byte[] ct = c.doFinal(k.getBytes(StandardCharsets.UTF_8));
            String blob = Base64.encodeToString(iv, Base64.NO_WRAP) + ":" + Base64.encodeToString(ct, Base64.NO_WRAP);
            SharedPreferences sp = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            return sp.edit().putString(BLOB_KEY, blob).commit();
        } catch (Exception e) {
            Log.e(TAG, "saveKey failed: " + e.getClass().getSimpleName());
            return false;
        }
    }

    private String readKey() {
        try {
            SharedPreferences sp = getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            String blob = sp.getString(BLOB_KEY, null);
            if (blob == null) return "";
            String[] parts = blob.split(":");
            if (parts.length != 2) return "";
            byte[] iv = Base64.decode(parts[0], Base64.NO_WRAP);
            byte[] ct = Base64.decode(parts[1], Base64.NO_WRAP);
            Cipher c = Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE, getMasterKey(), new GCMParameterSpec(128, iv));
            byte[] pt = c.doFinal(ct);
            return new String(pt, StandardCharsets.UTF_8);
        } catch (Exception e) {
            Log.e(TAG, "readKey failed: " + e.getClass().getSimpleName());
            return "";
        }
    }

    /* ─────────────────────── HTTPS → DeepSeek official ─────────────────────── */

    private void deliverHttp(final String requestId, final int status, final String body) {
        final String safeBody = body == null ? "" : body;
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (webView == null) return;
                String js = "window.__cuotiHttpResult && window.__cuotiHttpResult(" +
                        JSONObject.quote(requestId) + "," + status + "," + JSONObject.quote(safeBody) + ")";
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private static String errorBody(String message) {
        try {
            JSONObject err = new JSONObject();
            err.put("message", message);
            JSONObject root = new JSONObject();
            root.put("error", err);
            return root.toString();
        } catch (Exception e) {
            return "{\"error\":{\"message\":\"error\"}}";
        }
    }

    private static String shortError(Throwable e) {
        String m = e.getMessage();
        return m == null ? e.getClass().getSimpleName() : m;
    }

    private static String readAll(InputStream is) throws IOException {
        if (is == null) return "";
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        byte[] buf = new byte[8192];
        int n;
        while ((n = is.read(buf)) != -1) bos.write(buf, 0, n);
        return new String(bos.toByteArray(), StandardCharsets.UTF_8);
    }

    private void doTestKey(String requestId, String key) {
        if (key == null || key.trim().isEmpty()) {
            deliverHttp(requestId, 401, errorBody("还没有填写 API Key"));
            return;
        }
        HttpURLConnection conn = null;
        try {
            URL url = new URL(API_BASE + "/models");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("GET");
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(25000);
            conn.setRequestProperty("Authorization", "Bearer " + key.trim());
            conn.setRequestProperty("Accept", "application/json");
            int status = conn.getResponseCode();
            InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String body = readAll(is);
            if (is != null) is.close();
            deliverHttp(requestId, status, body);
        } catch (SocketTimeoutException e) {
            deliverHttp(requestId, 0, errorBody("连接超时，请检查网络后再试。"));
        } catch (Exception e) {
            deliverHttp(requestId, 0, errorBody("连接失败：" + shortError(e)));
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    private void doChat(String requestId, String key, String body) {
        if (key == null || key.trim().isEmpty()) {
            deliverHttp(requestId, 401, errorBody("还没有填写 API Key"));
            return;
        }
        HttpURLConnection conn = null;
        try {
            URL url = new URL(API_BASE + "/chat/completions");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(20000);
            conn.setReadTimeout(300000); // 深度思考＋3道理科题解析可能较慢
            conn.setDoOutput(true);
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            conn.setRequestProperty("Authorization", "Bearer " + key.trim());
            conn.setRequestProperty("Accept", "application/json");

            byte[] payload = (body == null ? "{}" : body).getBytes(StandardCharsets.UTF_8);
            conn.setFixedLengthStreamingMode(payload.length);
            OutputStream out = conn.getOutputStream();
            out.write(payload);
            out.flush();
            out.close();

            int status = conn.getResponseCode();
            InputStream is = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String response = readAll(is);
            if (is != null) is.close();
            deliverHttp(requestId, status, response);
        } catch (SocketTimeoutException e) {
            deliverHttp(requestId, 0, errorBody("请求超时了，可能是网络不稳或模型太忙，请稍后重试。"));
        } catch (Exception e) {
            deliverHttp(requestId, 0, errorBody("网络连接失败：" + shortError(e)));
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /* ─────────────────────── camera / gallery ─────────────────────── */

    private void deliverImage(final JSONObject obj) {
        final String arg = obj == null ? "{}" : obj.toString();
        runOnUiThread(new Runnable() {
            @Override public void run() {
                if (webView == null) return;
                String js = "window.__cuotiImageResult && window.__cuotiImageResult(" + JSONObject.quote(arg) + ")";
                webView.evaluateJavascript(js, null);
            }
        });
    }

    private static JSONObject imageError(boolean cancelled, String message) {
        JSONObject o = new JSONObject();
        try {
            o.put("ok", false);
            o.put("cancelled", cancelled);
            if (message != null) o.put("error", message);
        } catch (Exception ignored) { }
        return o;
    }

    private void pickImageInternal(String mode) {
        if ("album".equals(mode)) {
            try {
                Intent pick = new Intent(Intent.ACTION_GET_CONTENT);
                pick.addCategory(Intent.CATEGORY_OPENABLE);
                pick.setType("image/*");
                startActivityForResult(Intent.createChooser(pick, "选择错题照片"), REQ_GALLERY);
            } catch (Exception e) {
                deliverImage(imageError(false, "打不开相册，请稍后再试。"));
            }
            return;
        }
        // 默认：系统相机拍照
        try {
            cameraFile = File.createTempFile("cuoti_capture_", ".jpg", getCacheDir());
            cameraUri = FileProvider.getUriForFile(this, getPackageName() + ".fileprovider", cameraFile);
            Intent camera = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
            camera.putExtra(MediaStore.EXTRA_OUTPUT, cameraUri);
            camera.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
            camera.setClipData(ClipData.newRawUri("output", cameraUri));
            startActivityForResult(camera, REQ_CAMERA);
        } catch (Exception e) {
            cleanupCameraTemp();
            deliverImage(imageError(false, "打不开相机，请确认手机上有可用的相机。"));
        }
    }

    private void cleanupCameraTemp() {
        try {
            if (cameraFile != null) cameraFile.delete();
        } catch (Exception ignored) { }
        cameraFile = null;
        cameraUri = null;
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode == REQ_CAMERA) {
            if (resultCode == RESULT_OK && cameraUri != null && cameraFile != null && cameraFile.exists() && cameraFile.length() > 0) {
                final Uri uri = cameraUri;
                final File temp = cameraFile;
                cameraUri = null;
                cameraFile = null;
                processPickedImage(uri, "camera", temp, true);
            } else {
                cleanupCameraTemp();
                deliverImage(imageError(true, null));
            }
        } else if (requestCode == REQ_GALLERY) {
            if (resultCode == RESULT_OK && data != null && data.getData() != null) {
                processPickedImage(data.getData(), "album", null, false);
            } else {
                deliverImage(imageError(true, null));
            }
        }
    }

    private void processPickedImage(final Uri uri, final String source, final File temp, final boolean deleteTemp) {
        new Thread(new Runnable() {
            @Override public void run() {
                Bitmap bm = null;
                try {
                    bm = decodeAndOrient(uri);
                    if (bm == null) throw new IOException("无法读取图片");
                    String dataUrl = toJpegDataUrl(bm);
                    JSONObject o = new JSONObject();
                    o.put("ok", true);
                    o.put("source", source);
                    o.put("dataUrl", dataUrl);
                    deliverImage(o);
                } catch (Exception e) {
                    deliverImage(imageError(false, "照片处理失败，请换一张再试。"));
                } finally {
                    if (bm != null) bm.recycle();
                    if (deleteTemp && temp != null) {
                        try { temp.delete(); } catch (Exception ignored) { }
                    }
                }
            }
        }).start();
    }

    private Bitmap decodeAndOrient(Uri uri) throws IOException {
        BitmapFactory.Options bounds = new BitmapFactory.Options();
        bounds.inJustDecodeBounds = true;
        InputStream in = getContentResolver().openInputStream(uri);
        if (in == null) throw new IOException("空图片输入流");
        try { BitmapFactory.decodeStream(in, null, bounds); } finally { in.close(); }
        if (bounds.outWidth <= 0 || bounds.outHeight <= 0) throw new IOException("无法解析图片尺寸");

        int longest = Math.max(bounds.outWidth, bounds.outHeight);
        int sample = 1;
        while (longest / sample > 2000) sample *= 2;

        BitmapFactory.Options opt = new BitmapFactory.Options();
        opt.inSampleSize = sample;
        opt.inPreferredConfig = Bitmap.Config.ARGB_8888;
        in = getContentResolver().openInputStream(uri);
        if (in == null) throw new IOException("空图片输入流");
        Bitmap bm;
        try { bm = BitmapFactory.decodeStream(in, null, opt); } finally { in.close(); }
        if (bm == null) throw new IOException("图片解码失败");

        int orientation = ExifInterface.ORIENTATION_NORMAL;
        try {
            InputStream exifIn = getContentResolver().openInputStream(uri);
            if (exifIn != null) {
                try {
                    ExifInterface exif = new ExifInterface(exifIn);
                    orientation = exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL);
                } finally { exifIn.close(); }
            }
        } catch (Exception ignored) { /* 方向信息读不到就按原图处理 */ }
        bm = applyOrientation(bm, orientation);

        int w = bm.getWidth(), h = bm.getHeight();
        int maxEdge = Math.max(w, h);
        if (maxEdge > MAX_EDGE) {
            float scale = (float) MAX_EDGE / (float) maxEdge;
            int nw = Math.max(1, Math.round(w * scale));
            int nh = Math.max(1, Math.round(h * scale));
            Bitmap scaled = Bitmap.createScaledBitmap(bm, nw, nh, true);
            if (scaled != bm) bm.recycle();
            bm = scaled;
        }
        return bm;
    }

    private static Bitmap applyOrientation(Bitmap bm, int orientation) {
        Matrix m = new Matrix();
        switch (orientation) {
            case ExifInterface.ORIENTATION_ROTATE_90: m.postRotate(90); break;
            case ExifInterface.ORIENTATION_ROTATE_180: m.postRotate(180); break;
            case ExifInterface.ORIENTATION_ROTATE_270: m.postRotate(270); break;
            case ExifInterface.ORIENTATION_FLIP_HORIZONTAL: m.postScale(-1f, 1f); break;
            case ExifInterface.ORIENTATION_FLIP_VERTICAL: m.postScale(1f, -1f); break;
            case ExifInterface.ORIENTATION_TRANSPOSE: m.postRotate(90); m.postScale(-1f, 1f); break;
            case ExifInterface.ORIENTATION_TRANSVERSE: m.postRotate(270); m.postScale(-1f, 1f); break;
            default: return bm;
        }
        Bitmap r = Bitmap.createBitmap(bm, 0, 0, bm.getWidth(), bm.getHeight(), m, true);
        if (r != bm) bm.recycle();
        return r;
    }

    private static String toJpegDataUrl(Bitmap bm) throws IOException {
        ByteArrayOutputStream bos = new ByteArrayOutputStream();
        int quality = 88;
        bm.compress(Bitmap.CompressFormat.JPEG, quality, bos);
        while (bos.size() > 1500000 && quality > 62) {
            bos.reset();
            quality -= 6;
            bm.compress(Bitmap.CompressFormat.JPEG, quality, bos);
        }
        return "data:image/jpeg;base64," + Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP);
    }
}
