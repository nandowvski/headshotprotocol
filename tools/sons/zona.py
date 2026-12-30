"""Monta os sons da zona do Battle Royale, só com gravações CC0. Uso: python3 zona.py PASTA
PASTA tem foghorn2.m4a, foghorn3.m4a, thunder3.m4a, explosion_distant_320788_1.ogg, furnace.wav e wind.ogg; as origens estão em sons/CREDITOS.md."""
import subprocess, sys, pathlib
import numpy as np
R = 44100; out = pathlib.Path(__file__).resolve().parents[2] / 'sons'; src = pathlib.Path(sys.argv[1])
def load(name, speed=1.0):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(src / name), '-f', 'f32le', '-ac', '2', '-ar', str(int(R / speed)), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(float)
def band(x, lo, hi):
    f = np.fft.rfftfreq(len(x), 1 / R)[:, None]; k = 1 / (1 + (lo / np.maximum(f, 1e-3)) ** 4) / (1 + (f / hi) ** 4); return np.fft.irfft(np.fft.rfft(x, axis=0) * k, len(x), axis=0)
def level(x, v):  # volume medido no trecho mais forte de 0,2 s
    n = int(0.2 * R); p = np.cumsum(np.r_[0, (x ** 2).mean(1)]); return x * v / np.sqrt(((p[n:] - p[:-n]) / n).max())
def fade(x, a, b): n, m = int(a * R), int(b * R); x = x.copy(); x[:n] *= np.sin(np.linspace(0, np.pi / 2, n))[:, None] ** 2; x[-m:] *= np.cos(np.linspace(0, np.pi / 2, m))[:, None] ** 2; return x
def cut(x, a, b): return x[int(a * R):int(b * R)]
def mix(n, *parts):
    y = np.zeros((int(n * R), 2))
    for at, x in parts: i = int(at * R); m = min(len(x), len(y) - i); y[i:i + m] += x[:m]
    return y
def save(name, x, rate='96k'): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(R), '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, str(out / name)], input=x.astype(np.float32).tobytes(), check=True)
far = lambda x, hi: level(band(x, 45, hi), 1.0)
one, two, storm = far(load('foghorn2.m4a'), 900), far(load('foghorn3.m4a', 0.94), 800), far(load('thunder3.m4a', 0.85), 420)
# começou a fechar: dois toques longos de buzina de nevoeiro, ao longe, com um trovão surdo por baixo
save('zona-fecha.mp3', fade(mix(5.4, (0, fade(cut(one, 0.3, 3.9), 0.06, 1.2) * 0.2), (2.15, fade(cut(two, 0.35, 3.6), 0.08, 1.4) * 0.17), (0, storm * 0.07)), 0.02, 1.0))
# aviso e lembrete: um toque só, mais curto e abafado
save('zona-aviso.mp3', fade(cut(level(band(one, 45, 520), 0.16), 0.3, 2.3), 0.08, 1.1))
# fora da zona: uma batida surda, como um coração
hit = level(band(load('explosion_distant_320788_1.ogg'), 40, 260), 0.22); i = int(np.argmax(np.abs(hit).max(1))); hit = fade(hit[max(0, i - int(0.03 * R)):][:int(0.45 * R)], 0.02, 0.35)
save('zona-fora.mp3', mix(0.8, (0, hit), (0.24, hit * 0.6)))
# parede da zona: vento grave e o ronco de um ventilador grande; janela de meio seno, como os outros sons contínuos
n = 10 * R; air = level(band(load('wind.ogg', 0.7), 50, 700), 0.1)[2 * R:2 * R + n]; fan = level(band(load('furnace.wav', 0.6), 45, 380), 0.08)[5 * R:5 * R + n]
save('zona-parede.mp3', (air + fan) * np.sin(np.pi * np.arange(n) / n)[:, None], '80k')
