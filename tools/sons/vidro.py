"""Monta sons/vidro-1.mp3 e vidro-2.mp3 (janela quebrando), só com batidas de vidro CC0 do Kenney. Uso: python3 vidro.py PASTA_DO_KENNEY (impact-sounds e interface-sounds dentro dela)."""
import subprocess, sys, pathlib
import numpy as np
R = 44100; src = pathlib.Path(sys.argv[1]); out = pathlib.Path(__file__).resolve().parents[2] / 'sons'
def load(name, rate=1.0):
    f = next(src.rglob(name + '.*')); x = np.frombuffer(subprocess.run(['ffmpeg', '-v', 'error', '-i', str(f), '-f', 'f32le', '-ac', '1', '-ar', str(int(R / rate)), '-'], capture_output=True, check=True).stdout, np.float32).astype(float)
    i = int(np.argmax(np.abs(x) > np.abs(x).max() * 0.05)); x = x[i:].copy(); n = min(len(x), int(0.03 * R)); x[-n:] *= np.linspace(1, 0, n); return x / np.abs(x).max()
def band(x, lo, hi): f = np.fft.rfftfreq(len(x), 1 / R); return np.fft.irfft(np.fft.rfft(x) / (1 + (lo / np.maximum(f, 1)) ** 4) / (1 + (f / hi) ** 4), len(x))
for take in (1, 2):
    rng = np.random.default_rng(40 + take); y = np.zeros(int(2.1 * R))
    def put(at, x, g): i = int(at * R); m = min(len(x), len(y) - i); y[i:i + m] += x[:m] * g
    # a pancada: três batidas fortes quase juntas, uma mais grave para dar corpo
    for k, (at, rate, g) in enumerate([(0, 0.72, 0.75), (0.006, 1.0, 0.8), (0.022, 1.16, 0.5), (0.05, 0.88, 0.4)]): put(at, load(f'impactGlass_heavy_00{(k + take) % 5}', rate), g)
    # o vidro se abrindo: batidas médias que vão rareando
    for k in range(11): put(0.05 + 0.3 * (k / 11) ** 1.4 + rng.uniform(0, 0.025), load(f'impactGlass_medium_00{rng.integers(5)}', rng.uniform(0.95, 1.5)), 0.34 * np.exp(-k / 7) * rng.uniform(0.7, 1.1))
    # cacos no chão: muitos em 0,45 s, depois só um ou outro
    for k in range(38): put(0.28 + abs(rng.normal(0.22, 0.26)) + 0.012 * k * rng.random(), load(f'impactGlass_light_00{rng.integers(5)}', rng.uniform(1.1, 2.1)), 0.2 * rng.uniform(0.25, 1) * np.exp(-k / 40))
    for k in range(6): put(0.95 + rng.uniform(0, 0.75), load(f'glass_00{rng.integers(1, 7)}', rng.uniform(1.3, 1.9)), 0.05 * rng.uniform(0.4, 1))
    # o eco curto da rua cola as batidas umas nas outras
    room = rng.normal(0, 1, int(0.5 * R)) * np.exp(-np.arange(int(0.5 * R)) / (0.11 * R)); room = band(room, 300, 6500); m = len(y) + len(room); wet = np.fft.irfft(np.fft.rfft(y, m) * np.fft.rfft(room, m), m)[:len(y)]; y = y + wet * (0.16 * np.abs(y).max() / np.abs(wet).max())
    y = band(y, 150, 10500); y = np.tanh(y / 0.75) * 0.75; n = int(0.4 * R); y[-n:] *= np.cos(np.linspace(0, np.pi / 2, n)) ** 2
    y *= 0.72 / np.abs(y).max(); y[:24] *= np.linspace(0, 1, 24)
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '1', '-ar', str(R), '-i', '-', '-c:a', 'libmp3lame', '-b:a', '80k', str(out / f'vidro-{take}.mp3')], input=y.astype(np.float32).tobytes(), check=True)
    w = int(0.05 * R); print(take, 'rms por 50 ms, dB:', [round(20 * np.log10(np.sqrt((y[i:i + w] ** 2).mean()) + 1e-6)) for i in range(0, len(y) - w, w * 3)])
