package de.hofzge.magiccrawler;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.Charset;
import java.util.HashMap;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Zeigt die Weboberfläche des Deck-Crawlers und stellt HTTP + Dateispeicher bereit. */
public class MainActivity extends Activity {
    static final String HOST = "appassets.androidplatform.net";
    static final Charset UTF8 = Charset.forName("UTF-8");

    WebView web;
    final ExecutorService pool = Executors.newFixedThreadPool(4);
    File dataRoot;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        dataRoot = getFilesDir();
        web = new WebView(this);
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setSupportMultipleWindows(false);
        web.addJavascriptInterface(new Bridge(), "NativeBridge");
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest req) {
                Uri u = req.getUrl();
                if (!HOST.equals(u.getHost())) return null;
                return serveAsset(u.getPath());
            }

            @Override
            @SuppressWarnings("deprecation")
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri u = Uri.parse(url);
                if (HOST.equals(u.getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, u));
                } catch (Exception ignored) {
                }
                return true;
            }
        });
        setContentView(web);
        if (state != null) web.restoreState(state);
        else web.loadUrl("https://" + HOST + "/index.html");
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    public void onBackPressed() {
        if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    WebResourceResponse serveAsset(String path) {
        if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
        if (path.contains("..")) return notFound();
        String mime = "application/octet-stream";
        if (path.endsWith(".html")) mime = "text/html";
        else if (path.endsWith(".js")) mime = "text/javascript";
        else if (path.endsWith(".css")) mime = "text/css";
        else if (path.endsWith(".svg")) mime = "image/svg+xml";
        else if (path.endsWith(".png")) mime = "image/png";
        else if (path.endsWith(".json")) mime = "application/json";
        try {
            InputStream in = getAssets().open("www" + path);
            WebResourceResponse r = new WebResourceResponse(mime, "UTF-8", in);
            Map<String, String> h = new HashMap<String, String>();
            h.put("Cache-Control", "no-cache");
            r.setResponseHeaders(h);
            return r;
        } catch (IOException e) {
            return notFound();
        }
    }

    static WebResourceResponse notFound() {
        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                new HashMap<String, String>(), new java.io.ByteArrayInputStream(new byte[0]));
    }

    File dataFile(String name) throws IOException {
        File f = new File(dataRoot, name).getCanonicalFile();
        if (!f.getPath().startsWith(dataRoot.getCanonicalPath() + File.separator)) {
            throw new IOException("Ungültiger Pfad: " + name);
        }
        return f;
    }

    static byte[] readAll(InputStream in) throws IOException {
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        byte[] buf = new byte[16384];
        int n;
        while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
        in.close();
        return out.toByteArray();
    }

    void deliver(final int id, final JSONObject result) {
        final String js = "window.__nativeHttpDone(" + id + "," + result.toString() + ")";
        web.post(new Runnable() {
            public void run() {
                web.evaluateJavascript(js, null);
            }
        });
    }

    JSONObject doHttp(String method, String url, String headersJson, String body) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection();
        c.setConnectTimeout(30000);
        c.setReadTimeout(30000);
        c.setInstanceFollowRedirects(true);
        c.setRequestMethod(method);
        JSONObject hdrs = new JSONObject(headersJson == null || headersJson.isEmpty() ? "{}" : headersJson);
        Iterator<String> keys = hdrs.keys();
        while (keys.hasNext()) {
            String k = keys.next();
            c.setRequestProperty(k, hdrs.getString(k));
        }
        if (body != null && !body.isEmpty() && !method.equals("GET")) {
            c.setDoOutput(true);
            OutputStream os = c.getOutputStream();
            os.write(body.getBytes(UTF8));
            os.close();
        }
        int status = c.getResponseCode();
        InputStream in = status >= 400 ? c.getErrorStream() : c.getInputStream();
        byte[] data = in == null ? new byte[0] : readAll(in);
        Charset cs = UTF8;
        String ct = c.getContentType();
        if (ct != null) {
            for (String part : ct.split(";")) {
                part = part.trim();
                if (part.toLowerCase().startsWith("charset=")) {
                    try {
                        cs = Charset.forName(part.substring(8).replace("\"", ""));
                    } catch (Exception ignored) {
                    }
                }
            }
        }
        JSONObject outHeaders = new JSONObject();
        for (Map.Entry<String, List<String>> e : c.getHeaderFields().entrySet()) {
            if (e.getKey() == null || e.getValue() == null || e.getValue().isEmpty()) continue;
            outHeaders.put(e.getKey().toLowerCase(), e.getValue().get(0));
        }
        c.disconnect();
        JSONObject r = new JSONObject();
        r.put("status", status);
        r.put("headers", outHeaders);
        r.put("body", new String(data, cs));
        return r;
    }

    class Bridge {
        @JavascriptInterface
        public void http(final int id, final String method, final String url, final String headers, final String body) {
            pool.execute(new Runnable() {
                public void run() {
                    JSONObject r;
                    try {
                        r = doHttp(method, url, headers, body);
                    } catch (Exception e) {
                        r = new JSONObject();
                        try {
                            r.put("error", e.getClass().getSimpleName() + ": " + e.getMessage());
                        } catch (Exception ignored) {
                        }
                    }
                    deliver(id, r);
                }
            });
        }

        @JavascriptInterface
        public String readFile(String name) {
            try {
                File f = dataFile(name);
                if (!f.isFile()) return null;
                return new String(readAll(new FileInputStream(f)), UTF8);
            } catch (IOException e) {
                return null;
            }
        }

        @JavascriptInterface
        public boolean writeFile(String name, String content) {
            try {
                File f = dataFile(name);
                f.getParentFile().mkdirs();
                FileOutputStream out = new FileOutputStream(f);
                out.write(content.getBytes(UTF8));
                out.getFD().sync();
                out.close();
                return true;
            } catch (IOException e) {
                return false;
            }
        }

        @JavascriptInterface
        public boolean rename(String from, String to) {
            try {
                return dataFile(from).renameTo(dataFile(to));
            } catch (IOException e) {
                return false;
            }
        }
    }
}
