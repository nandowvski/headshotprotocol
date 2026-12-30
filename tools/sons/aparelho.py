"""Aparelho de ressurreição e choque do raio, feitos só por síntese. Uso: python3 -B aparelho.py ."""
import numpy as np
from cura import R, band, fade, level, mix, save
rng = np.random.default_rng(3)
def tone(hz, long, v, k=9.0, h=0.18):  # bipe de aparelho: ataque macio, corpo redondo e cauda curta
    t = np.arange(int(long * R)) / R; e = np.minimum(1, t / 0.004) * np.exp(-t * k); y = np.sin(2 * np.pi * hz * t) + h * np.sin(4 * np.pi * hz * t) + h * 0.5 * np.sin(6 * np.pi * hz * t); return fade((y * e * v)[:, None] * [1, 1], 0.001, 0.02)
def key(v=0.1): return fade(level(band(rng.normal(0, 1, (int(0.03 * R), 2)), 900, 4200), v, 0.01), 0.001, 0.02)
def crackle(long, first, last):  # estalos elétricos que vão rareando, com o zumbido de 60 Hz por baixo
    n = int(long * R); y = np.zeros((n, 2)); t = 0.0
    while t < long - 0.05:
        k = t / long; m = int(rng.uniform(0.002, 0.014) * R); s = band(rng.normal(0, 1, (m + 64, 2)), 1200, 9000)[:m]; i = int(t * R); y[i:i + m] += level(s, rng.uniform(0.3, 1) * (0.3 * (1 - k) + 0.03), 0.004) * np.exp(-np.arange(m) / m * 4)[:, None]; t += rng.exponential(first + (last - first) * k)
    s = np.arange(n) / R; buzz = np.sign(np.sin(2 * np.pi * 120 * s)) * np.sin(2 * np.pi * 60 * s) * np.exp(-s * 1.1) * 0.12; return y + band((buzz * (0.6 + 0.4 * np.sin(2 * np.pi * 13 * s)))[:, None] * [1, 1], 90, 3500)
if __name__ == '__main__':
    # liga: quatro teclas e a confirmação, como quem arma a bomba
    save('aparelho-liga.mp3', mix(1.1, *[(i * 0.14, key()) for i in range(4)], *[(i * 0.14 + 0.01, tone(f, 0.12, 0.14, 26)) for i, f in enumerate([880, 988, 880, 1175])], (0.62, tone(1319, 0.4, 0.17, 10))))
    save('aparelho-bipe.mp3', mix(0.5, (0.0, tone(1047, 0.45, 0.2, 13)), (0.0, tone(523, 0.45, 0.1, 9, 0.05))))
    save('choque.mp3', fade(crackle(5.0, 0.012, 0.16), 0.002, 0.8))
