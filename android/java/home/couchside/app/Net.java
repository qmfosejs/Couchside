package home.couchside.app;

import android.util.Base64;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.*;
import org.json.JSONObject;

/** Web requests a page is not allowed to make by itself. Has no screen code, so it can be tested on any computer. */
final class Net {
  static final String HOME = "https://app.couchside/";
  static class Reply { int code; String type, why = "OK"; Map<String, String> headers = new HashMap<String, String>(); InputStream body = new ByteArrayInputStream(new byte[0]); }
  static String un64(String s) { return new String(Base64.decode(s, Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP)); }
  static String to64(String s) { return Base64.encodeToString(s.getBytes(), Base64.URL_SAFE | Base64.NO_PADDING | Base64.NO_WRAP); }
  /** A video address wrapped as /p/address/headers. Playlists come back with their own links wrapped too. */
  static Reply pass(String path, String range) {
    Reply y = new Reply(); y.headers.put("Access-Control-Allow-Origin", "*");
    try {
      String[] a = path.split("/"); String url = un64(a[2]), extra = a.length > 3 && !a[3].equals("-") ? a[3] : null; Map<String, String> send = extra == null ? new HashMap<String, String>() : map(un64(extra)); if (range != null) send.put("Range", range);
      HttpURLConnection c = open("GET", url, send, null); int code = c.getResponseCode(); InputStream in = code >= 400 ? c.getErrorStream() : c.getInputStream(); String t = c.getContentType() == null ? "" : c.getContentType().split(";")[0].trim(), at = c.getURL().toString();
      if (code < 300 && (t.toLowerCase(Locale.ROOT).contains("mpegurl") || c.getURL().getPath().endsWith(".m3u8"))) {
        StringBuilder out = new StringBuilder(); for (String line : new String(all(in), "UTF-8").split("\r?\n")) { if (line.startsWith("#")) { int i = line.indexOf("URI=\""); if (i >= 0) { int j = line.indexOf('"', i + 5); String u = line.substring(i + 5, j); if (!u.startsWith("data:")) line = line.substring(0, i + 5) + link(at, u, extra) + line.substring(j); } } else if (line.trim().length() > 0) line = link(at, line.trim(), extra); out.append(line).append('\n'); }
        y.code = 200; y.type = "application/vnd.apple.mpegurl"; y.body = new ByteArrayInputStream(out.toString().getBytes("UTF-8")); return y;
      }
      for (String n : new String[]{"Content-Length", "Content-Range", "Accept-Ranges"}) if (c.getHeaderField(n) != null) y.headers.put(n, c.getHeaderField(n));
      String why = c.getResponseMessage(); y.code = code; y.type = t.isEmpty() ? "application/octet-stream" : t; if (why != null && !why.isEmpty()) y.why = why; if (in != null) y.body = in; return y;
    } catch (Exception e) { y.code = 502; y.type = "text/plain"; y.why = "No"; return y; }
  }
  /** The answer to a request from the interface, as the arguments of window.__n */
  static String fetch(String method, String url, String headers, String body) {
    try { HttpURLConnection c = open(method, url, map(headers), body); int code = c.getResponseCode(); byte[] b = all(code >= 400 ? c.getErrorStream() : c.getInputStream()); return code + "," + JSONObject.quote(c.getURL().toString()) + "," + JSONObject.quote(c.getContentType() == null ? "" : c.getContentType()) + ",\"" + Base64.encodeToString(b, Base64.NO_WRAP) + "\""; } catch (Exception e) { return "0,\"\",\"\",\"\""; }
  }
  static String link(String at, String u, String extra) throws IOException { return HOME + "p/" + to64(new URL(new URL(at), u).toString()) + "/" + (extra == null ? "-" : extra); }
  static Map<String, String> map(String json) throws Exception { Map<String, String> m = new HashMap<String, String>(); JSONObject o = new JSONObject(json); for (Iterator<String> i = o.keys(); i.hasNext(); ) { String k = i.next(); m.put(k, o.getString(k)); } return m; }
  static byte[] all(InputStream in) throws IOException { if (in == null) return new byte[0]; ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[65536]; int n; while ((n = in.read(b)) > 0) { o.write(b, 0, n); if (o.size() > 40000000) throw new IOException("too big"); } in.close(); return o.toByteArray(); }
  static HttpURLConnection open(String method, String url, Map<String, String> headers, String body) throws Exception {
    for (int hop = 0; ; hop++) {
      if (!url.startsWith("http://") && !url.startsWith("https://")) throw new IOException("address"); HttpURLConnection c = (HttpURLConnection) new URL(url).openConnection(); c.setInstanceFollowRedirects(false); c.setConnectTimeout(12000); c.setReadTimeout(30000); c.setRequestMethod(method); c.setUseCaches(false);
      for (Map.Entry<String, String> e : headers.entrySet()) c.setRequestProperty(e.getKey(), e.getValue()); if (body != null && !method.equals("GET")) { c.setDoOutput(true); OutputStream o = c.getOutputStream(); o.write(body.getBytes("UTF-8")); o.close(); }
      int code = c.getResponseCode(); String to = c.getHeaderField("Location"); if (code < 300 || code > 308 || code == 304 || to == null || hop > 6) return c; url = new URL(new URL(url), to).toString(); if (code == 303 || code < 303 && method.equals("POST")) { method = "GET"; body = null; } c.disconnect();
    }
  }
}
