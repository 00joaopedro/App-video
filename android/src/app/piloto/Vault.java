package app.piloto;

import android.content.*;
import android.security.keystore.*;
import android.util.Base64;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import org.json.JSONObject;

// Arquivo privado. O segredo que protege a sessão não sai do Keystore do aparelho.
final class Vault {
    private static final String ALIAS = "piloto-v1";
    private static SecretKey key(boolean create) throws Exception {
        KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
        ks.load(null);
        if (ks.containsAlias(ALIAS)) return (SecretKey) ks.getKey(ALIAS, null);
        if (!create) throw new IOException();
        KeyGenerator generator = KeyGenerator.getInstance("AES", "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256).build());
        return generator.generateKey();
    }

    static synchronized void save(Context c, JSONObject pair) throws Exception {
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE, key(true));
        byte[] data = cipher.doFinal(pair.toString().getBytes(StandardCharsets.UTF_8));
        if (!prefs(c).edit().putString("iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP))
            .putString("data", Base64.encodeToString(data, Base64.NO_WRAP)).commit()) throw new IOException();
    }

    static synchronized Pilot restore(Context c) throws Exception {
        SharedPreferences p = prefs(c);
        if (!p.contains("data")) return null;
        Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE, key(false), new GCMParameterSpec(128,
            Base64.decode(p.getString("iv", ""), Base64.NO_WRAP)));
        return new Pilot(new JSONObject(new String(cipher.doFinal(Base64.decode(p.getString("data", ""),
            Base64.NO_WRAP)), StandardCharsets.UTF_8)));
    }

    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("private", Context.MODE_PRIVATE); }
    static synchronized void clear(Context c) {
        prefs(c).edit().clear().commit();
        try {
            KeyStore ks = KeyStore.getInstance("AndroidKeyStore");
            ks.load(null);
            ks.deleteEntry(ALIAS);
        } catch (Exception ignored) { /* Sem o registro cifrado não há sessão a recuperar. */ }
    }
}
