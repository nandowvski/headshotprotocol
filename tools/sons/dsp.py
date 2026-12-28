# Ferramentas de som da montagem (numpy + ffmpeg). Tudo em mono 48 kHz, float; estéreo = matriz [2, n].
import subprocess, functools, glob, os
import numpy as np
SR = 48000
ROOT = os.environ.get('SONS', '/tmp/sons')
ms = lambda t: int(round(t * SR / 1000))

@functools.lru_cache(maxsize=None)
def _load(p):
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-af', 'aformat=channel_layouts=mono', '-ar', str(SR), '-f', 'f32le', '-'], capture_output=True).stdout
    x = np.frombuffer(r, '<f4').astype(float)
    assert len(x) > 100, p
    return x
def find(pattern):
    g = sorted(glob.glob(f'{ROOT}/{pattern}', recursive=True)); assert g, pattern
    return g[0]
USED = set()
def L(pattern, a=0, b=None, rate=1.0, onset=False, fade=8):
    """Trecho de a até b (ms), com fades curtos. onset = começa no ataque. rate muda altura e duração."""
    p = find(pattern); USED.add(os.path.relpath(p, ROOT)); x = _load(p)[ms(a):None if b is None else ms(b)].copy()
    if onset:
        e = np.abs(x); i = int(np.argmax(e > 0.12 * e.max())); x = x[max(0, i - ms(1.2)):]
    x /= np.abs(x).max() + 1e-9
    n = min(ms(fade), len(x) // 3); x[-n:] *= np.linspace(1, 0, n) ** 2
    k = min(48, len(x) // 4); x[:k] *= np.linspace(0, 1, k)
    return speed(x, rate) if rate != 1 else x
def speed(x, rate):
    n = len(x); m = int(n / rate); X = np.fft.rfft(np.pad(x, (0, 256))); k = int((n + 256) / rate)
    Y = np.zeros(k // 2 + 1, complex); q = min(len(X), len(Y)); Y[:q] = X[:q]
    return np.fft.irfft(Y, k)[:m] * (k / (n + 256))
def eq(x, *bands):
    """bandas: ('hp', f), ('lp', f), ('lo', f, dB), ('hi', f, dB), ('pk', f, dB, largura em oitavas). Fase mínima: nada soa antes do ataque."""
    if x.ndim == 2: return np.stack([eq(c, *bands) for c in x])
    n = len(x); N = 1 << int(np.ceil(np.log2(n + 8192))); f = np.fft.rfftfreq(N, 1 / SR) + 1e-3; m = np.ones(len(f))
    for t, fc, *a in bands:
        r = f / fc
        if t == 'hp': m *= 1 / np.sqrt(1 + r ** -4)
        elif t == 'lp': m *= 1 / np.sqrt(1 + r ** 4)
        elif t == 'lo': g = 10 ** (a[0] / 20); m *= (1 + (g - 1) / (1 + r ** 2))
        elif t == 'hi': g = 10 ** (a[0] / 20); m *= (1 + (g - 1) * r ** 2 / (1 + r ** 2))
        elif t == 'pk': m *= 10 ** (a[0] / 20 * np.exp(-0.5 * (np.log2(r) / a[1]) ** 2))
    c = np.fft.irfft(np.log(np.maximum(m, 1e-5)), N); c[1:N // 2] *= 2; c[N // 2 + 1:] = 0
    return np.fft.irfft(np.fft.rfft(x, N) * np.exp(np.fft.rfft(c)), N)[:n]
def env(x, win=6):
    n = ms(win); y = np.sqrt(np.convolve(x ** 2, np.ones(n) / n, 'same')) + 1e-7
    return y
def comp(x, ratio=3, win=8, floor=-60):
    """Compressão para cima: levanta o que é baixo em relação ao pico, até o piso."""
    e = env(x, win); r = np.maximum(e / e.max(), 10 ** (floor / 20)); return x * r ** (1 / ratio - 1)
def sat(x, drive=2.5): return np.tanh(drive * x) / np.tanh(drive)
def norm(x, p=1.0): return x * p / (np.abs(x).max() + 1e-9)
def decay(x, t60):  # corte exponencial: -60 dB em t60 ms
    t = np.arange(x.shape[-1]) / SR * 1000; return x * 10 ** (-3 * t / t60)
def adsr(x, a=2, r=30):
    y = x.copy(); n = min(ms(a), y.shape[-1]); m = min(ms(r), y.shape[-1]); y[..., :n] *= np.linspace(0, 1, n); y[..., -m:] *= np.linspace(1, 0, m) ** 1.5; return y
def fit(x, dur): n = ms(dur); y = x[..., :n]; return np.pad(y, [(0, 0)] * (y.ndim - 1) + [(0, n - y.shape[-1])])
def db(g): return 10 ** (g / 20)
def mix(dur, *layers):
    """camadas: (som, dB, início em ms[, lado -1..1]). Com algum lado a saída é estéreo."""
    st = any(l[0].ndim == 2 or len(l) > 3 for l in layers); out = np.zeros((2, ms(dur)))
    for l in layers:
        x, g, at = l[0], db(l[1]), ms(l[2]); s = l[3] if len(l) > 3 else 0
        y = x if x.ndim == 2 else np.stack([x * np.cos((s + 1) * np.pi / 4), x * np.sin((s + 1) * np.pi / 4)]) * (1.414 if s == 0 else 1.2)
        n = min(y.shape[1], out.shape[1] - at)
        if n > 0: out[:, at:at + n] += y[:, :n] * g
    return out if st else out[0]
def boom(f0, f1, t, dur=None, bend=3.0):
    """Golpe grave: seno que desce de f0 para f1; t = ms até -60 dB."""
    n = ms(dur or t); k = np.arange(n) / SR; f = f1 + (f0 - f1) * np.exp(-k * 1000 / (t / bend / 3)); return np.sin(2 * np.pi * np.cumsum(f) / SR) * 10 ** (-3 * k * 1000 / t) * np.minimum(1, k / 0.0012)
rng = np.random.default_rng(7)
def noise(dur): return rng.standard_normal(ms(dur)) * 0.3
def space(x, size=1.0, bright=6000, wet=-10, dur=None, seed=1):
    """Galpão: primeiras reflexões + cauda de ruído, estéreo. Devolve seco + sala."""
    r = np.random.default_rng(seed); T = 1500 * size; n = ms(T); t = np.arange(n) / SR; dry = x if x.ndim == 2 else np.stack([x, x])
    out = []
    for c in range(2):
        ir = r.standard_normal(n) * 10 ** (-3 * t * 1000 / T) * np.minimum(1, t / (0.03 * size)); ir = eq(ir, ('lp', bright), ('hp', 160)); ir /= np.sqrt((ir ** 2).sum())
        for k in range(7): ir[ms((11 + 17 * k + r.uniform(-5, 5)) * size)] += 0.5 * 0.72 ** k * r.choice([-1, 1])
        m = dry.shape[1] + n; N = 1 << int(np.ceil(np.log2(m))); w = np.fft.irfft(np.fft.rfft(dry[c], N) * np.fft.rfft(ir, N), N)[:m]; out.append(w)
    w = np.stack(out); w[:, :dry.shape[1]] += dry / db(wet) if wet is not None else 0; w = w * db(wet) if wet is not None else w
    return fit(w, dur) if dur else w
def loud(x): # maior volume em 50 ms, como na referência
    y = x if x.ndim == 1 else x[0]; w = ms(50); c = np.concatenate([[0], np.cumsum(y ** 2)]); 
    if len(y) <= w: return np.sqrt((y ** 2).sum() / w)
    i = np.arange(0, len(y) - w, w // 4); return np.sqrt(((c[i + w] - c[i]) / w).max())
def fin(x, rms, peak=0.95, r=25):
    """Volume final: chega no rms pedido e segura o pico com uma curva macia."""
    x = adsr(x, 0.4, r); x = x - x.mean(axis=-1, keepdims=True); g = 1.0
    for _ in range(12):
        y = peak * np.tanh(x * g / peak); l = loud(y)
        if abs(l / rms - 1) < 0.01: break
        g = min(g * (rms / l) ** 1.15, 1e3)
    return y
