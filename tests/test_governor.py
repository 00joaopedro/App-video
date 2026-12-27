"""Simulação reprodutível, sem CUDA, rede, pesos ou dados reais."""
import contextlib
from dataclasses import replace
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
from unittest import mock

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"engine"))
import governor as g
import resources as policy
from resources import Sample, Control, budget, eligible, rollup, torch_budget
from telemetry import Background

GOOD = Sample(15, 32, 12, 10, 49, True, 16384, 8192)
PNG = b'\x89PNG\r\n\x1a\n' + b'controle'
OK = dict(ok=True, seconds=60, increase=dict(ram=16,vram=62))
HISTORY = {fmt:rollup([OK]) for fmt in g.FORMATS}


class ResourceTests(unittest.TestCase):
    def test_not_a_sum_or_an_average(self):
        c=Control()
        for pct in (80,80,80):
            c.observe(replace(GOOD,gpu=pct))
        self.assertEqual(c.delay,0)
        for attr in ('cpu','ram','vram','gpu'):
            with self.subTest(attr=attr):
                c=Control()
                c.observe(replace(GOOD,**{attr:88}))
                self.assertEqual(c.delay,0)
                c.observe(replace(GOOD,**{attr:88}))
                self.assertGreater(c.delay,0)
                self.assertFalse(c.emergency)

    def test_hundred_percent_gpu_is_not_a_thermal_failure(self):
        c=Control()
        for _ in range(100):
            c.observe(replace(GOOD,gpu=100))
        self.assertFalse(c.emergency)
        self.assertGreaterEqual(c.cpu_cap,20)
        self.assertEqual(c.delay,.08)
        self.assertTrue(0 < c.delay <= .65)
        old=c.delay
        for _ in range(3):
            c.observe(GOOD)
        self.assertEqual(c.delay,old)
        c.observe(GOOD)
        self.assertLess(c.delay,old)
        for _ in range(50):
            c.observe(GOOD)
        self.assertEqual(c.delay,0)

    def test_overheat_or_memory_danger_only_after_persistent_signal(self):
        for s in (replace(GOOD,ram=98),replace(GOOD,vram=99),replace(GOOD,heat=85)):
            c=Control()
            for _ in range(2):
                c.observe(s)
                self.assertFalse(c.emergency)
            c.observe(s)
            self.assertTrue(c.emergency)
            c.observe(GOOD)
            self.assertTrue(c.emergency)

    def test_heat_has_priority_even_when_gpu_idle_and_hysteresis(self):
        c=Control()
        c.observe(replace(GOOD,heat=74,gpu=5))
        c.observe(replace(GOOD,heat=77,gpu=5))
        self.assertEqual(c.reason,"reduzido_temperatura")
        self.assertEqual(c.min_margin,8)
        self.assertGreater(c.delay,.08)
        delay=c.delay
        for _ in range(6):
            c.observe(replace(GOOD,heat=76))
        self.assertEqual(c.delay,delay)
        for _ in range(4):
            c.observe(GOOD)
        self.assertLess(c.delay,delay)
        self.assertFalse(c.emergency)

    def test_fast_rise_preempts_utilization_without_triggering_stop(self):
        c=Control()
        c.observe(replace(GOOD,heat=69))
        c.observe(replace(GOOD,heat=73))
        self.assertEqual(c.thermal_samples,1)
        self.assertGreater(c.delay,0)
        self.assertFalse(c.emergency)

    def test_cold_gpu_does_not_cancel_pressure_from_memory(self):
        c=Control()
        for _ in range(6):
            c.observe(replace(GOOD,ram=91,gpu=100))
        self.assertGreater(c.delay,.08)
        self.assertFalse(c.emergency)
        for _ in range(24):
            c.observe(replace(GOOD,gpu=100))
        self.assertEqual(c.delay,.08)

    def test_device_thermal_limit_takes_precedence(self):
        c=Control()
        c.observe(replace(GOOD,heat=79,thermal_limit=76))
        self.assertTrue(c.emergency)

    def test_bad_sensors_dont_admit(self):
        for x in [None,replace(GOOD,gpu=-1),replace(GOOD,ram=float('nan')),
                  replace(GOOD,gpu=True),replace(GOOD,heat=0),replace(GOOD,ac=None)]:
            self.assertNotEqual(budget(x),'ok')

    def test_monitor_loss_escalates_only_after_grace(self):
        c=Control()
        for _ in range(4):
            c.observe(None)
            self.assertFalse(c.emergency)
        c.observe(GOOD)
        for _ in range(5):
            c.observe(None)
        self.assertTrue(c.emergency)

    def test_hardware_and_owner_first(self):
        for values in [dict(ac=False),dict(ram_mb=4096),dict(vram_mb=4096),dict(heat=77),
                       dict(cpu=90),dict(gpu=79),dict(ram=88),dict(vram=90)]:
            self.assertNotEqual(budget(replace(GOOD,**values)),'ok')
        self.assertEqual(budget(GOOD),'ok')

    def test_vram_reserves_existing_usage_and_system_margin(self):
        self.assertAlmostEqual(torch_budget(GOOD),.67)
        self.assertEqual(torch_budget(replace(GOOD,vram=90)),0)
        self.assertLessEqual(torch_budget(replace(GOOD,vram=0)),.80)

    def test_projection_not_device_label(self):
        self.assertEqual(eligible(HISTORY,GOOD),'ok')
        self.assertNotEqual(eligible(HISTORY,replace(GOOD,vram=24)),'ok')
        self.assertNotEqual(eligible(HISTORY,replace(GOOD,ram=72)),'ok')
        self.assertNotEqual(eligible({},GOOD),'ok')
        for case in [[dict(OK,seconds=220)],[OK]+[dict(OK,ok=False)]*3]:
            self.assertNotEqual(eligible({**HISTORY,g.FORMATS[1]:rollup(case)},GOOD),'ok')

    def test_last_thirty_with_failures(self):
        track=rollup([dict(OK,seconds=999)]+[OK]*29+[dict(OK,ok=False)])
        self.assertEqual([track['median_s'],track['p95_s'],track['images_per_hour']],[60,60,58])
        self.assertEqual(track['failures'],1)
        self.assertEqual(len(track['runs']),30)
        self.assertEqual(rollup([dict(OK,ok=False)])['images_per_hour'],0)

    def test_windows_job_cap_failure_is_not_reported_as_hard(self):
        bg=Background.__new__(Background)
        bg.current=None
        bg.hard=True
        bg.job=object()
        bg.lib=mock.Mock()
        bg.lib.SetInformationJobObject.return_value=0
        bg.set_cpu(20)
        self.assertFalse(bg.hard)
        bg.lib.SetInformationJobObject.assert_called_once()


class PilotTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root=Path(temp.name)
        (root/'model_index.json').write_text('{}')
        patches=[mock.patch.object(g,'ROOT',root/'profile'),mock.patch.dict(g.os.environ,MODEL_DIR=str(root)),
                 mock.patch.object(g.time,'sleep'),mock.patch.object(g,'Background'),mock.patch.object(g,'Sensors')]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        self.sensor=g.Sensors()
        self.sensor._background=None
        self.sensor.hardware={'gpu':'mock','driver':'driverX'}
        self.sensor.read.return_value=GOOD
        g.Background().hard=False
        self.motor=mock.Mock(return_value=PNG)
        self.quiet=contextlib.redirect_stdout(io.StringIO())
        self.quiet.__enter__()
        self.addCleanup(lambda:self.quiet.__exit__(None,None,None))

    def cmd(self,arg):
        return g.operate([arg],self.motor)

    def warm(self):
        self.cmd('--resume')
        self.cmd('--benchmark')

    def test_emergency_blocks_new_admission_until_explicit_resume(self):
        self.warm()
        self.cmd('--emergency')
        self.assertEqual(self.cmd('--ready'),20)
        self.assertEqual(g.state(),'stop_now')
        self.cmd('--resume')
        self.assertEqual(self.cmd('--ready'),0)

    def test_no_parallel_measurement_on_same_profile(self):
        self.warm()
        with g.exclusive():
            self.assertEqual(self.cmd('--ready'),21)
            with self.assertRaises(BlockingIOError):
                self.cmd('--benchmark')
            self.cmd('--pause')
        self.assertEqual(self.motor.call_count,3)
        self.assertEqual(self.cmd('--ready'),21)
        self.cmd('--resume')
        self.assertEqual(self.cmd('--ready'),0)

    def test_permission_and_pause_and_stop(self):
        self.assertEqual(self.cmd('--ready'),20)
        self.warm()
        self.assertEqual(self.cmd('--ready'),0)
        self.cmd('--pause')
        self.assertEqual(self.cmd('--ready'),21)
        self.cmd('--resume')
        self.assertEqual(self.cmd('--ready'),0)
        self.cmd('--stop')
        self.assertEqual(self.cmd('--ready'),20)
        self.assertEqual(self.motor.call_count,3)

    def test_profile_no_prompt_no_identity(self):
        self.warm()
        profile=g.read('profile.json')
        self.assertEqual(set(profile['formats']),set(g.FORMATS))
        self.assertEqual(len(profile['formats']),3)
        for key in ['prompt','token','account','png','blue cube','AGENT_']:
            self.assertNotIn(key,json.dumps(profile))
        self.assertEqual(self.cmd('--ready'),0)
        self.sensor.hardware['driver']='novo'
        self.assertNotEqual(self.cmd('--ready'),0)

    def test_local_summary_exposes_aggregate_not_private_state(self):
        with self.assertRaises(RuntimeError):
            self.cmd('--summary')
        self.warm()
        profile=g.read('profile.json')
        controller=Control()
        controller.observe(replace(GOOD,heat=80))
        g.record(profile,g.FORMATS[0],54,GOOD,controller,True,True)
        report=g.summary(g.read('profile.json'))
        sq=report['formats'][g.FORMATS[0]]
        self.assertEqual(sq['gpu_peak_c'],80)
        self.assertEqual(sq['min_margin_c'],5)
        self.assertEqual(sq['thermal_samples'],1)
        for key in ['driverX','fingerprint','prompt','AGENT_', 'runs', 'hardware']:
            self.assertNotIn(key,json.dumps(report))

    def test_calibration_invalidation(self):
        self.warm()
        p=g.read('profile.json')
        self.assertFalse(g.fresh(p,p['fingerprint'],p['calibrated']+31*86400))
        self.assertFalse(g.fresh(p,p['fingerprint'],p['calibrated']-10))
        (Path(g.os.environ['MODEL_DIR'])/'variant.safetensors').touch()
        self.assertNotEqual(self.cmd('--ready'),0)

    def test_no_contact_without_stable_headroom(self):
        self.warm()
        self.sensor.read.side_effect = [GOOD, replace(GOOD,gpu=93),GOOD]
        self.assertEqual(self.cmd('--ready'),21)
        self.assertEqual(self.motor.call_count,3)

    def test_unsupported_device_never_measures_model(self):
        self.sensor.read.return_value=None
        self.cmd('--resume')
        with self.assertRaises(RuntimeError):
            self.cmd('--benchmark')
        self.motor.assert_not_called()
        self.assertNotEqual(self.cmd('--ready'),0)

    def test_invalid_render_not_certified(self):
        self.motor.return_value=b"sem imagem"
        with self.assertRaises(RuntimeError):
            self.warm()
        self.assertNotEqual(self.cmd('--ready'),0)

    def test_accounting_of_denoising_steps(self):
        supervisor=g.Supervisor(self.sensor,g.Background(),GOOD)
        args={"latents":object()}
        self.assertIs(supervisor.step(None,1,1,args),args)
        supervisor.control.observe(replace(GOOD,cpu=90))
        supervisor.control.observe(replace(GOOD,cpu=90))
        torch=mock.Mock()
        with mock.patch.dict(sys.modules,torch=torch):
            self.assertIs(supervisor.step(None,2,2,args),args)
            torch.cuda.synchronize.assert_called_once()
            g.time.sleep.assert_called_with(supervisor.control.delay)
        supervisor.control.emergency=True
        with self.assertRaises(RuntimeError):
            supervisor.step(None,3,3,args)

    def test_trace_100_jobs_does_not_starve_after_spikes(self):
        self.warm()
        for i in range(100):
            profile=g.read('profile.json')
            self.assertEqual(eligible(profile['formats'],GOOD),'ok')
            ctrl=Control()
            ctrl.observe(GOOD)
            for usage in [85,92,87,67,68,70,64]:
                ctrl.observe(replace(GOOD,gpu=usage))
            self.assertFalse(ctrl.emergency)
            g.record(profile,g.FORMATS[i%3],30+i%5,GOOD,ctrl,True,False)
        self.assertTrue(all(len(t['runs'])==30 for t in g.read('profile.json')['formats'].values()))
