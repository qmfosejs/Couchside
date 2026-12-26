package android.util;
/** Stand-in so the app's real Net.java runs on this computer. */
public class Base64 { public static final int URL_SAFE = 8, NO_PADDING = 1, NO_WRAP = 2, DEFAULT = 0;
  public static byte[] decode(String s, int f) { return (f & URL_SAFE) != 0 ? java.util.Base64.getUrlDecoder().decode(s) : java.util.Base64.getMimeDecoder().decode(s); }
  public static String encodeToString(byte[] b, int f) { java.util.Base64.Encoder e = (f & URL_SAFE) != 0 ? java.util.Base64.getUrlEncoder() : java.util.Base64.getEncoder(); return ((f & NO_PADDING) != 0 ? e.withoutPadding() : e).encodeToString(b); } }
