package app.piloto;

import java.io.*;
import java.net.URI;
import java.security.MessageDigest;
import java.util.UUID;

final class Rules {
    static String host(String origin) throws IOException {
        if (!origin.matches("https://[0-9.]+:[1-9][0-9]{0,4}")) throw new IOException();
        URI url = URI.create(origin);
        String host = url.getHost();
        if (host == null || host.split("[.]").length != 4 || url.getPort() > 65535 ||
            (!host.equals("127.0.0.1") && !host.matches("(10|192\\.168|172\\.(1[6-9]|2[0-9]|3[01]))\\..+"))) throw new IOException();
        for (String part : host.split("\\.")) {
            if (Integer.parseInt(part) > 255 || !Integer.toString(Integer.parseInt(part)).equals(part)) throw new IOException();
        }
        return host;
    }

    static boolean valid(String text) {
        return !text.trim().isEmpty() && text.length() <= 1200 &&
            text.codePoints().noneMatch(c -> c == 0 || (c >= 0xd800 && c <= 0xdfff));
    }

    static String id(String id) throws IOException {
        if (!UUID.fromString(id).toString().equals(id)) throw new IOException();
        return id;
    }

    static int[] size(String format) throws IOException {
        switch (format) {
            case "1:1": return new int[]{768,768};
            case "16:9": return new int[]{1024,576};
            case "9:16": return new int[]{576,1024};
            default: throw new IOException();
        }
    }

    static byte[] read(InputStream source, int limit) throws IOException {
        try (InputStream in = source; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buf = new byte[8192];
            for (int n; (n = in.read(buf)) != -1;) {
                if (n > limit - out.size()) throw new IOException();
                out.write(buf, 0, n);
            }
            return out.toByteArray();
        }
    }

    static String fingerprint(byte[] bytes) throws Exception {
        StringBuilder hex = new StringBuilder();
        for (byte b : MessageDigest.getInstance("SHA-256").digest(bytes)) hex.append(String.format("%02X", b));
        return hex.toString();
    }

    static boolean terminal(String status) {
        return "completed".equals(status) || "failed".equals(status);
    }

    static String label(String status) {
        switch (status) {
            case "queued": return "Na fila";
            case "processing": return "Processando";
            case "completed": return "Concluído";
            case "failed": return "Falhou";
            default: return "Atualize o histórico";
        }
    }
}
