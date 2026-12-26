package home.couchside.app;

import android.annotation.SuppressLint;
import android.app.*;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.net.nsd.NsdManager;
import android.net.nsd.NsdServiceInfo;
import android.net.wifi.WifiManager;
import android.os.Build;
import android.os.Bundle;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Rational;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.*;
import android.widget.FrameLayout;
import java.io.*;
import java.net.HttpURLConnection;
import java.security.KeyStore;
import java.util.*;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;

/** A window for the shared Couchside interface, plus the few things a web page cannot do by itself. */
public class MainActivity extends Activity {
  static final String HOME = Net.HOME;
  final ExecutorService pool = Executors.newCachedThreadPool();
  FrameLayout root; WebView web, yt; View custom; WebChromeClient.CustomViewCallback customDone; ValueCallback<Uri[]> picking; boolean full;
  NsdManager nsd; NsdManager.DiscoveryListener looking; WifiManager.MulticastLock multicast; final LinkedList<NsdServiceInfo> toResolve = new LinkedList<NsdServiceInfo>(); boolean resolving;

  @SuppressLint({"SetJavaScriptEnabled", "AddJavascriptInterface"})
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b); now = this;
    root = new FrameLayout(this); root.setBackgroundColor(Color.parseColor("#15101d")); setContentView(root);
    web = new WebView(this); setUp(web); web.addJavascriptInterface(new Bridge(), "Native");
    web.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) { return r.getUrl().toString().startsWith(HOME) ? serve(r) : null; }
      public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return !r.getUrl().toString().startsWith(HOME); }
      public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
    });
    web.setWebChromeClient(new WebChromeClient() {
      @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams p) { if (picking != null) picking.onReceiveValue(null); picking = cb; try { startActivityForResult(p.createIntent(), 7); } catch (Exception e) { picking = null; return false; } return true; }
      @Override public void onPermissionRequest(PermissionRequest r) { r.deny(); }
    });
    root.addView(web, new FrameLayout.LayoutParams(-1, -1)); web.loadUrl(HOME + "index.html");
  }
  void setUp(WebView w) {
    w.setBackgroundColor(Color.parseColor("#15101d")); WebSettings s = w.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(true); s.setMediaPlaybackRequiresUserGesture(false); s.setAllowFileAccess(false); s.setAllowContentAccess(true); s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW); s.setTextZoom(100); s.setSupportMultipleWindows(false);
  }
  void js(final String code) { web.post(new Runnable() { public void run() { web.evaluateJavascript(code, null); } }); }
  @Override protected void onActivityResult(int code, int result, Intent data) { if (code == 7 && picking != null) { picking.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data)); picking = null; } }
  @Override public void onBackPressed() {
    if (custom != null) { leaveFull(); return; }
    web.evaluateJavascript("window.__back?window.__back():false", new ValueCallback<String>() { public void onReceiveValue(String v) { if ("true".equals(v)) return; if (autoSmall && goSmall()) return; moveTaskToBack(true); } });
  }
  // ---- picture in picture: the video keeps playing in a small window over other apps ----
  static MainActivity now; boolean small, autoSmall, paused; static final String KEY = "home.couchside.app.KEY";
  /** The small window's own buttons arrive here */
  public static class Keys extends android.content.BroadcastReceiver { @Override public void onReceive(Context c, Intent i) { String k = i.getStringExtra(KEY); if (now != null && k != null) now.js("window.__small&&window.__small(" + JSONObject.quote(k) + ")"); } }
  RemoteAction key(int n, String name, int icon, String what) { Intent i = new Intent(this, Keys.class).putExtra(KEY, what); return new RemoteAction(Icon.createWithResource(this, icon), name, name, PendingIntent.getBroadcast(this, n, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE)); }
  PictureInPictureParams smallLook() { return new PictureInPictureParams.Builder().setAspectRatio(new Rational(16, 9)).setActions(Arrays.asList(key(1, "Back 10 seconds", android.R.drawable.ic_media_rew, "back"), paused ? key(2, "Play", android.R.drawable.ic_media_play, "toggle") : key(2, "Pause", android.R.drawable.ic_media_pause, "toggle"), key(3, "Forward 10 seconds", android.R.drawable.ic_media_ff, "forward"))).build(); }
  // Called by name because the definitions this is built with are older than these two methods
  boolean goSmall() { try { small = Boolean.TRUE.equals(Activity.class.getMethod("enterPictureInPictureMode", PictureInPictureParams.class).invoke(this, smallLook())); } catch (Exception e) { small = false; } if (small && yt != null) yt.setLayoutParams(at(0, 0, -1, -1)); return small; }
  @Override protected void onUserLeaveHint() { super.onUserLeaveHint(); if (autoSmall && !small) goSmall(); }
  public void onPictureInPictureModeChanged(boolean on, Configuration c) { small = on; js("window.__isSmall&&window.__isSmall(" + on + ")"); }
  @Override protected void onStop() { small = false; js("window.__away&&window.__away(true)"); if (yt != null) { yt.evaluateJavascript("(function(){var v=document.querySelector('video');if(v)v.pause()})()", null); yt.onPause(); } super.onStop(); }
  @Override protected void onPause() { super.onPause(); }
  @Override protected void onResume() { super.onResume(); if (yt != null) yt.onResume(); js("window.__away&&window.__away(false)"); if (full) bars(false); }
  @Override protected void onDestroy() { if (now == this) now = null; stopLooking(); if (yt != null) yt.destroy(); web.destroy(); pool.shutdownNow(); super.onDestroy(); }
  @Override public void onWindowFocusChanged(boolean has) { super.onWindowFocusChanged(has); if (has && (full || custom != null)) bars(false); }
  void bars(boolean show) { getWindow().getDecorView().setSystemUiVisibility(show ? 0 : View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION); }
  void setFull(boolean on) { full = on; bars(!on); setRequestedOrientation(on ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED); }
  void leaveFull() { if (custom == null) return; root.removeView(custom); custom = null; if (customDone != null) customDone.onCustomViewHidden(); customDone = null; bars(true); setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED); }

  // ---- pages, and videos that need special headers ----
  static String type(String p) { String e = p.substring(p.lastIndexOf('.') + 1); return e.equals("html") ? "text/html" : e.equals("js") ? "text/javascript" : e.equals("css") ? "text/css" : e.equals("woff2") ? "font/woff2" : e.equals("svg") ? "image/svg+xml" : e.equals("png") ? "image/png" : "application/octet-stream"; }
  static WebResourceResponse none(int code) { return new WebResourceResponse("text/plain", "utf-8", code, "No", new HashMap<String, String>(), new ByteArrayInputStream(new byte[0])); }
  WebResourceResponse serve(WebResourceRequest r) {
    String p = r.getUrl().getPath(); if (p.startsWith("/p/")) { Net.Reply y = Net.pass(p, r.getRequestHeaders().get("Range")); return new WebResourceResponse(y.type, y.type.contains("mpegurl") ? "utf-8" : null, y.code, y.why, y.headers, y.body); }
    try { return new WebResourceResponse(type(p), type(p).startsWith("text") ? "utf-8" : null, 200, "OK", new HashMap<String, String>(), getAssets().open("www" + p)); } catch (IOException e) { return none(404); }
  }

  // ---- finding a PC on the Wi-Fi ----
  void look() {
    stopLooking(); nsd = (NsdManager) getSystemService(Context.NSD_SERVICE); WifiManager wifi = (WifiManager) getApplicationContext().getSystemService(Context.WIFI_SERVICE); multicast = wifi.createMulticastLock("couchside"); multicast.setReferenceCounted(false); try { multicast.acquire(); } catch (Exception e) { multicast = null; }
    looking = new NsdManager.DiscoveryListener() {
      public void onStartDiscoveryFailed(String t, int e) { looking = null; } public void onStopDiscoveryFailed(String t, int e) { } public void onDiscoveryStarted(String t) { } public void onDiscoveryStopped(String t) { } public void onServiceLost(NsdServiceInfo i) { }
      public void onServiceFound(NsdServiceInfo i) { synchronized (toResolve) { toResolve.add(i); } resolve(); }
    };
    try { nsd.discoverServices("_couchside._tcp", NsdManager.PROTOCOL_DNS_SD, looking); } catch (Exception e) { looking = null; }
  }
  void resolve() {
    NsdServiceInfo i; synchronized (toResolve) { if (resolving || toResolve.isEmpty()) return; resolving = true; i = toResolve.removeFirst(); }
    try { nsd.resolveService(i, new NsdManager.ResolveListener() {
      public void onResolveFailed(NsdServiceInfo s, int e) { next(); }
      public void onServiceResolved(NsdServiceInfo s) { if (s.getHost() != null) js("window.__pc&&window.__pc(" + JSONObject.quote(s.getServiceName()) + "," + JSONObject.quote(s.getHost().getHostAddress() + ":" + s.getPort()) + ")"); next(); }
      void next() { synchronized (toResolve) { resolving = false; } resolve(); }
    }); } catch (Exception e) { synchronized (toResolve) { resolving = false; } }
  }
  void stopLooking() { if (looking != null) try { nsd.stopServiceDiscovery(looking); } catch (Exception e) { } looking = null; if (multicast != null) try { multicast.release(); } catch (Exception e) { } multicast = null; }

  // ---- YouTube, in a view of its own ----
  static final String[] ADS = {"doubleclick.net", "googlesyndication.com", "googleadservices.com", "google.com/pagead", "youtube.com/pagead", "youtube.com/api/stats/ads", "youtube.com/ptracking", "imasdk.googleapis.com", "youtube.com/get_midroll_info"};
  String clean; // removes ads from what YouTube's player is told to play
  @SuppressLint("SetJavaScriptEnabled")
  void ytOpen(String url, int x, int y, int w, int h) {
    ytClose(); yt = new WebView(this); setUp(yt); yt.setBackgroundColor(Color.BLACK); CookieManager.getInstance().setAcceptThirdPartyCookies(yt, true);
    if (clean == null) try { clean = new String(Net.all(getAssets().open("www/youtube-clean.js")), "UTF-8"); } catch (IOException e) { clean = ""; }
    yt.setWebViewClient(new WebViewClient() {
      @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
        String u = r.getUrl().toString(), bare = u.replaceFirst("^https?://", ""); int q = bare.indexOf('?'); String front = q < 0 ? bare : bare.substring(0, q); for (String a : ADS) { String host = front.split("/")[0]; if (a.indexOf('/') < 0 ? host.equals(a) || host.endsWith("." + a) : front.contains(a)) return none(204); }
        if (!r.isForMainFrame() || !"GET".equals(r.getMethod()) || !front.split("/")[0].endsWith("youtube.com")) return null;
        try {
          Map<String, String> h = new HashMap<String, String>(r.getRequestHeaders()); h.remove("Accept-Encoding"); String ck = CookieManager.getInstance().getCookie(u); if (ck != null) h.put("Cookie", ck); if (!h.containsKey("Referer")) h.put("Referer", HOME);
          HttpURLConnection c = Net.open("GET", u, h, null); if (c.getResponseCode() != 200 || c.getContentType() == null || !c.getContentType().startsWith("text/html")) return null; List<String> set = c.getHeaderFields().get("Set-Cookie"); if (set != null) for (String s : set) CookieManager.getInstance().setCookie(u, s);
          String page = new String(Net.all(c.getInputStream()), "UTF-8"); int i = page.indexOf("<head"); i = i < 0 ? -1 : page.indexOf('>', i); page = page.substring(0, i + 1) + "<script>" + clean + "</script>" + page.substring(i + 1); return new WebResourceResponse("text/html", "utf-8", 200, "OK", new HashMap<String, String>(), new ByteArrayInputStream(page.getBytes("UTF-8")));
        } catch (Exception e) { return null; }
      }
      public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { String h = r.getUrl().getHost(); return h == null || r.getUrl().getPath().startsWith("/shorts") || !(h.endsWith("youtube.com") || h.endsWith("google.com")); }
    });
    yt.setWebChromeClient(new WebChromeClient() {
      @Override public void onShowCustomView(View v, CustomViewCallback cb) { if (custom != null) { cb.onCustomViewHidden(); return; } custom = v; customDone = cb; v.setBackgroundColor(Color.BLACK); root.addView(v, new FrameLayout.LayoutParams(-1, -1)); bars(false); setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE); }
      @Override public void onHideCustomView() { leaveFull(); }
    });
    root.addView(yt, at(x, y, w, h)); Map<String, String> h2 = new HashMap<String, String>(); h2.put("Referer", HOME); yt.loadUrl(url, h2);
  }
  FrameLayout.LayoutParams at(int x, int y, int w, int h) { FrameLayout.LayoutParams p = new FrameLayout.LayoutParams(w, h); p.leftMargin = x; p.topMargin = y; return p; }
  void ytClose() { leaveFull(); if (yt == null) return; root.removeView(yt); yt.loadUrl("about:blank"); yt.destroy(); yt = null; }

  SecretKey key() throws Exception {
    KeyStore s = KeyStore.getInstance("AndroidKeyStore"); s.load(null); if (s.containsAlias("couchside")) return (SecretKey) s.getKey("couchside", null);
    KeyGenerator g = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore"); g.init(new KeyGenParameterSpec.Builder("couchside", KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build()); return g.generateKey();
  }

  /** What the interface may ask the phone to do. Only Couchside's own pages can reach this. */
  class Bridge {
    @JavascriptInterface public void fetch(final String id, final String method, final String url, final String headers, final String body) {
      pool.execute(new Runnable() { public void run() {
        String out = Net.fetch(method, url, headers, body);
        js("window.__n(" + JSONObject.quote(id) + "," + out + ")");
      } });
    }
    @JavascriptInterface public String read(String name) { try { return new String(Net.all(openFileInput(name.replaceAll("[^a-z.-]", ""))), "UTF-8"); } catch (Exception e) { return null; } }
    @JavascriptInterface public boolean write(String name, String text) { name = name.replaceAll("[^a-z.-]", ""); try { File t = new File(getFilesDir(), name + ".tmp"); FileOutputStream o = new FileOutputStream(t); o.write(text.getBytes("UTF-8")); o.getFD().sync(); o.close(); return t.renameTo(new File(getFilesDir(), name)); } catch (Exception e) { return false; } }
    @JavascriptInterface public String encrypt(String t) { try { Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.ENCRYPT_MODE, key()); return "ks:" + Base64.encodeToString(c.getIV(), Base64.NO_WRAP) + ":" + Base64.encodeToString(c.doFinal(t.getBytes("UTF-8")), Base64.NO_WRAP); } catch (Exception e) { return null; } }
    @JavascriptInterface public String decrypt(String t) { try { String[] a = t.split(":"); Cipher c = Cipher.getInstance("AES/GCM/NoPadding"); c.init(Cipher.DECRYPT_MODE, key(), new GCMParameterSpec(128, Base64.decode(a[1], Base64.NO_WRAP))); return new String(c.doFinal(Base64.decode(a[2], Base64.NO_WRAP)), "UTF-8"); } catch (Exception e) { return null; } }
    @JavascriptInterface public String about() { return Build.MANUFACTURER.substring(0, 1).toUpperCase(Locale.ROOT) + Build.MANUFACTURER.substring(1) + " " + Build.MODEL; }
    @JavascriptInterface public String version() { try { return getPackageManager().getPackageInfo(getPackageName(), 0).versionName; } catch (Exception e) { return "0"; } }
    @JavascriptInterface public String country() { String c = Locale.getDefault().getCountry(); return c.isEmpty() ? "US" : c; }
    @JavascriptInterface public void openUrl(final String url) { if (url.startsWith("https://") || url.startsWith("http://")) ui(new Runnable() { public void run() { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url))); } catch (Exception e) { } } }); }
    @JavascriptInterface public void awake(final boolean on) { ui(new Runnable() { public void run() { if (on) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); } }); }
    @JavascriptInterface public void full(final boolean on) { ui(new Runnable() { public void run() { setFull(on); } }); }
    @JavascriptInterface public void autoSmall(final boolean on, final boolean isPaused) { ui(new Runnable() { public void run() { boolean changed = paused != isPaused; autoSmall = on; paused = isPaused; if (small && changed) try { Activity.class.getMethod("setPictureInPictureParams", PictureInPictureParams.class).invoke(MainActivity.this, smallLook()); } catch (Exception e) { } } }); }
    @JavascriptInterface public void small() { ui(new Runnable() { public void run() { goSmall(); } }); }
    @JavascriptInterface public void find(final boolean on) { ui(new Runnable() { public void run() { if (on) look(); else stopLooking(); } }); }
    @JavascriptInterface public void youtube(final String url, final int x, final int y, final int w, final int h) { ui(new Runnable() { public void run() { if (url == null || url.isEmpty()) ytClose(); else ytOpen(url, x, y, w, h); } }); }
    @JavascriptInterface public void youtubeAt(final int x, final int y, final int w, final int h) { ui(new Runnable() { public void run() { if (yt != null && !small) yt.setLayoutParams(at(x, y, w, h)); } }); }
    @JavascriptInterface public void youtubeRun(final String id, final String code) { ui(new Runnable() { public void run() { if (yt == null) js("window.__y(" + JSONObject.quote(id) + ",null)"); else yt.evaluateJavascript(code, new ValueCallback<String>() { public void onReceiveValue(String v) { js("window.__y(" + JSONObject.quote(id) + "," + (v == null || v.isEmpty() ? "null" : v) + ")"); } }); } }); }
    void ui(Runnable r) { runOnUiThread(r); }
  }
}
