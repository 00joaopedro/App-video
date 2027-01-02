package app.piloto;

import android.app.*;
import android.content.*;
import android.content.pm.ServiceInfo;
import android.os.*;

// Somente por toque com a tela visível. Serviço curto com notificação, não um agente contínuo.
public final class Quick extends Service {
    private static final String CHANNEL = "teste_local";
    private String id;

    @Override public IBinder onBind(Intent i) { return null; }

    @Override public int onStartCommand(Intent intent,int flags,int startId) {
        String key = intent == null ? null : intent.getStringExtra("token");
        if (!Device.live(this,key) || !Device.quick(this)) { stopSelf(startId); return START_NOT_STICKY; }
        id = key;
        try {
            NotificationManager nm = getSystemService(NotificationManager.class);
            nm.createNotificationChannel(new NotificationChannel(CHANNEL,"Teste local",NotificationManager.IMPORTANCE_LOW));
            PendingIntent stop = PendingIntent.getService(this,42,new Intent(this,Quick.class)
                .setAction("cancel").putExtra("token",id), PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
            if ("cancel".equals(intent.getAction())) {
                Device.cancel(this);
                stopSelf();
                return START_NOT_STICKY;
            }
            Notification note = new Notification.Builder(this,CHANNEL).setSmallIcon(app.piloto.lab.R.drawable.icone)
                .setContentTitle("Teste local em andamento").setContentText("Deixe o app minimizado por 10 segundos.")
                .setOnlyAlertOnce(true).setOngoing(true)
                .addAction(new Notification.Action.Builder((android.graphics.drawable.Icon)null,"Cancelar",stop).build()).build();
            if (Build.VERSION.SDK_INT>=34) startForeground(42,note,ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE);
            else startForeground(42,note);
            Device.main.postDelayed(poll,250);
            Device.main.postDelayed(deadline,45000);
        } catch (RuntimeException blocked) {
            Device.end(this,id,Trial.FAIL,"O Android recusou o serviço de teste. Tente com o app aberto.");
            stopSelf();
        }
        return START_NOT_STICKY;
    }

    private final Runnable poll = new Runnable() {
        public void run() {
            if (!Device.live(Quick.this,id)) { stopSelf(); return; }
            if (Device.age(Quick.this)>=Trial.QUICK) {
                Device.timeout(Quick.this,id);
                stopSelf();
            } else if (Device.hidden()) {
                Device.sample(Quick.this,id,() -> stopSelf());
            } else Device.main.postDelayed(this,250);
        }
    };
    private final Runnable deadline = () -> {
        Device.end(this,id,Trial.LOST,"Tempo de segurança atingido. Tente novamente mais tarde.");
        stopSelf();
    };

    @Override public void onDestroy() {
        Device.main.removeCallbacks(poll);
        Device.main.removeCallbacks(deadline);
        Device.end(this,id,Trial.LOST,"O teste foi encerrado pelo sistema. Tente novamente.");
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
    @Override public void onTimeout(int startId) { deadline.run(); }
    @Override public void onTimeout(int startId,int type) { deadline.run(); }
}
