package app.piloto;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.graphics.*;
import android.os.*;
import java.io.*;
import java.util.UUID;
import java.util.concurrent.*;

// Uma única amostra sintética. Sem rede, sem textos de outras pessoas, sem IA.
public final class Device extends JobService {
    private static final int JOB = 15;
    private static final ExecutorService io = Executors.newSingleThreadExecutor();
    private Future<?> current;
    private int generation;

    private static SharedPreferences prefs(Context c) { return c.getSharedPreferences("device", MODE_PRIVATE); }
    private static File file(Context c,String token) { return new File(c.getNoBackupFilesDir(),token + ".png"); }

    static void clear(Context c) {
        String old = prefs(c).getString("token","");
        prefs(c).edit().clear().apply();
        c.getSystemService(JobScheduler.class).cancel(JOB);
        if (!old.isEmpty()) file(c,old).delete();
    }

    static boolean schedule(Context c) {
        clear(c);
        String token = UUID.randomUUID().toString();
        PersistableBundle extras = new PersistableBundle();
        extras.putString("token",token);
        JobInfo job = new JobInfo.Builder(JOB,new ComponentName(c,Device.class))
            .setExtras(extras).setMinimumLatency(12000)
            .setRequiresCharging(true).setRequiresBatteryNotLow(true).setRequiresStorageNotLow(true)
            .setBackoffCriteria(30000,JobInfo.BACKOFF_POLICY_EXPONENTIAL).build();
        prefs(c).edit().putString("token",token).apply();
        if (c.getSystemService(JobScheduler.class).schedule(job) == JobScheduler.RESULT_SUCCESS) return true;
        clear(c);
        return false;
    }

    static String state(Context c) {
        String token = prefs(c).getString("token","");
        if (token.isEmpty()) return "";
        if (prefs(c).getBoolean("ready",false))
            return "Teste concluído em " + prefs(c).getLong("ms",0) + " ms · desenho e PNG, sem contar a espera.";
        if (c.getSystemService(JobScheduler.class).getPendingJob(JOB) == null) return "Teste interrompido. Limpe e tente novamente.";
        return "Agendado. Mantenha o carregador conectado e volte mais tarde.";
    }

    static boolean ready(Context c) { return prefs(c).getBoolean("ready",false); }
    static Bitmap result(Context c) throws Exception {
        Bitmap image = BitmapFactory.decodeFile(file(c,Rules.id(prefs(c).getString("token",""))).getPath());
        if (image == null) throw new IOException();
        return image;
    }

    @Override public boolean onStartJob(JobParameters job) {
        String token = job.getExtras().getString("token");
        if (token == null || !token.equals(prefs(this).getString("token",""))) return false;
        int stamp = ++generation;
        current = io.submit(() -> {
            PowerManager power = getSystemService(PowerManager.class);
            long start = SystemClock.elapsedRealtime();
            File dest = file(this,token);
            boolean ok = false;
            boolean cool = power.getCurrentThermalStatus() < PowerManager.THERMAL_STATUS_MODERATE;
            if (cool && !getSystemService(ActivityManager.class).isLowRamDevice()) {
                try {
                    Bitmap image = Artwork.demo("1:1",token.hashCode());
                    try (FileOutputStream out = new FileOutputStream(dest)) {
                        ok = image.compress(Bitmap.CompressFormat.PNG,100,out);
                    } finally { image.recycle(); }
                } catch (Exception error) { ok = false; }
            }
            boolean success = ok;
            long ms = SystemClock.elapsedRealtime()-start;
            new Handler(Looper.getMainLooper()).post(() -> {
                if (generation != stamp) return;
                if (!token.equals(prefs(this).getString("token","")) || current == null) { dest.delete(); return; }
                current = null;
                if (success) prefs(this).edit().putBoolean("ready",true).putLong("ms",ms).apply();
                else dest.delete();
                jobFinished(job,!cool);
            });
        });
        return true;
    }

    @Override public boolean onStopJob(JobParameters job) {
        if (current != null) current.cancel(true);
        current = null;
        return prefs(this).contains("token");
    }
}
