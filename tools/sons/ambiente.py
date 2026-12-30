"""Monta o vento de ambiente, a ilha (vento e pássaros) e a turbina do avião. Uso: python3 ambiente.py PASTA_BLANKET PASTA_SCI_FI
PASTA_BLANKET: https://github.com/rafaelmardojai/blanket, data/resources/sounds. PASTA_SCI_FI: Sci-fi Sounds, de Kenney. Só gravações CC0.
Cada arquivo sai com a janela de meio seno: o jogo toca duas cópias defasadas em meia volta, e a emenda não aparece."""
import subprocess, sys, pathlib
import numpy as np
R = 44100; out = pathlib.Path(__file__).resolve().parents[2] / 'sons'; rnd = np.random.default_rng(7)
def load(path):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-f', 'f32le', '-ac', '2', '-ar', str(R), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(float)
def band(x, lo, hi):  # filtro suave pela transformada
    f = np.fft.rfftfreq(len(x), 1 / R)[:, None]; k = 1 / (1 + (lo / np.maximum(f, 1e-3)) ** 4) / (1 + (f / hi) ** 4); return np.fft.irfft(np.fft.rfft(x, axis=0) * k, len(x), axis=0)
def stretch(x, n, fade=2.0):  # repete com emenda longa até n amostras, trocando os lados a cada volta
    m = int(fade * R); y = np.zeros((n + len(x) + m, 2)); at = 0; turn = 0
    while at < n:
        c = x[:, ::-1] if turn % 2 else x; w = np.ones(len(c)); r = np.sin(np.linspace(0, np.pi / 2, m)); w[:m] = r; w[-m:] = r[::-1]; y[at:at + len(c)] += c * w[:, None]; at += len(c) - m; turn += 1
    return y[:n]
rms = lambda x: np.sqrt(np.mean(x ** 2)); level = lambda x, v: x * v / rms(x)
def save(name, x, v, rate='80k'):
    x = level(x, v); x = np.tanh(x * 1.0); x = x * np.sin(np.pi * np.arange(len(x)) / len(x))[:, None]
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(R), '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, str(out / name)], input=x.astype(np.float32).tobytes(), check=True)
blanket, scifi = map(pathlib.Path, sys.argv[1:3])
wind = level(band(load(blanket / 'wind.ogg'), 70, 5200), 0.08); birds = band(load(blanket / 'birds.ogg')[20 * R:70 * R], 900, 9000); birds = level(birds, 0.02)
save('vento.mp3', stretch(wind, 26 * R), 0.075)
save('ilha.mp3', stretch(wind, 44 * R) + stretch(birds, 44 * R), 0.075)
n = 12 * R; t = np.arange(n) / R; low = stretch(level(band(load(scifi / 'spaceEngineLow_001.ogg'), 35, 900), 0.1), n, 1.0)
roar = np.cumsum(rnd.standard_normal((n, 2)), axis=0); roar = level(band(roar - roar.mean(0), 60, 700), 0.11); hiss = level(band(rnd.standard_normal((n, 2)), 700, 5200), 0.045)
drift = np.interp(t, np.linspace(0, 12, 40), rnd.standard_normal(40)); whine = np.zeros((n, 2))  # pás da turbina: notas agudas que oscilam bem pouco
for f, g in [(1180, 0.35), (2360, 1), (2391, 0.7), (3540, 0.45), (4720, 0.2)]:
    ph = 2 * np.pi * np.cumsum(f * (1 + 0.0012 * drift)) / R
    for c in range(2): whine[:, c] += g * np.sin(ph + rnd.random() * 6.28 + 0.4 * np.sin(2 * np.pi * (0.11 + 0.05 * c) * t))
save('turbina.mp3', low + roar + hiss + level(whine, 0.02) + level(band(rnd.standard_normal((n, 2)), 2100, 2700), 0.02), 0.16, '96k')
