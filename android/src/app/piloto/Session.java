package app.piloto;

import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.*;
import java.io.*;
import java.util.UUID;

// Uma sessão local por toque. Somente o looper principal altera o estado do teste.
// A thread de IO nunca confirma progresso, envia dados ou cria outra sessão.
public final class Session extends Service {
    static final int STEPS=3, NOTICE=43;
    static final long LIMIT=45000, GAP=4000;
    static final String CHANNEL="sessao_local";
    private static String owner="";
    private final Handler loop=new Handler(Looper.getMainLooper());
    private volatile String id="";
    private int visit;
    private PowerManager power;
    private NotificationManager notifications;
    private boolean listening;
    private volatile boolean stopped;
    private final PowerManager.OnThermalStatusChangedListener monitor = this::thermalChange;

    static boolean images(Context c) { return Device.prefs(c).getBoolean("images",false); }
    static int count(Context c) { return Device.prefs(c).getInt("count",0); }
    static String heading(Context c) {
        String s=Device.state(c);
        if (Trial.WAIT.equals(s)) return "Agora minimize o app";
        if (Trial.DRAW.equals(s)) return "Sessão em andamento";
        if (Trial.OK.equals(s)) return images(c) ? "3 imagens concluídas" : "Serviço confirmado sem imagem";
        if (Trial.BLOCK.equals(s) && Device.prefs(c).contains("wait")) return "Sessão interrompida por proteção";
        if (Trial.STOP.equals(s)) return "Sessão cancelada";
        return Trial.title(s,false);
    }

    static String progress(Context c) {
        return (images(c) ? "Imagens" : "Verificações") + ": " + count(c) + " de " + STEPS;
    }

    static String report(Context c) {
        SharedPreferences p=Device.prefs(c);
        return "Plataforma E.1.4 • " + Build.MANUFACTURER + " " + Build.MODEL + " • Android " + Build.VERSION.RELEASE
            + " (API " + Build.VERSION.SDK_INT + ")\nSessão manual · serviço curto · sem servidor ou IA"
            + (images(c) ? " · amostras 768 × 768" : " · sem desenho ou PNG")
            + "\n" + heading(c) + " • " + p.getString("note","—")
            + "\n" + progress(c) + " · total: " + Trial.elapsed(p.getLong("elapsed",-1))
            + " · até minimizar: " + Trial.elapsed(p.getLong("wait",-1))
            + (images(c) ? "\nDesenho e PNG (soma): " + Trial.elapsed(p.getLong("ms",-1)) : "")
            + "\nAntes: " + p.getString("initial","—")
            + p.getString("steps","") + "\nDepois: " + p.getString("final","—");
    }

    static boolean permitted(Context c) {
        if (Build.VERSION.SDK_INT>=33 && c.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) return false;
        NotificationManager n=c.getSystemService(NotificationManager.class);
        NotificationChannel ch=n.getNotificationChannel(CHANNEL);
        return n.areNotificationsEnabled() && (ch==null || ch.getImportance()!=NotificationManager.IMPORTANCE_NONE);
    }

    static void begin(Context c,boolean draw) {
        if (Trial.active(Device.state(c)) || Device.hidden()) return;
        Device.clear(c);
        String key=UUID.randomUUID().toString();
        Device.prefs(c).edit().putString("token",key).putString("state",Trial.WAIT)
            .putString("version","E.1.4").putBoolean("session",true).putBoolean("images",draw)
            .putString("initial",Device.conditions(c)).putLong("base",Device.now()).apply();
        String reason=Device.guard(c);
        if (!reason.isEmpty()) { Device.end(c,key,Trial.BLOCK,reason); return; }
        if (!permitted(c)) { Device.end(c,key,Trial.BLOCK,"Ative os avisos para acompanhar e parar a sessão."); return; }
        owner=key;
        try {
            if (c.startForegroundService(new Intent(c,Session.class).putExtra("token",key))!=null) return;
        } catch (RuntimeException denied) { /* sem retentativa oculta */ }
        owner="";
        Device.end(c,key,Trial.FAIL,"O Android não permitiu iniciar a sessão. Abra o app para tentar novamente.");
    }

    static void check(Context c,String key) {
        if (!Device.live(c,key)) return;
        if (!key.equals(owner)) {
            Device.end(c,key,Trial.LOST,"Sessão interrompida. Não retomamos tarefas automaticamente.");
        } else if (Device.age(c)<0 || Device.age(c)>=LIMIT) {
            Device.end(c,key,Trial.LATE,"O limite de 45 s foi atingido. A sessão foi encerrada.");
            c.stopService(new Intent(c,Session.class));
        }
    }

    public static final class Stop extends BroadcastReceiver {
        @Override public void onReceive(Context c,Intent i) {
            if (i!=null && "stop".equals(i.getAction()) && Device.session(c) && Device.live(c,i.getStringExtra("token")))
                Device.cancel(c);
        }
    }

    private Notification notice() {
        Intent open=new Intent(this,Studio.class).setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
        Intent cancel=new Intent(this,Stop.class).setData(Uri.fromParts("session",id,null))
            .setAction("stop").putExtra("token",id);
        PendingIntent stop=PendingIntent.getBroadcast(this,NOTICE,cancel,PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b=new Notification.Builder(this,CHANNEL)
            .setSmallIcon(app.piloto.lab.R.drawable.icone).setVisibility(Notification.VISIBILITY_PRIVATE)
            .setContentIntent(PendingIntent.getActivity(this,NOTICE,open,PendingIntent.FLAG_IMMUTABLE))
            .setContentTitle(images(this) ? "Sessão local · imagens" : "Sessão local · sem imagem")
            .setContentText(Trial.WAIT.equals(Device.state(this)) ? "Minimize o app para começar." : progress(this))
            .setOngoing(true).setOnlyAlertOnce(true).setProgress(STEPS,count(this),false)
            .addAction(new Notification.Action.Builder((android.graphics.drawable.Icon)null,"Parar",stop).build());
        if (Build.VERSION.SDK_INT>=31) b.setForegroundServiceBehavior(Notification.FOREGROUND_SERVICE_IMMEDIATE);
        return b.build();
    }

    @Override public IBinder onBind(Intent i) { return null; }
    @Override public int onStartCommand(Intent i,int flags,int startId) {
        String key=i==null?null:i.getStringExtra("token");
        if (!Device.session(this) || !Device.live(this,key) || !owner.equals(key)) {
            if (!Device.live(this,id)) stopSelf(startId);
            return START_NOT_STICKY;
        }
        if (key.equals(id)) return START_NOT_STICKY;
        if (!id.isEmpty()) release();
        id=key;
        stopped=false;
        try {
            notifications=getSystemService(NotificationManager.class);
            notifications.createNotificationChannel(new NotificationChannel(CHANNEL,"Sessões locais",NotificationManager.IMPORTANCE_LOW));
            if (Build.VERSION.SDK_INT>=34) startForeground(NOTICE,notice(),ServiceInfo.FOREGROUND_SERVICE_TYPE_SHORT_SERVICE);
            else startForeground(NOTICE,notice());
            power=getSystemService(PowerManager.class);
            power.addThermalStatusListener(monitor);
            listening=true;
            loop.postDelayed(deadline,Math.max(0,LIMIT-Device.age(this)));
            loop.postDelayed(waitHidden,250);
        } catch (RuntimeException denied) {
            done(Trial.FAIL,"Não foi possível manter o aviso ou a proteção térmica. Sessão encerrada.");
        }
        return START_NOT_STICKY;
    }

    private boolean active() { return !stopped && Device.session(this) && Device.live(this,id) && id.equals(owner); }
    private final Runnable deadline = () -> done(Trial.LATE,"Limite de 45 s atingido. A sessão não será reiniciada.");
    private final Runnable waitHidden = new Runnable() {
        public void run() {
            if (!active()) { stopSelf(); return; }
            if (Device.age(Session.this)<0 || Device.age(Session.this)>=Trial.QUICK) {
                done(Trial.LATE,"O app não saiu da tela em 30 s. Use Início logo após iniciar.");
            } else if (!Device.hidden()) loop.postDelayed(this,250);
            else {
                visit=Device.visitCount();
                Device.prefs(Session.this).edit().putString("state",Trial.DRAW)
                    .putLong("wait",Device.age(Session.this)).apply();
                try { notifications.notify(NOTICE,notice()); }
                catch (RuntimeException denied) { done(Trial.LOST,"O aviso ficou indisponível. A sessão foi encerrada."); return; }
                loop.postDelayed(next,1000);
            }
        }
    };
    private void thermalChange(int status) {
        if (!active()) return;
        String reason=Trial.guard(Device.level(this),status,false,!images(this));
        if (!reason.isEmpty()) done(Trial.BLOCK,reason);
    }
    private boolean allow() {
        if (!active()) return false;
        if (Device.age(this)<0 || Device.age(this)>=LIMIT) { deadline.run(); return false; }
        if (!Device.hidden() || visit!=Device.visitCount()) {
            done(Trial.LOST,"O app voltou à tela antes de terminar. Repita e use outro app por 15 segundos.");
            return false;
        }
        String reason=Device.guard(this);
        if (!reason.isEmpty()) { done(Trial.BLOCK,reason); return false; }
        if (!permitted(this)) { done(Trial.BLOCK,"Avisos desativados. Não há sessão sem controle visível."); return false; }
        return true;
    }

    private final Runnable next = () -> {
        if (!allow()) return;
        if (!images(this)) { record(-1); return; }
        String key=id;
        int step=count(this);
        long start=Device.now();
        File target=Device.file(this,key);
        Device.io.execute(() -> {
            boolean saved=false;
            if (stopped || !key.equals(id) || !Device.live(this,key)) return;
            try {
                Bitmap image=Artwork.demo("1:1",key.hashCode()+step);
                try {
                    if (!stopped && key.equals(id) && Device.live(this,key)) {
                        try (OutputStream output=new FileOutputStream(target)) {
                            saved=image.compress(Bitmap.CompressFormat.PNG,100,output);
                        }
                    }
                } finally { image.recycle(); }
            } catch (Exception | OutOfMemoryError failed) { saved=false; }
            boolean success=saved;
            long duration=Device.now()-start;
            Device.main.post(() -> {
                if (!key.equals(id) || !allow()) { target.delete(); return; }
                if (!success) { done(Trial.FAIL,"Não foi possível gravar a amostra. Confira o espaço livre."); return; }
                record(duration);
            });
        });
    };

    private void record(long ms) {
        SharedPreferences p=Device.prefs(this);
        int done=count(this)+1;
        String log=p.getString("steps","")+"\nEtapa " + done + " em " + Trial.elapsed(Device.age(this))
            + " · térmico " + Trial.thermal(Device.heat(this)) + " · bateria " + Device.level(this) + "%"
            + (ms<0 ? "" : " · PNG: " + Trial.elapsed(ms));
        SharedPreferences.Editor change=p.edit().putInt("count",done).putString("steps",log);
        if (ms>=0) change.putLong("ms",p.getLong("ms",0)+ms);
        change.apply();
        if (done==STEPS) {
            done(Trial.OK,images(this) ? "Três PNGs locais com o app oculto. Apenas o último ficou salvo no app."
                : "Três verificações com o app oculto. Não valida imagens, GPU nem fila automática.");
            return;
        }
        try { notifications.notify(NOTICE,notice()); }
        catch (RuntimeException denied) { done(Trial.LOST,"O aviso ficou indisponível. A sessão foi encerrada."); return; }
        loop.postDelayed(next,GAP);
    }

    private void done(String state,String note) {
        if (active()) Device.end(this,id,state,note);
        release();
        stopSelf();
    }
    private void release() {
        stopped=true;
        loop.removeCallbacksAndMessages(null);
        if (listening) {
            try { power.removeThermalStatusListener(monitor); } catch (RuntimeException unavailable) { }
            listening=false;
        }
        if (owner.equals(id)) owner="";
        if (!id.isEmpty() && !(id.equals(Device.token(this)) && Device.ready(this))) Device.file(this,id).delete();
        stopForeground(STOP_FOREGROUND_REMOVE);
    }
    @Override public void onTimeout(int startId) { deadline.run(); }
    @Override public void onTimeout(int startId,int type) { deadline.run(); }
    @Override public void onDestroy() {
        Device.end(this,id,Trial.LOST,"O serviço foi interrompido. Não houve reinício automático.");
        release();
        super.onDestroy();
    }
}
