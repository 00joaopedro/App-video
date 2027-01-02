package app.piloto;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.graphics.*;
import android.os.*;
import java.io.*;
import java.util.UUID;
import java.util.concurrent.*;

// Amostras locais e sessões curtas. Todas as mudanças de estado ocorrem
// no looper principal; callbacks de execuções anteriores não podem substituir o resultado.
public final class Device extends JobService {
    static final int JOB = 15;
    static final Handler main = new Handler(Looper.getMainLooper());
    static final ExecutorService io = Executors.newSingleThreadExecutor();
    private static boolean visible;
    private static int visits;
    private static String running = "";
    private String queued;
    static SharedPreferences prefs(Context c) { return c.getSharedPreferences("device2",MODE_PRIVATE); }
    static String token(Context c) { return prefs(c).getString("token",""); }
    static boolean session(Context c) { return prefs(c).getBoolean("session",false); }
    static boolean probe(Context c) { return prefs(c).getBoolean("probe",false); }
    static boolean quick(Context c) { return prefs(c).getBoolean("quick",false); }
    static String state(Context c) { return prefs(c).getString("state",""); }
    static long now() { return SystemClock.elapsedRealtime(); }
    static long age(Context c) { return now()-prefs(c).getLong("base",now()); }
    static boolean live(Context c,String key) {
        return key != null && !key.isEmpty() && key.equals(token(c)) && Trial.active(state(c));
    }

    // Conta retornos à tela, inclusive se o usuário volta e minimiza durante o PNG.
    static void screen(boolean shown) {
        if (shown && !visible) visits++;
        visible = shown;
    }

    static int visitCount() { return visits; }
    static boolean hidden() { return !visible; }
    static int level(Context c) {
        return c.getSystemService(BatteryManager.class).getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
    }
    static int heat(Context c) {
        try { return c.getSystemService(PowerManager.class).getCurrentThermalStatus(); }
        catch (RuntimeException unavailable) { return -1; }
    }
    // Fonte de energia e decisão de carga do sistema são leituras independentes.
    static int plugged(Context c) {
        try {
            Intent battery = c.registerReceiver(null,new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            return battery == null ? -1 : battery.getIntExtra(BatteryManager.EXTRA_PLUGGED,-1);
        } catch (RuntimeException unavailable) { return -1; }
    }
    static String power(int source,boolean charging) {
        String label;
        switch (source) {
            case -1: label="sem leitura"; break;
            case 0: label="desconectada"; break;
            case BatteryManager.BATTERY_PLUGGED_AC: label="tomada"; break;
            case BatteryManager.BATTERY_PLUGGED_USB: label="USB"; break;
            case BatteryManager.BATTERY_PLUGGED_WIRELESS: label="sem fio"; break;
            default: label="conectada";
        }
        return "fonte: " + label + " · carga ativa ou cheia: " + (charging ? "sim" : "não");
    }
    static String conditions(Context c) {
        BatteryManager b = c.getSystemService(BatteryManager.class);
        PowerManager p = c.getSystemService(PowerManager.class);
        ActivityManager a = c.getSystemService(ActivityManager.class);
        int n = level(c);
        return (n >= 0 && n <= 100 ? n+"%" : "sem leitura") + " · " + power(plugged(c),b.isCharging())
            + " · nível térmico do Android: " + Trial.thermal(heat(c))
            + "\nEconomia: " + (p.isPowerSaveMode() ? "sim" : "não")
            + " · Restrição de fundo: " + (a.isBackgroundRestricted() ? "sim" : "não");
    }
    static String guard(Context c) {
        ActivityManager a = c.getSystemService(ActivityManager.class);
        ActivityManager.MemoryInfo m = new ActivityManager.MemoryInfo();
        a.getMemoryInfo(m);
        return Trial.guard(level(c),heat(c),m.lowMemory || a.isLowRamDevice(),probe(c) || (session(c) && !Session.images(c)));
    }

    static void clear(Context c) {
        String old = token(c);
        prefs(c).edit().clear().apply();
        running = "";
        c.getSystemService(JobScheduler.class).cancel(JOB);
        c.stopService(new Intent(c,Quick.class));
        c.stopService(new Intent(c,Session.class));
        if (!old.isEmpty()) file(c,old).delete();
    }

    static void start(Context c,boolean fast) { begin(c,fast,false); }
    static void testQueue(Context c) { begin(c,false,true); }

    // A sonda é outra tarefa: só registra o callback, sem desenho ou serviço.
    private static void begin(Context c,boolean fast,boolean onlyQueue) {
        if (Trial.active(state(c))) return;
        clear(c);
        String id = UUID.randomUUID().toString();
        prefs(c).edit().putString("token",id).putString("state",Trial.WAIT).putBoolean("quick",fast).putBoolean("probe",onlyQueue).putString("version","E.1.4")
            .putString("initial",conditions(c)).putLong("base",now()).apply();
        String block = guard(c);
        if (!block.isEmpty()) { end(c,id,Trial.BLOCK,block); return; }
        try {
            if (fast) {
                if (c.startForegroundService(new Intent(c,Quick.class).putExtra("token",id)) == null)
                    end(c,id,Trial.FAIL,"O serviço não iniciou. Abra o app e tente de novo.");
            } else {
                PersistableBundle extra = new PersistableBundle();
                extra.putString("token",id);
                JobInfo job = new JobInfo.Builder(JOB,new ComponentName(c,Device.class))
                    .setExtras(extra).setMinimumLatency(Trial.MINIMUM)
                    .setRequiresCharging(!onlyQueue).setRequiresBatteryNotLow(true).setRequiresStorageNotLow(true).build();
                if (c.getSystemService(JobScheduler.class).schedule(job) != JobScheduler.RESULT_SUCCESS)
                    end(c,id,Trial.FAIL,"O Android recusou a tarefa. Tente novamente mais tarde.");
            }
        } catch (RuntimeException refused) {
            end(c,id,Trial.FAIL,"O sistema não autorizou o início. Tente com a tela do app aberta.");
        }
    }

    static void end(Context c,String id,String state,String reason) {
        if (!live(c,id)) return;
        running = "";
        prefs(c).edit().putString("state",state).putString("note",reason)
            .putString("final",conditions(c)).putLong("elapsed",Math.max(0,age(c))).apply();
    }

    static void cancel(Context c) {
        end(c,token(c),Trial.STOP,"Você cancelou o teste. Nada foi enviado.");
        c.getSystemService(JobScheduler.class).cancel(JOB);
        c.stopService(new Intent(c,Quick.class));
        c.stopService(new Intent(c,Session.class));
    }

    static void check(Context c) {
        String id=token(c);
        if (!live(c,id)) return;
        if (session(c)) {
            Session.check(c,id);
            return;
        }
        if (Trial.DRAW.equals(state(c)) && !running.equals(id)) {
            end(c,id,Trial.LOST,"O processo foi encerrado durante a amostra. Repita.");
            return;
        }
        if (!quick(c) && Trial.WAIT.equals(state(c)) && age(c)>=Trial.MINIMUM && age(c)<Trial.QUEUE) {
            String hint = waitReason(c);
            if (!hint.equals(prefs(c).getString("hint",""))) prefs(c).edit().putString("hint",hint).apply();
        }
        if (Trial.WAIT.equals(state(c)) && (age(c)<0 || age(c)>=(quick(c)? Trial.QUICK:Trial.QUEUE))) {
            timeout(c,id);
            if (!quick(c)) c.getSystemService(JobScheduler.class).cancel(JOB);
        }
    }

    static String waitReason(Context c) {
        try { return pending(c); }
        catch (RuntimeException unavailable) { return "O sistema não informou o motivo da espera."; }
    }

    private static String pending(Context c) {
        if (quick(c)) return "Vá à tela inicial do celular e use outro app por 10 segundos. Não feche pelo menu de recentes.";
        JobScheduler scheduler = c.getSystemService(JobScheduler.class);
        if (scheduler.getPendingJob(JOB)==null) return "A tarefa não aparece mais na fila. Se persistir, cancele e tente de novo.";
        if (!probe(c) && !c.getSystemService(BatteryManager.class).isCharging()) {
            return plugged(c)>0 ? "Fonte conectada. O Android ainda não indicou carga ativa. Mantenha o carregador conectado." :
                "Confira o carregador. O Android ainda não indicou carga ativa.";
        }
        if (age(c)<Trial.MINIMUM) return "Preparando a fila. Minimize agora. O prazo mínimo é de 12 segundos.";
        if (Build.VERSION.SDK_INT >= 34) {
            int reason = scheduler.getPendingJobReason(JOB);
            switch (reason) {
                case JobScheduler.PENDING_JOB_REASON_CONSTRAINT_CHARGING: return "O Android aguarda carga estável, mesmo com o cabo conectado.";
                case JobScheduler.PENDING_JOB_REASON_CONSTRAINT_STORAGE_NOT_LOW: return "O Android está esperando espaço livre.";
                case JobScheduler.PENDING_JOB_REASON_CONSTRAINT_BATTERY_NOT_LOW: return "A bateria ainda é considerada baixa.";
                case JobScheduler.PENDING_JOB_REASON_BACKGROUND_RESTRICTION: return "O Android informou restrição de segundo plano.";
                case JobScheduler.PENDING_JOB_REASON_QUOTA: return "Cota de tarefas temporariamente esgotada.";
                case JobScheduler.PENDING_JOB_REASON_APP_STANDBY: return "O Android colocou o aplicativo em espera.";
                case JobScheduler.PENDING_JOB_REASON_DEVICE_STATE: return "O sistema está aguardando condições do aparelho.";
                case JobScheduler.PENDING_JOB_REASON_CONSTRAINT_MINIMUM_LATENCY: return "Aguardando o intervalo mínimo do Android.";
                default: break;
            }
        }
        return "O Android ainda não liberou a tarefa. Não é preciso desativar proteções.";
    }

    static void timeout(Context c,String id) {
        String last = prefs(c).getString("hint","");
        if (!quick(c) && (age(c)<0 || age(c)>=Trial.QUEUE)) {
            String pending = waitReason(c);
            if (!pending.trim().isEmpty()) last = pending;
        }
        end(c,id,Trial.LATE,quick(c) ? "A tela não ficou oculta a tempo. Toque em Repetir e vá à tela inicial." :
            "Sem início em 2 min. Isso não reprova o celular." +
            (last.isEmpty() ? (probe(c) ? " O sistema pode adiar a fila. Copie o resumo." : " Confira a carga e o relatório antes de repetir.") : " Indicação da fila (não é causa comprovada): "+last));
    }

    static void sample(Context c,String id,Runnable finish) {
        if (!live(c,id) || session(c) || !Trial.WAIT.equals(state(c))) { finish.run(); return; }
        if (age(c)<0 || age(c)>=(quick(c)?Trial.QUICK:Trial.QUEUE)) {
            timeout(c,id);
            finish.run();
            return;
        }
        String reason = guard(c);
        if (!reason.isEmpty()) { end(c,id,Trial.BLOCK,reason); finish.run(); return; }
        if (probe(c)) {
            // Nunca entrar no caminho de PNG, nem marcar como teste de imagem aprovado.
            prefs(c).edit().putLong("wait",age(c)).apply();
            end(c,id,hidden() ? Trial.CALLED : Trial.OPEN,hidden()
                ? "O Android chamou a tarefa com o app oculto. Não houve desenho, PNG ou IA."
                : "O app estava visível na chamada. Minimize logo ao agendar e volte após 2 minutos.");
            finish.run();
            return;
        }
        int visit = visits;
        boolean hidden = !visible;
        running = id;
        long wait = age(c);
        prefs(c).edit().putString("state",Trial.DRAW).putLong("wait",wait)
            .putString("atDraw",conditions(c)).apply();
        long start = now();
        io.execute(() -> {
            File dest = file(c,id);
            boolean saved = false;
            try {
                Bitmap image = Artwork.demo("1:1",id.hashCode());
                try (FileOutputStream out = new FileOutputStream(dest)) {
                    saved = image.compress(Bitmap.CompressFormat.PNG,100,out);
                } finally { image.recycle(); }
            } catch (Exception | OutOfMemoryError error) { saved = false; }
            long duration = now()-start;
            boolean ok = saved;
            main.post(() -> {
                if (!live(c,id)) { dest.delete(); finish.run(); return; }
                if (!ok) {
                    dest.delete();
                    end(c,id,Trial.FAIL,"Não foi possível gerar o PNG. Confira o espaço livre.");
                } else {
                    String result = Trial.verdict(hidden,!visible,visit==visits);
                    prefs(c).edit().putLong("ms",duration).apply();
                    String note = "A tela do app ficou oculta durante o desenho e a gravação do PNG.";
                    if (!Trial.OK.equals(result)) {
                        note = (hidden ? "O app reapareceu durante a criação da imagem." :
                            "A tela do app estava visível quando o desenho começou.") +
                            (quick(c) ? " Repita e use outro app por 10 segundos." :
                            " Agende novamente, toque em Início e use outro app por 2 minutos completos, sem voltar antes.");
                    }
                    end(c,id,result,note);
                }
                finish.run();
            });
        });
    }

    static boolean ready(Context c) {
        if (session(c)) return Session.images(c) && Trial.OK.equals(state(c));
        return Trial.OK.equals(state(c)) || Trial.VISIBLE.equals(state(c));
    }
    static File file(Context c,String token) { return new File(c.getNoBackupFilesDir(),token+".png"); }
    static Bitmap result(Context c) throws Exception {
        Bitmap image = BitmapFactory.decodeFile(file(c,Rules.id(token(c))).getPath());
        if (image == null) throw new IOException();
        return image;
    }

    @Override public boolean onStartJob(JobParameters job) {
        String id = job.getExtras().getString("token");
        if (!live(this,id) || quick(this)) return false;
        if (age(this)<0 || age(this)>=Trial.QUEUE) { timeout(this,id); return false; }
        queued = id;
        main.post(() -> sample(this,id,() -> {
            if (id.equals(queued)) { queued = null; jobFinished(job,false); }
        }));
        return true;
    }
    @Override public boolean onStopJob(JobParameters job) {
        end(this,job.getExtras().getString("token"),Trial.LOST,"O Android interrompeu a tarefa. Confira a carga e repita.");
        if (job.getExtras().getString("token","").equals(queued)) queued = null;
        return false;
    }

    // Texto visível e copiado somente por ação do dono. Sem nome de conta, convite, endereço ou texto da cena.
    static String report(Context c) {
        SharedPreferences p = prefs(c);
        String s=state(c);
        if (session(c)) return Session.report(c);
        String type = probe(c) ? "só fila · sem carregador obrigatório" : quick(c) ? "rápido · serviço visível" : "agendado · fila do Android";
        return "Plataforma " + p.getString("version","anterior à E.1.3") + " • " + Build.MANUFACTURER + " " + Build.MODEL + " • Android " + Build.VERSION.RELEASE
            + " (API " + Build.VERSION.SDK_INT + ")\nTeste " + type + (probe(c) ? " • sem imagem ou IA\n" : " • sem IA, 768 × 768\n")
            + Trial.title(s,!quick(c)) + " • " + p.getString("note","") + "\n"
            + "Espera: " + Trial.elapsed(p.getLong("wait",p.getLong("elapsed",-1)))
            + (probe(c) ? " • só chamada da fila" : " • desenho + PNG: " + Trial.elapsed(p.getLong("ms",-1))) + "\n"
            + "Antes: " + p.getString("initial","—")
            + (p.contains("atDraw") ? "\nAo iniciar o desenho: " + p.getString("atDraw","—") : "")
            + "\nDepois: " + p.getString("final","—");
    }
}
