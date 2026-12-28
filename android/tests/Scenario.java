package app.piloto;

import android.app.*;
import android.app.job.*;
import android.content.*;
import android.content.ClipboardManager;
import android.os.*;
import android.view.*;
import android.widget.*;
import static org.junit.Assert.*;
import org.junit.*;
import org.junit.runner.RunWith;
import org.robolectric.*;
import org.robolectric.annotation.*;
import static org.robolectric.Shadows.shadowOf;
import java.util.concurrent.TimeUnit;

@RunWith(RobolectricTestRunner.class)
@Config(sdk=35,manifest=Config.NONE)
@LooperMode(LooperMode.Mode.PAUSED)
public class Scenario {
    private Application c;
    @Before public void before() {
        c=RuntimeEnvironment.getApplication();
        Device.screen(true);
        Device.clear(c);
        shadowOf(c.getSystemService(BatteryManager.class)).setIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY, 69);
        shadowOf(c.getSystemService(PowerManager.class)).setCurrentThermalStatus(0);
    }

    private void tick(int ms) { shadowOf(Looper.getMainLooper()).idleFor(ms,TimeUnit.MILLISECONDS); }

    private void waitState(String target) throws Exception {
        for (int i=0;i<140 && Trial.active(Device.state(c));i++) { Thread.sleep(15); tick(15); }
        assertEquals(Device.report(c),target,Device.state(c));
    }

    @Test public void foregroundCannotPass() throws Exception {
        Device.start(c,true);
        Device.sample(c,Device.token(c),() -> {});
        waitState(Trial.VISIBLE);
        assertTrue(Device.ready(c));
    }

    @Test public void quickServiceAfterHome() throws Exception {
        Device.start(c,true);
        assertEquals(Trial.WAIT,Device.state(c));
        Intent intent = shadowOf(c).getNextStartedService();
        assertNotNull(intent);
        var controller = Robolectric.buildService(Quick.class,intent).create();
        controller.get().onStartCommand(intent,0,1);
        tick(1200);
        assertEquals(Trial.WAIT,Device.state(c));
        Device.screen(false);
        tick(500);
        waitState(Trial.OK);
        assertTrue(Device.report(c).contains("69%"));
        assertFalse(Device.report(c).contains(Device.token(c)));
        assertEquals(768,Device.result(c).getHeight());
        controller.destroy();
        assertEquals(Trial.OK,Device.state(c));
    }

    @Test public void cancellationInvalidatesDelivery() throws Exception {
        Device.start(c,true);
        String id=Device.token(c);
        Device.screen(false);
        Device.sample(c,id,()->{});
        Device.cancel(c);
        tick(250);
        assertEquals(Trial.STOP,Device.state(c));
        Device.start(c,true);
        Device.end(c,id,Trial.OK,"stale");
        assertEquals(Trial.WAIT,Device.state(c));
        Device.clear(c);
        assertTrue(Device.state(c).isEmpty());
    }

    @Test public void restricted() {
        shadowOf(c.getSystemService(PowerManager.class)).setCurrentThermalStatus(2);
        Device.start(c,true);
        assertEquals(Trial.BLOCK,Device.state(c));
        assertTrue(Device.report(c).contains("aquecimento"));
        shadowOf(c.getSystemService(PowerManager.class)).setCurrentThermalStatus(0);
        shadowOf(c.getSystemService(BatteryManager.class)).setIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY, 10);
        Device.start(c,true);
        assertEquals(Trial.BLOCK,Device.state(c));
    }

    @Test public void scheduledAndCancelled() {
        Device.start(c,false);
        JobScheduler jobs=c.getSystemService(JobScheduler.class);
        JobInfo job=jobs.getPendingJob(Device.JOB);
        assertNotNull(job);
        assertTrue(job.isRequireCharging());
        assertTrue(job.isRequireBatteryNotLow());
        assertTrue(job.isRequireStorageNotLow());
        assertEquals(12000L,job.getMinLatencyMillis());
        assertEquals(job.getExtras().getString("token"),Device.token(c));
        Device.cancel(c);
        assertNull(jobs.getPendingJob(Device.JOB));
    }

    @Test public void timeoutNoFalseSuccess() {
        Device.start(c,false);
        tick(120500);
        Device.check(c);
        assertEquals(Trial.LATE,Device.state(c));
        assertFalse(Device.ready(c));
        assertNull(c.getSystemService(JobScheduler.class).getPendingJob(Device.JOB));
    }

    @Test public void onlyAcceptHiddenThroughout() {
        assertEquals(Trial.OK,Trial.verdict(true,true,true));
        assertEquals(Trial.VISIBLE,Trial.verdict(false,true,true));
        assertEquals(Trial.VISIBLE,Trial.verdict(true,false,true));
        assertEquals(Trial.VISIBLE,Trial.verdict(true,true,false));
        assertTrue(Trial.guard(20,1,false).isEmpty());
        assertFalse(Trial.guard(99,0,true).isEmpty());
    }
    @Test public void earlyReturnMustNotPass() throws Exception {
        Device.start(c,true);
        Device.screen(false);
        Device.sample(c,Device.token(c),()->{});
        Device.screen(true);
        Device.screen(false);
        waitState(Trial.VISIBLE);
        assertTrue(Device.ready(c));
        Device.clear(c);
        assertFalse(Device.ready(c));
        assertEquals("",Device.state(c));
    }

    @Test public void chargerExplainsQueueAndStateIsRestored() {
        Device.start(c,false);
        shadowOf(c.getSystemService(BatteryManager.class)).setIsCharging(false);
        assertTrue(Device.waitReason(c).contains("carregador"));
        shadowOf(c.getSystemService(BatteryManager.class)).setIsCharging(true);
        assertTrue(Device.waitReason(c).contains("12 segundos"));
        tick(13000);
        assertFalse(Device.waitReason(c).isBlank());
        assertEquals(Trial.WAIT,Device.state(c));
        Device.clear(c);
        Device.start(c,true);
        Device.prefs(c).edit().putString("state",Trial.DRAW).apply();
        Device.check(c);
        assertEquals(Trial.LOST,Device.state(c));
    }

    @Test public void timeoutQuickServiceAndRetry() {
        Device.start(c,true);
        Intent pending=shadowOf(c).getNextStartedService();
        var controller=Robolectric.buildService(Quick.class,pending).create();
        controller.get().onStartCommand(pending,0,1);
        tick(31000);
        assertEquals(Trial.LATE,Device.state(c));
        controller.destroy();
        assertFalse(Device.ready(c));
        Device.start(c,false);
        assertEquals(Trial.WAIT,Device.state(c));
    }

    @Test public void resumeAndCopy() throws Exception {
        Device.start(c,true);
        Device.screen(false);
        Device.sample(c,Device.token(c),()->{});
        waitState(Trial.OK);
        var activity = Robolectric.buildActivity(Studio.class).setup();
        Studio screen = activity.get();
        Button copy=null;
        for (int i=0;i<120 && copy==null;i++) {
            tick(100);
            Thread.sleep(15);
            copy=find(screen.findViewById(android.R.id.content),"Copiar resumo");
        }
        assertNotNull(copy);
        assertFalse("restaurar o resultado sem passar pela home deve permitir print",secure(screen));
        copy.performClick();
        assertEquals(Device.report(c), c.getSystemService(ClipboardManager.class).getPrimaryClip().getItemAt(0).getText().toString());
        assertTrue(find(screen.findViewById(android.R.id.content),"Apagar resultado").performClick());
        assertTrue(Device.state(c).isEmpty());
        activity.pause().stop().destroy();
    }
    private boolean secure(Studio activity) {
        return (activity.getWindow().getAttributes().flags & WindowManager.LayoutParams.FLAG_SECURE)!=0;
    }

    private Button awaitButton(Studio a,String name) throws Exception {
        for (int i=0;i<120;i++) {
            tick(50);
            Button b=find(a.findViewById(android.R.id.content),name);
            if (b!=null) return b;
            Thread.sleep(15);
        }
        throw new AssertionError("Faltou o botão: "+name);
    }

    @Test public void restorePendingThenReturnToPrivate() throws Exception {
        Device.start(c,false);
        var activity=Robolectric.buildActivity(Studio.class).setup();
        Studio a=activity.get();
        Button cancel=awaitButton(a,"Cancelar teste");
        assertFalse(secure(a));
        cancel.performClick();
        assertEquals(Trial.STOP,Device.state(c));
        assertFalse(secure(a));
        awaitButton(a,"Repetir agendamento").performClick();
        assertFalse(secure(a));
        awaitButton(a,"Voltar").performClick();
        awaitButton(a,"Voltar ao início").performClick();
        assertFalse(secure(a));
        var show=Studio.class.getDeclaredMethod("screen",String.class);
        show.setAccessible(true);
        for (String title:new String[]{"Confirmar servidor","Entrar por convite","Meus pedidos","Imagem do piloto"}) {
            show.invoke(a,title);
            assertTrue(title,secure(a));
        }
        activity.pause().stop().destroy();
    }

    @Test public void scheduledVisibleDoesNotRecommendTenSeconds() throws Exception {
        Device.start(c,false);
        tick(15600);
        Device.sample(c,Device.token(c),()->{});
        waitState(Trial.VISIBLE);
        String report=Device.report(c);
        assertTrue(report,report.contains("2 minutos completos"));
        assertFalse(report.contains("10 segundos"));
        assertTrue(report.contains("Ao iniciar o desenho:"));
        assertTrue(report.contains("visível quando o desenho começou"));
        assertFalse(report.contains(Device.token(c)));
    }

    @Test public void scheduledWithAppHiddenThenReopen() throws Exception {
        Device.start(c,false);
        Device.screen(false);
        tick(15600);
        Device.sample(c,Device.token(c),()->{});
        waitState(Trial.OK);
        String result=Device.report(c);
        assertTrue(result,result.contains("15,6 s"));
        tick(105000);
        Device.screen(true);
        Device.check(c);
        assertEquals(result,Device.report(c));
        var activity=Robolectric.buildActivity(Studio.class).setup();
        awaitButton(activity.get(),"Copiar resumo");
        assertFalse(secure(activity.get()));
        activity.pause().stop().destroy();
    }

    @Test public void connectedDoesNotImplyActiveCharging() {
        assertEquals("fonte: tomada · carga ativa ou cheia: não",Device.power(BatteryManager.BATTERY_PLUGGED_AC,false));
        assertEquals("fonte: USB · carga ativa ou cheia: sim",Device.power(BatteryManager.BATTERY_PLUGGED_USB,true));
        assertTrue(Device.power(-1,false).contains("sem leitura"));
        assertTrue(Device.power(0,false).contains("desconectada"));
        ContextWrapper powerSource=new ContextWrapper(c) {
            @Override public Intent registerReceiver(BroadcastReceiver r,IntentFilter f) {
                return new Intent(Intent.ACTION_BATTERY_CHANGED)
                    .putExtra(BatteryManager.EXTRA_PLUGGED,BatteryManager.BATTERY_PLUGGED_AC);
            }
        };
        shadowOf(c.getSystemService(BatteryManager.class)).setIsCharging(false);
        Device.start(powerSource,false);
        assertTrue(Device.conditions(powerSource).contains("tomada · carga ativa ou cheia: não"));
        assertTrue(Device.waitReason(powerSource).contains("Fonte conectada"));
        Device.cancel(powerSource);
        assertFalse(Device.report(powerSource).contains("Ao iniciar o desenho:"));
    }

    private static Button find(View view,String text) {
        if (view instanceof Button && text.contentEquals(((Button)view).getText())) return (Button)view;
        if (view instanceof ViewGroup) {
            ViewGroup group=(ViewGroup)view;
            for (int i=0;i<group.getChildCount();i++) {
                Button b=find(group.getChildAt(i),text);
                if (b != null) return b;
            }
        }
        return null;
    }

    @Test public void renderedFile() throws Exception {
        Device.start(c,true);
        Device.screen(false);
        Device.sample(c,Device.token(c),()->{});
        waitState(Trial.OK);
        android.graphics.Bitmap b=Device.result(c);
        assertEquals(768,b.getWidth());
        assertEquals(768,b.getHeight());
        b.recycle();
    }
}
