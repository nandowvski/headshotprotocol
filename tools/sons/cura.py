"""Monta os sons de cura, chuva, trovão, fogo e bombas do Battle Royale, só com gravações CC0. Uso: python3 cura.py PASTA (origens em sons/CREDITOS.md)."""
import subprocess, sys, pathlib
import numpy as np
R = 44100; out = pathlib.Path(__file__).resolve().parents[2] / 'sons'; src = pathlib.Path(sys.argv[1]); rng = np.random.default_rng(7)
def load(name, speed=1.0):
    raw = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(src / name), '-f', 'f32le', '-ac', '2', '-ar', str(int(R / speed)), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, np.float32).reshape(-1, 2).astype(float)
def band(x, lo, hi):
    f = np.fft.rfftfreq(len(x), 1 / R)[:, None]; k = 1 / (1 + (lo / np.maximum(f, 1e-3)) ** 4) / (1 + (f / hi) ** 4); return np.fft.irfft(np.fft.rfft(x, axis=0) * k, len(x), axis=0)
def level(x, v, w=0.12):  # volume medido no trecho mais forte
    n = min(int(w * R), len(x) - 1); p = np.cumsum(np.r_[0, (x ** 2).mean(1)]); return x * v / np.sqrt(((p[n:] - p[:-n]) / n).max() + 1e-12)
def fade(x, a, b): n, m = int(a * R), int(b * R); x = x.copy(); x[:n] *= np.sin(np.linspace(0, np.pi / 2, n))[:, None] ** 2; x[-m:] *= np.cos(np.linspace(0, np.pi / 2, m))[:, None] ** 2; return x
def cut(x, a, b): return x[int(a * R):int(b * R)]
def trim(x, long=9.0): e = np.abs(x).max(1); i = max(0, int(np.argmax(e > e.max() * 0.06)) - int(0.008 * R)); return x[i:i + int(long * R)]
def mix(n, *parts):
    y = np.zeros((int(n * R), 2))
    for at, x in parts: i = int(at * R); m = min(len(x), len(y) - i); y[i:i + m] += x[:m]
    return y
def soft(x, top=0.8): return np.tanh(x / top) * top  # segura os picos sem estalar
def save(name, x, rate='96k'): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ac', '2', '-ar', str(R), '-i', '-', '-c:a', 'libmp3lame', '-b:a', rate, str(out / name)], input=soft(x).astype(np.float32).tobytes(), check=True)
def bit(name, v, long, speed=1.0, lo=110, hi=8500, pan=0.0): x = fade(level(band(trim(load(name, speed), long), lo, hi), v), 0.004, min(0.12, long / 3)); return x * np.array([1 - max(0, pan), 1 + min(0, pan)])
half = lambda n: np.sin(np.pi * np.arange(n) / n)[:, None]
if __name__ == '__main__':
    tear = lambda v=0.13, s=1.0: bit('cover-paper-tear-01.wav', v, 0.75, s, 200, 7500)
    wrap = lambda i, v=0.16, s=1.0, pan=0.0: bit(f'cloth{i}.wav', v, 0.95, s, 90, 7000, pan)
    # bandagem (3 s): rasga o pacote, desenrola, três voltas no braço, prende e aperta com a mão
    save('cura-bandagem.mp3', mix(3.0, (0.0, tear()), (0.55, wrap(3, 0.1)), (0.85, wrap(6, 0.15, 0.95, -0.2)), (1.35, wrap(1, 0.15, 1.05, 0.2)), (1.85, wrap(7, 0.14, 1.0, -0.15)), (2.3, bit('velcro3.wav', 0.11, 0.4, 1.0, 200, 7000)), (2.66, bit('cloth5.wav', 0.15, 0.3, 0.8, 70, 3500))))
    # bandagem avançada (5 s): zíper do estojo, pacote, voltas mais demoradas e a fita
    save('cura-avancada.mp3', mix(5.0, (0.0, bit('zipper.wav', 0.11, 0.8, 1.0, 200, 7500)), (0.75, tear()), (1.35, wrap(3, 0.11)), (1.75, wrap(6, 0.15, 0.95, -0.2)), (2.3, wrap(1, 0.15, 1.05, 0.2)), (2.85, wrap(7, 0.15, 0.96, -0.2)), (3.4, wrap(6, 0.13, 1.08, 0.15)), (3.95, bit('velcro1.wav', 0.11, 0.6, 1.0, 200, 7000)), (4.5, bit('cloth5.wav', 0.15, 0.35, 0.8, 70, 3500))))
    # kit médico (7 s): fecho da maleta, zíper, remédio, pacote, voltas do curativo, prende e fecha a maleta
    save('cura-kit.mp3', mix(7.0, (0.0, bit('clasp.mp3', 0.16, 0.22, 0.85, 200, 7500)), (0.22, bit('zipper.wav', 0.11, 1.0, 0.95, 180, 7500)), (1.2, bit('bottle-plastic-lid-unscrew-01.wav', 0.1, 0.8, 1.0, 200, 7500)), (2.0, bit('bottle-pills-shake-01.wav', 0.12, 0.27, 0.95, 200, 7000)), (2.32, bit('bottle-pills-shake-01.wav', 0.09, 0.27, 1.05, 200, 7000)), (2.75, tear()), (3.35, wrap(3, 0.11)), (3.7, wrap(6, 0.15, 0.95, -0.2)), (4.25, wrap(1, 0.15, 1.04, 0.2)), (4.8, wrap(7, 0.15, 0.97, -0.2)), (5.3, bit('velcro2.wav', 0.11, 0.6, 1.0, 200, 7000)), (5.85, bit('cloth5.wav', 0.15, 0.35, 0.8, 70, 3500)), (6.3, bit('zipper.wav', 0.09, 0.45, 1.25, 200, 7500)), (6.74, bit('clasp.mp3', 0.17, 0.22, 0.8, 200, 7500))))
    # energético (2 s): anel da lata, gás e três goles
    gas = fade(band(rng.normal(0, 1, (int(0.4 * R), 2)), 3200, 9500), 0.004, 0.33); save('cura-lata.mp3', mix(2.0, (0.0, bit('clasp.mp3', 0.15, 0.12, 1.5, 700, 9000)), (0.05, level(gas, 0.07)), *[(0.6 + i * 0.42, bit(f'drink{i + 1}.wav', 0.15, 0.4, 1.0, 80, 6000)) for i in range(3)]))
    # chuva: som contínuo, então a janela é de meio seno
    n = 10 * R; rain = lambda f, v, hi: level(band(load(f), 120, hi)[R:R + n], v, 1.0) * half(n)
    save('chuva.mp3', rain('rl3.ogg', 0.13, 9000)); save('chuva-forte.mp3', rain('rl2.ogg', 0.17, 8000))
    # trovões: perto é o estalo com o ronco por baixo; longe, só o ronco
    boom = level(band(load('thunder3.m4a', 0.9), 35, 900), 0.3, 0.3); crack = trim(load('strike.ogg', 0.95))
    save('trovao-perto.mp3', fade(mix(6.5, (0.0, level(band(crack, 60, 8000), 0.42)), (0.08, fade(cut(boom, 0, 6.3), 0.05, 2.5))), 0.002, 1.8)); save('trovao-longe.mp3', fade(cut(level(band(load('thunder3.m4a', 0.75), 35, 420), 0.3, 0.3), 0, 8.0), 0.25, 3.0))
    # árvore queimando: som contínuo
    f = trim(load('fire.wav'), 2.7); f = mix(8, *[(i * 2.2, fade(f, 0.4, 0.4)) for i in range(4)]); save('fogo.mp3', level(band(f, 90, 8000), 0.16, 0.5) * half(len(f)))
    # bomba da zona vermelha: assobio que desce de tom e a explosão, mais grave e mais longa que a da granada
    t = np.arange(int(2.0 * R)) / R; hz = 1500 - 1050 * (t / 2.0) ** 1.5; w = np.sin(2 * np.pi * np.cumsum(hz) / R) + 0.35 * np.sin(4 * np.pi * np.cumsum(hz) / R); air = band(rng.normal(0, 1, (len(t), 2)), 500, 2600)
    save('bomba-queda.mp3', fade((0.055 * w[:, None] + 0.03 * air) * ((t / 2.0) ** 1.6)[:, None], 0.05, 0.03))
    save('bomba.mp3', fade(mix(4.0, (0.0, level(band(trim(load('explosion_distant_320788_0.ogg', 0.8)), 28, 1500), 0.5)), (0.0, fade(level(band(trim(load('expl.ogg', 0.6)), 50, 6000), 0.45), 0.001, 0.4)), (0.03, level(band(trim(load('explosion_distant_324277_0.ogg', 0.7)), 28, 700), 0.35))), 0.001, 1.6))
