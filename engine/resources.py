"""Política local do piloto. Não importa CUDA, não recebe pedidos nem credenciais."""
from dataclasses import dataclass, fields
import math

TARGET = 80
SIZES = ((768, 768), (1024, 576), (576, 1024))
VERSION = "sdxl-fp16/offload/25/e1"
PROFILE_DAYS = 30


@dataclass(frozen=True)
class Sample:
    cpu: float
    ram: float
    gpu: float
    vram: float
    heat: float
    ac: bool
    ram_mb: int
    vram_mb: int
    thermal_limit: int = 85

    def valid(self):
        return (all(type(x) in (float, int) and math.isfinite(x) and 0 <= x <= 100
                    for x in (self.cpu, self.ram, self.gpu, self.vram))
                and type(self.heat) in (float, int) and 0 < self.heat < 130
                and type(self.ac) is bool and 50 <= self.thermal_limit <= 85
                and self.ram_mb > 0 and self.vram_mb > 0)

    def peaks(self):
        return {f.name: getattr(self, f.name) for f in fields(self)
                if f.name in ('cpu', 'ram', 'gpu', 'vram', 'heat')}


class Control:
    """Ocupação total por recurso, não soma de porcentagens de recursos distintos."""
    def __init__(self):
        self.delay = 0.0
        self.hits = self.cool = self.critical = self.missing = 0
        self.gpu_busy = self.thermal_samples = 0
        self.last_heat = None
        self.min_margin = None
        self.peaks = {}
        self.samples = 0
        self.over = 0
        self.emergency = False
        self.reason = 'iniciando'
        self.cpu_cap = 20

    def observe(self, sample):
        if self.emergency:
            return
        if not sample or not sample.valid():
            self.missing += 1
            self.last_heat = None
            self.cool = 0
            self.delay = 0.65
            self.reason = 'sensor_indisponivel'
            self.emergency = self.missing >= 5
            return
        s = sample
        self.missing = 0
        self.samples += 1
        for key, value in s.peaks().items():
            self.peaks[key] = max(self.peaks.get(key, 0), value)
        usage = max(s.cpu, s.gpu, s.ram, s.vram)
        self.over += int(usage > TARGET)
        # O limite é uma política de piloto, não uma temperatura nominal de fabricante.
        danger = s.heat >= s.thermal_limit or s.ram >= 97 or s.vram >= 99
        self.critical = self.critical + 1 if danger else 0
        if self.critical >= 3 or s.heat >= s.thermal_limit + 3:
            self.emergency = True
            self.reason = 'protecao'
            return
        # A distância ao limite da placa tem prioridade. A ocupação de CUDA não
        # representa nem calor nem memória; não sufocar a CPU por esse sinal sozinho.
        margin = s.thermal_limit - s.heat
        self.min_margin = margin if self.min_margin is None else min(margin, self.min_margin)
        rising = self.last_heat is not None and s.heat - self.last_heat >= 3 and margin <= 12
        self.last_heat = s.heat
        thermal = margin <= 8 or rising
        self.thermal_samples += int(thermal)
        busy = max(s.cpu, s.ram, s.vram)
        self.hits = self.hits + 1 if busy > TARGET or not s.ac else 0
        self.gpu_busy = self.gpu_busy + 1 if s.gpu > TARGET else 0
        self.cool = self.cool + 1 if busy <= 72 and (s.gpu <= 72 or self.delay > 0.08) and s.ac and margin >= 11 and not rising else 0
        if thermal or danger:
            self.delay = min(0.65, self.delay + (0.20 if margin <= 4 or danger else 0.12))
            self.cpu_cap = max(5, self.cpu_cap - 5)
            self.reason = 'reduzido_temperatura' if thermal else 'reduzido_memoria'
        elif self.hits >= 2:
            self.delay = min(0.65, self.delay + 0.08)
            self.cpu_cap = max(5, self.cpu_cap - 5)
            self.reason = 'reduzido_sistema'
        else:
            # Uma GPU fria ainda precisa ceder tempo ao desktop, mas não cancelar
            # nem acumular atraso sem limite só porque o kernel está ocupado.
            floor = 0.08 if self.gpu_busy >= 2 else 0.0
            if self.cool >= 4:
                self.delay = max(floor, self.delay - 0.04)
                self.cpu_cap = min(40, self.cpu_cap + 5)
            self.delay = max(self.delay, floor)
            self.reason = 'margem_desktop' if floor and self.delay == floor else (
                'recuperando' if self.delay else 'normal')


def budget(s):
    """Admissão conservadora: espaço para o restante do sistema e um pedido por vez."""
    if not s or not s.valid():
        return 'sem_telemetria'
    if not s.ac:
        return 'aguardando_tomada'
    if s.heat >= s.thermal_limit - 10:
        return 'aguardando_resfriamento'
    if max(s.cpu, s.gpu) >= 75:
        return 'outra_carga'
    if s.ram >= 75 or s.vram >= 75 or s.ram_mb < 8192 or s.vram_mb < 6144:
        return 'sem_margem'
    return 'ok'


def rollup(items):
    # Não armazenar texto, resposta ou dados do cliente. Janela curta para ajustar estimativas.
    recent = items[-30:]
    seconds = sorted(i['seconds'] for i in recent if i['ok'])
    return {
        'runs': recent, 'completed': len(seconds), 'failures': len(recent) - len(seconds),
        'median_s': round((seconds[(len(seconds)-1)//2]+seconds[len(seconds)//2])/2, 2) if seconds else None,
        'p95_s': seconds[math.ceil(.95*len(seconds))-1] if seconds else None,
        'images_per_hour': round(3600*len(seconds)/max(1,sum(i['seconds'] for i in recent)), 2)
        if seconds else 0,
    }


def eligible(history, s):
    """Não anunciar uma máquina para um formato e depois pular os demais."""
    if budget(s) != 'ok':
        return budget(s)
    for w,h in SIZES:
        track = history.get(f'{w}x{h}', {})
        runs = track.get('runs', [])
        if not runs or not any(t['ok'] for t in runs):
            return 'perfil_incompleto'
        if not any(t['ok'] for t in runs[-3:]):
            return 'recalibrar'
        if not 0 < track['p95_s'] <= 210:
            return 'fora_do_prazo'
        for name in ['ram','vram']:
            # Prever a carga adicional observada, não somar duas vezes a base.
            extra = max(t['increase'][name] for t in runs if t['ok'])
            if getattr(s, name) + extra > TARGET:
                return 'sem_margem'
    return 'ok'


def torch_budget(s):
    return max(0.0, min(0.75, (TARGET-s.vram-3)/100))
