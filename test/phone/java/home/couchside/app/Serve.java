package home.couchside.app;
import com.sun.net.httpserver.*; import java.io.*; import java.net.InetSocketAddress; import java.nio.file.*; import java.security.*; import java.util.concurrent.Executors; import javax.net.ssl.*; import org.json.JSONObject;
/** Plays the part of MainActivity's page server in tests: the app's own files and its real Net code. args: port, keystore, folder of pages */
public class Serve { public static void main(String[] a) throws Exception {
  TrustManager[] all = { new X509TrustManager() { public void checkClientTrusted(java.security.cert.X509Certificate[] c, String t) { } public void checkServerTrusted(java.security.cert.X509Certificate[] c, String t) { } public java.security.cert.X509Certificate[] getAcceptedIssuers() { return new java.security.cert.X509Certificate[0]; } } };
  SSLContext out = SSLContext.getInstance("TLS"); out.init(null, all, null); HttpsURLConnection.setDefaultSSLSocketFactory(out.getSocketFactory()); HttpsURLConnection.setDefaultHostnameVerifier((h, s) -> true);
  KeyStore ks = KeyStore.getInstance("PKCS12"); ks.load(new FileInputStream(a[1]), "test".toCharArray()); KeyManagerFactory k = KeyManagerFactory.getInstance("SunX509"); k.init(ks, "test".toCharArray()); SSLContext in = SSLContext.getInstance("TLS"); in.init(k.getKeyManagers(), null, null);
  HttpsServer s = HttpsServer.create(new InetSocketAddress("127.0.0.1", Integer.parseInt(a[0])), 50); s.setHttpsConfigurator(new HttpsConfigurator(in)); s.setExecutor(Executors.newCachedThreadPool()); final Path root = Paths.get(a[2]);
  s.createContext("/", x -> { try {
    String p = x.getRequestURI().getPath(); byte[] b; String t; int code = 200;
    if (p.equals("/__native")) { JSONObject m = new JSONObject(new String(Net.all(x.getRequestBody()), "UTF-8")); b = Net.fetch(m.getString("method"), m.getString("url"), m.getString("headers"), m.isNull("body") ? null : m.getString("body")).getBytes("UTF-8"); t = "text/plain; charset=utf-8"; }
    else if (p.startsWith("/p/")) { Net.Reply y = Net.pass(p, x.getRequestHeaders().getFirst("Range")); x.getResponseHeaders().set("Content-Type", y.type); for (String n : y.headers.keySet()) if (!n.equals("Content-Length")) x.getResponseHeaders().set(n, y.headers.get(n)); String len = y.headers.get("Content-Length"); x.sendResponseHeaders(y.code, len == null ? 0 : Long.parseLong(len) == 0 ? -1 : Long.parseLong(len)); byte[] c = new byte[65536]; int n; try { while ((n = y.body.read(c)) > 0) x.getResponseBody().write(c, 0, n); } catch (IOException e) { } x.close(); return; }
    else { Path f = root.resolve(p.substring(1)); if (Files.isRegularFile(f)) b = Files.readAllBytes(f); else { b = new byte[0]; code = 404; } String e = p.substring(p.lastIndexOf('.') + 1); t = e.equals("html") ? "text/html" : e.equals("js") ? "text/javascript" : e.equals("css") ? "text/css" : "application/octet-stream"; }
    x.getResponseHeaders().set("Content-Type", t); x.sendResponseHeaders(code, b.length == 0 ? -1 : b.length); if (b.length > 0) x.getResponseBody().write(b); x.close();
  } catch (Throwable e) { e.printStackTrace(); x.close(); } }); s.start(); System.out.println("UP");
} }
