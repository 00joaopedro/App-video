package app.piloto;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.os.*;
import org.json.JSONObject;
import java.util.concurrent.*;

public final class Watch extends JobService {
    private static final int JOB = 14;
    private static final String CHANNEL = "pedidos";
    private Future<?> active;
    private int generation;
    private final ExecutorService io = Executors.newSingleThreadExecutor();

    static void stop(Context c) {
        Vault.prefs(c).edit().remove("watch").apply();
        c.getSystemService(JobScheduler.class).cancel(JOB);
        c.getSystemService(NotificationManager.class).cancel(JOB);
    }

    static boolean schedule(Context c, String id) {
        stop(c);
        JobInfo job = new JobInfo.Builder(JOB, new ComponentName(c, Watch.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setRequiresBatteryNotLow(true).setRequiresStorageNotLow(true)
            .setMinimumLatency(15000).setBackoffCriteria(30000, JobInfo.BACKOFF_POLICY_EXPONENTIAL).build();
        Vault.prefs(c).edit().putString("watch", id).apply();
        if (c.getSystemService(JobScheduler.class).schedule(job) == JobScheduler.RESULT_SUCCESS) return true;
        stop(c);
        return false;
    }

    static void notifyDone(Context c) {
        NotificationManager manager = c.getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL, "Pedidos", NotificationManager.IMPORTANCE_DEFAULT));
        if (!manager.areNotificationsEnabled()) return;
        PendingIntent open = PendingIntent.getActivity(c, 0, new Intent(c, Studio.class)
            .addFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
            != android.content.pm.PackageManager.PERMISSION_GRANTED) return;
        manager.notify(JOB, new Notification.Builder(c, CHANNEL).setSmallIcon(app.piloto.lab.R.drawable.icone)
            .setContentTitle("Pedido finalizado").setContentText("Abra o histórico para conferir.")
            .setVisibility(Notification.VISIBILITY_PRIVATE).setAutoCancel(true).setContentIntent(open).build());
    }

    @Override public boolean onStartJob(JobParameters job) {
        String id = Vault.prefs(this).getString("watch", "");
        if (id.isEmpty()) return false;
        int stamp = ++generation;
        active = io.submit(() -> {
            boolean again = false;
            boolean done = false;
            try {
                Pilot api = Vault.restore(this);
                if (api != null && getSystemService(PowerManager.class).getCurrentThermalStatus() < PowerManager.THERMAL_STATUS_MODERATE) {
                    JSONObject result = api.status(id);
                    done = id.equals(result.getString("id")) && Rules.terminal(result.getString("status"));
                    again = !done;
                } else again = api != null;
            } catch (Pilot.Refused error) {
                again = error.status >= 500 || error.status == 429;
            } catch (Exception offline) { again = true; }
            boolean retry = again;
            boolean alert = done;
            new Handler(Looper.getMainLooper()).post(() -> {
                if (stamp != generation || active == null || !id.equals(Vault.prefs(this).getString("watch", ""))) return;
                active = null;
                if (!retry) Vault.prefs(this).edit().remove("watch").apply();
                if (alert) {
                    try { notifyDone(this); } catch (SecurityException revoked) { /* A conta conserva o histórico. */ }
                }
                jobFinished(job, retry);
            });
        });
        return true;
    }

    @Override public boolean onStopJob(JobParameters job) {
        if (active != null) active.cancel(true);
        active = null;
        return Vault.prefs(this).contains("watch");
    }

    @Override public void onDestroy() { io.shutdownNow(); super.onDestroy(); }
}
