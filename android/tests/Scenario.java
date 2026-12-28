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
        copy.performClick();
        assertEquals(Device.report(c), c.getSystemService(ClipboardManager.class).getPrimaryClip().getItemAt(0).getText().toString());
        assertTrue(find(screen.findViewById(android.R.id.content),"Apagar resultado").performClick());
        assertTrue(Device.state(c).isEmpty());
        activity.pause().stop().destroy();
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
