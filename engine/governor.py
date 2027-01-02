"""Perfil particular por instalação. Trabalho de calibração nunca passa pela fila."""
from contextlib import contextmanager
import hashlib
import json
import os
import sys
import tempfile
import threading
import time
from pathlib import Path

from resources import Control, SIZES, VERSION, PROFILE_DAYS, budget, eligible, rollup, torch_budget
from telemetry import Background, Sensors

ROOT = Path(os.environ.get("AGENT_STATE", Path.home() / ".image-pilot"))
FORMATS = [f"{w}x{h}" for w,h in SIZES]


def write(name, value):
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    temp = None
    try:
        with tempfile.NamedTemporaryFile(mode="w", dir=ROOT, delete=False, encoding="utf-8") as out:
            temp = Path(out.name)
            json.dump(value, out, ensure_ascii=False, allow_nan=False, indent=2)
        os.replace(temp, ROOT / name)
    finally:
        if temp:
            temp.unlink(missing_ok=True)


def read(name):
    try:
        obj = json.loads((ROOT / name).read_text(encoding="utf-8"))
        if isinstance(obj, dict):
            return obj
    except (OSError, ValueError):
        pass
    return {}


def state():
    return read("mode.json").get("mode", "stopped")


def report(reason, **details):
    write("status.json", dict(state=reason, time=int(time.time()), **details))


def signature(hw):
    root = Path(os.environ["MODEL_DIR"])
    index = root / 'model_index.json'
    if not root.is_absolute() or not index.is_file():
        raise ValueError("MODELO_LOCAL")
    # Mudança nos pesos, driver ou código requer nova medição; nenhum caminho no perfil.
    files = [index, *sorted(root.rglob("*.safetensors")), Path(__file__).with_name("render.py")]
    info = [(p.name,p.stat().st_size,p.stat().st_mtime_ns) for p in files]
    return hashlib.sha256(json.dumps([VERSION, hw, str(root), info], sort_keys=True).encode()).hexdigest()


def fresh(profile, fingerprint, now):
    return (profile.get('fingerprint') == fingerprint and profile.get("version") == VERSION
            and 0 <= now - profile.get("calibrated",0) <= PROFILE_DAYS*86400)


def record(profile, shape, duration, before, policy, success, hard):
    track = profile['formats'].get(shape, {})
    item = dict(seconds=max(0.01,round(duration,2)), ok=success, samples=policy.samples,
                peaks=policy.peaks, cpu_hard_cap=hard, over_target=policy.over,
                thermal_samples=policy.thermal_samples, min_margin_c=policy.min_margin,
                increase={n:max(0,policy.peaks.get(n,0)-getattr(before,n)) for n in ['ram','vram']})
    profile['formats'][shape] = rollup([*track.get('runs', []),item])
    write('profile.json',profile)


def summary(profile):
    # Apenas medições técnicas locais. Nunca exportar perfil bruto, nome da placa,
    # caminho, fingerprint, horários, tokens ou conteúdo do pedido.
    tables = {}
    for fmt in FORMATS:
        values = profile.get('formats', {}).get(fmt, {}).get('runs', [])[-30:]
        stats = rollup(values)
        margins = [v['min_margin_c'] for v in values if v.get('min_margin_c') is not None]
        tables[fmt] = dict(
            measured=len(values), completed=stats['completed'], failures=stats['failures'],
            median_s=stats['median_s'], p95_s=stats['p95_s'], images_per_hour=stats['images_per_hour'],
            gpu_peak_c=max((v['peaks']['heat'] for v in values if 'heat' in v.get('peaks',{})), default=None),
            min_margin_c=min(margins, default=None),
            thermal_samples=sum(v.get('thermal_samples',0) for v in values),
            sampled=sum(v.get('samples',0) for v in values),
            missing_cap=sum(not v.get('cpu_hard_cap') for v in values),
            over_target=sum(v.get('over_target',0) for v in values))
    return dict(scope='Janela local por formato, inclui calibração e não comprova entregas.',
                version=VERSION, formats=tables)


def admission(sensors, profile):
    if state() != 'running':
        return state()
    if not fresh(profile,signature(sensors.hardware),time.time()):
        return 'calibracao_necessaria'
    # Recuperação estável, sem ligar e desligar a cada leitura.
    for _ in range(3):
        time.sleep(0.35)
        reason = eligible(profile['formats'], sensors.read())
        if reason != 'ok':
            return reason
    return 'ok' if state() == 'running' else 'pausado'


class Supervisor:
    def __init__(self, sensors, bg, start):
        self.control = Control()
        self.control.observe(start)
        self.sensors, self.bg = sensors, bg
        self.stop = threading.Event()
        self.thread = threading.Thread(target=self.watch, daemon=True)
        self.latest = time.monotonic()
        self.begun = self.latest

    def watch(self):
        while not self.stop.wait(1):
            sample = self.sensors.read()
            if self.stop.is_set():
                return
            self.control.observe(sample)
            self.latest = time.monotonic()
            c = self.control
            self.bg.set_cpu(c.cpu_cap)
            try:
                report(c.reason, delay_ms=int(c.delay*1000), cpu_limit=c.cpu_cap if self.bg.hard else None,
                       current=sample.peaks() if sample and sample.valid() else None,
                       margin_c=sample.thermal_limit-sample.heat if sample and sample.valid() else None)
            except OSError:
                c.emergency = True
            if c.emergency or state() == "stop_now" or self.latest - self.begun > 245:
                # Pode haver uma chamada CUDA longa sem callback. Somente o motor isolado.
                # Não voltar a disputar pedidos em ciclo após uma falha de proteção.
                try:
                    write('mode.json', {'mode': 'stop_now'})
                finally:
                    os._exit(75)

    def step(self, pipe, step_index, timestep, callback_kwargs):
        if self.control.emergency or time.monotonic() - self.latest > 8:
            raise RuntimeError("telemetria")
        delay = self.control.delay
        if delay > 0:
            # Dar passagem ao desktop sem descartar latentes nem alterar o pedido.
            import torch
            torch.cuda.synchronize()
            time.sleep(delay)
        return callback_kwargs


def measure(job, sensors, profile, render, calibration=False):
    shape = f"{job['width']}x{job['height']}"
    if shape not in FORMATS:
        raise ValueError("dimensões")
    time.sleep(.35)
    before = sensors.read()
    reason = budget(before) if calibration else eligible(profile['formats'],before)
    # Pausar fecha a admissão e drena uma tarefa já atribuída. Não recusar por escolha.
    allowed = ('running',) if calibration else ('running','drain','stopped')
    if reason != 'ok' or state() not in allowed:
        report(reason if reason != 'ok' else state())
        raise RuntimeError("não disponível")
    bg = sensors._background
    if bg is None:
        bg = sensors._background = Background()
    bg.set_cpu(20)
    guard = Supervisor(sensors,bg,before)
    report('carregando', cpu_limit=bg.current if bg.hard else None)
    started = time.monotonic()
    ok = False
    guard.thread.start()
    try:
        payload = render(job, guard.step, torch_budget(before))
        elapsed = time.monotonic() - started
        ok = (payload.startswith(b'\x89PNG\r\n\x1a\n') and len(payload)<=4194304
              and not guard.control.emergency and elapsed < 245
              and time.monotonic()-guard.latest < 8 and state() != 'stop_now')
        if not ok:
            raise RuntimeError("motor")
        return payload
    finally:
        guard.stop.set()
        guard.thread.join(timeout=2)
        record(profile,shape,time.monotonic()-started,before,guard.control,ok,bg.hard)
        report('entrega_local' if ok else 'motor_indisponivel', peaks=guard.control.peaks)


@contextmanager
def exclusive():
    # Uma calibração ou um motor por perfil, inclusive entre processos.
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (ROOT / 'execution.lock').open('a+b') as handle:
        try:
            if sys.platform == 'win32':
                import msvcrt
                handle.seek(0)
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError as error:
            raise BlockingIOError('perfil ocupado') from error
        yield  # Fechar o descritor libera o bloqueio, inclusive após interrupção.


def operate(args, render):
    if args not in ([], ['--ready'], ['--benchmark']):
        return command(args, render)
    try:
        with exclusive():
            return command(args, render)
    except BlockingIOError:
        if args == ['--ready']:
            return 21
        raise


def command(args, render):
    if args in (['--pause'], ['--resume'], ['--stop'], ['--emergency']):
        mode = {'--pause':'drain', '--resume':'running','--stop':'stopped','--emergency':'stop_now'}[args[0]]
        write('mode.json',{'mode': mode})
        print(mode)
        return
    if args == ['--summary']:
        profile = read('profile.json')
        if profile.get('version') != VERSION or not profile.get('calibrated'):
            raise RuntimeError('calibração incompleta ou versão antiga')
        print(json.dumps(summary(profile), indent=2, ensure_ascii=False))
        return
    if args == ['--status']:
        print(json.dumps(dict(mode=state(),last=read('status.json'),profile=read('profile.json')),indent=2))
        return
    if args == ['--ready'] and state() != 'running':
        return 20 if state() in ('stop_now','stopped') else 21
    sensors = Sensors()
    if args == ['--diagnose']:
        time.sleep(.5)
        sample = sensors.read()
        print(json.dumps(dict(device=sensors.hardware, current=sample.peaks() if sample else None,
                              admission=budget(sample),
                              thermal_limit_c=sample.thermal_limit if sample and sample.valid() else None,
                              margin_c=sample.thermal_limit-sample.heat if sample and sample.valid() else None),ensure_ascii=False, indent=2))
        return
    profile = read('profile.json')
    fingerprint = signature(sensors.hardware)
    if args == ['--ready']:
        reason = admission(sensors, profile)
        report(reason)
        return 0 if reason == 'ok' else 21
    if args == ['--benchmark']:
        if state() != 'running':
            raise RuntimeError("exige autorização local")
        if not fresh(profile, fingerprint,time.time()):
            profile = dict(version=VERSION, fingerprint=fingerprint,
                           device=sensors.hardware, formats={}, calibrated=0)
        # Perfis só se tornam válidos após os três formatos. Interrupção invalida o conjunto.
        profile['calibrated'] = 0
        write('profile.json',profile)
        for width,height in SIZES:
            # Sem conteúdo do usuário. Nenhuma entrega ou reserva de créditos.
            measure(dict(prompt="a blue cube on white paper",width=width,height=height),
                    sensors,profile,render,True)
            # O offload cria ciclos entre módulos. Não medir pesos residuais como carga do dono.
            import gc
            gc.collect()
            if 'torch' in sys.modules:
                sys.modules['torch'].cuda.empty_cache()
        profile['calibrated'] = int(time.time())
        write('profile.json',profile)
        print('Medição concluída. Consulte --status; o perfil não garante aprovação.')
        return
    if args or not fresh(profile,fingerprint,time.time()):
        raise RuntimeError("perfil")
    data = json.loads(sys.stdin.buffer.read(16384))
    return measure(data,sensors,profile,render)
