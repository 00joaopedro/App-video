package app.piloto;

import org.json.*;
import javax.net.ssl.*;
import java.security.*;
import java.security.cert.*;
import java.io.*;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import android.graphics.*;
import java.util.Base64;

final class Pilot {
    final String origin;
    final X509Certificate cert;
    final SSLSocketFactory sockets;
    String cookie;

    Pilot(JSONObject pair) throws Exception {
        origin = pair.getString("origin");
        String ip = Rules.host(origin);
        byte[] raw = Base64.getDecoder().decode(pair.getString("certificate"));
        cert = (X509Certificate) CertificateFactory.getInstance("X.509")
            .generateCertificate(new ByteArrayInputStream(raw));
        cert.checkValidity();
        if (cert.getBasicConstraints() >= 0 || cert.getSubjectAlternativeNames() == null ||
            cert.getSubjectAlternativeNames().stream().noneMatch(entry ->
                Integer.valueOf(7).equals(entry.get(0)) && ip.equals(entry.get(1)))) throw new IOException();

        KeyStore trust = KeyStore.getInstance(KeyStore.getDefaultType());
        trust.load(null);
        trust.setCertificateEntry("piloto", cert);
        TrustManagerFactory factory = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        factory.init(trust);
        SSLContext tls = SSLContext.getInstance("TLS");
        tls.init(null, factory.getTrustManagers(), null);
        sockets = tls.getSocketFactory();
        cookie = pair.optString("session");
    }

    static class Refused extends IOException {
        final int status;
        Refused(int status) { this.status = status; }
    }

    private byte[] call(String path, JSONObject input, String key, boolean png) throws Exception {
        cert.checkValidity();
        HttpsURLConnection conn = (HttpsURLConnection) new URL(origin + "/api/" + path).openConnection();
        try {
            conn.setSSLSocketFactory(sockets);
            conn.setInstanceFollowRedirects(false);
            conn.setUseCaches(false);
            conn.setConnectTimeout(6000);
            conn.setReadTimeout(14000);
            if (!cookie.isEmpty()) conn.setRequestProperty("Cookie", "pilot_session=" + cookie);
            if (input != null) {
                conn.setRequestMethod("POST");
                conn.setDoOutput(true);
                conn.setRequestProperty("X-Pilot", "1");
                conn.setRequestProperty("Content-Type", "application/json");
                if (key != null) conn.setRequestProperty("Idempotency-Key", Rules.id(key));
                byte[] data = input.toString().getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(data.length);
                try (OutputStream out = conn.getOutputStream()) { out.write(data); }
            }
            int status = conn.getResponseCode();
            if (status != 200 && status != 201) throw new Refused(status);
            String type = conn.getContentType();
            if (type == null || !type.split(";")[0].equals(png ? "image/png" : "application/json")) throw new IOException();
            if ("login".equals(path)) {
                String set = conn.getHeaderField("Set-Cookie");
                if (set == null || !set.matches("pilot_session=[0-9a-f]{48};.*")) throw new IOException();
                cookie = set.substring("pilot_session=".length(), set.indexOf(';'));
            }
            return Rules.read(conn.getInputStream(), png ? 4194304 : 65536);
        } finally { conn.disconnect(); }
    }

    private JSONObject json(String path, JSONObject input, String key) throws Exception {
        return new JSONObject(new String(call(path, input, key, false), StandardCharsets.UTF_8));
    }

    void login(String code) throws Exception {
        if (!code.matches("[0-9a-f]{48}")) throw new Refused(401);
        if (!json("session", null, null).optBoolean("pilot")) throw new IOException();
        json("login", new JSONObject().put("code", code), null);
    }

    void logout() throws Exception { json("logout", new JSONObject(), null); }
    JSONObject history() throws Exception { return json("account", null, null); }
    JSONObject status(String id) throws Exception { return json("previews/" + Rules.id(id), null, null); }

    JSONObject submit(String prompt, String format, String key) throws Exception {
        Rules.size(format);
        if (!Rules.valid(prompt)) throw new Refused(400);
        return json("previews", new JSONObject().put("prompt", prompt).put("format", format), key);
    }

    byte[] png(String id) throws Exception {
        return call("previews/" + Rules.id(id) + "/image", null, null, true);
    }

    Bitmap image(String id, String format) throws Exception {
        byte[] data = png(id);
        int[] size = Rules.size(format);
        BitmapFactory.Options info = new BitmapFactory.Options();
        info.inJustDecodeBounds = true;
        BitmapFactory.decodeByteArray(data, 0, data.length, info);
        if (!"image/png".equals(info.outMimeType) || info.outWidth != size[0] || info.outHeight != size[1])
            throw new IOException();
        Bitmap image = BitmapFactory.decodeByteArray(data, 0, data.length);
        if (image == null) throw new IOException();
        return image;
    }
}
