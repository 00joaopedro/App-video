"""Leitura local. Somente consultas de hardware: sem alteração de energia ou clock."""
import ctypes
import os
import platform
import sys

from resources import Sample


class Sensors:
    def __init__(self):
        import psutil
        self.ps = psutil
        self._background = None
        self.ps.cpu_percent(None)
        self.hardware = dict(os=platform.system(), cpu_threads=psutil.cpu_count(),
                             ram_mb=psutil.virtual_memory().total >> 20, gpu='sem suporte')
        self.gpu = None
        try:
            import pynvml as nv
            nv.nvmlInit()
            # Não estimar memória de uma GPU e executar em outra.
            if nv.nvmlDeviceGetCount() != 1 or os.getenv("CUDA_VISIBLE_DEVICES", "0") != "0":
                raise ValueError("perfil exige uma GPU NVIDIA visível")
            dev = nv.nvmlDeviceGetHandleByIndex(0)
            self.nv, self.gpu = nv, dev
            self.hardware.update(gpu=str(nv.nvmlDeviceGetName(dev)), driver=str(nv.nvmlSystemGetDriverVersion()),
                                 vram_mb=nv.nvmlDeviceGetMemoryInfo(dev).total >> 20)
            self.threshold = 85
            try:
                self.threshold = min(85, nv.nvmlDeviceGetTemperatureThreshold(
                    dev, nv.NVML_TEMPERATURE_THRESHOLD_SLOWDOWN)-3)
            except nv.NVMLError:
                pass
            try:
                low,high=nv.nvmlDeviceGetPowerManagementLimitConstraints(dev)
                self.hardware.update(power_min_w=low/1000, power_max_w=high/1000,
                                     power_limit_w=nv.nvmlDeviceGetEnforcedPowerLimit(dev)/1000)
            except nv.NVMLError:
                self.hardware['power_limit_w'] = None
        except (ImportError, RuntimeError, ValueError, OSError):
            self.gpu = None
        except Exception:
            # NVML pode existir sem driver ou sem permissão no notebook.
            self.gpu = None

    def read(self):
        try:
            if self.gpu is None:
                return None
            ps, nv, dev = self.ps, self.nv, self.gpu
            power = ps.sensors_battery()
            mem = nv.nvmlDeviceGetMemoryInfo(dev)
            ram = ps.virtual_memory()
            return Sample(ps.cpu_percent(interval=0.10), ram.percent, nv.nvmlDeviceGetUtilizationRates(dev).gpu,
                          100*mem.used/mem.total, nv.nvmlDeviceGetTemperature(dev, nv.NVML_TEMPERATURE_GPU),
                          True if power is None else bool(power.power_plugged),
                          ram.total >> 20, mem.total >> 20, self.threshold)
        except Exception:
            return None


class Background:
    """O Job Object abrange somente este processo do motor. Não alterar o restante do PC."""
    def __init__(self):
        import psutil
        self.proc = psutil.Process()
        self.hard = False
        self.current = None
        if sys.platform == 'win32':
            self.proc.nice(psutil.BELOW_NORMAL_PRIORITY_CLASS)
            self.lib = ctypes.WinDLL('kernel32', use_last_error=True)
            handle = ctypes.c_void_p
            self.lib.CreateJobObjectW.argtypes = [handle, ctypes.c_wchar_p]
            self.lib.CreateJobObjectW.restype = handle
            self.lib.AssignProcessToJobObject.argtypes = [handle, handle]
            self.lib.SetInformationJobObject.argtypes = [handle, ctypes.c_int, handle, ctypes.c_uint32]
            self.lib.GetCurrentProcess.restype = handle
            self.job = self.lib.CreateJobObjectW(None, None)
            self.hard = bool(self.job and self.lib.AssignProcessToJobObject(self.job, self.lib.GetCurrentProcess()))
        else:
            self.proc.nice(max(10, self.proc.nice()))
        self.set_cpu(20)

    def set_cpu(self, percent):
        if self.current == percent:
            return
        if self.hard:
            # CPU rate control info = 15; ENABLE | HARD_CAP. 10000 = 100% do processador.
            args = (ctypes.c_uint32*2)(1 | 4, percent * 100)
            if not self.lib.SetInformationJobObject(self.job,15,ctypes.byref(args),ctypes.sizeof(args)):
                self.hard = False
        self.current = percent
