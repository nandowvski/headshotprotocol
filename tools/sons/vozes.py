# Voz do narrador, feita por computador: modelo "John" do Piper, treinado só com gravações de domínio público do LibriVox.
# Uso: python vozes.py modelo.onnx pasta (com o pacote piper-tts instalado). montar.py deixa a voz grave e com peso.
import sys, os, wave, numpy as np
from piper_tts import PiperVoice, SynthesisConfig
SAY = {'headshot': ('Headshot!', 1.15), 'first': ('First blood!', 1.15), '2': ('Double kill!', 1.15), '3': ('Triple kill!', 1.15), '4': ('[[kwˈɑdrə kˈɪl]]', 1.2), '5': ('[[pˈɛntɐ kˈɪl]]', 1.3),
       '6': ('[[hˈɛksə kˈɪl]]', 1.3), '7': ('[[hˈɛptə kˈɪl]]', 1.3), '8': ('[[ˈɑktə kˈɪl]]', 1.2), '9': ('Monster kill!', 1.15), 'colateral': ('Collateral shot!', 1.15), 'ace': ('[[ˈeɪːs]]', 1.5)}
P = PiperVoice.load(sys.argv[1]); os.makedirs(sys.argv[2], exist_ok=True)
for k, (w, s) in SAY.items():
    for take in range(5):
        x = np.concatenate([c.audio_float_array for c in P.synthesize(w, SynthesisConfig(length_scale=s, noise_scale=.4, noise_w_scale=.4))]); e = np.abs(x) / np.abs(x).max(); i = np.where(e > .02)[0]
        x = x[max(0, i[0] - 600):i[-1] + 1500]
        with wave.open(f'{sys.argv[2]}/{k}.{take}.wav', 'wb') as f: f.setnchannels(1); f.setsampwidth(2); f.setframerate(P.config.sample_rate); f.writeframes((x / abs(x).max() * 32000).astype('<i2').tobytes())
