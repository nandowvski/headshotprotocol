# Fala "Collateral shot": sai num arquivo próprio (sons/voz-colateral.mp3), porque a folha efeitos.mp3 só se refaz com todas as gravações.
# Uso: python colateral.py fala.wav (gerada por vozes.py). Mesmo tratamento do narrador em montar.py (função grave).
import sys, os, subprocess, numpy as np
import dsp; from dsp import *
dsp.ROOT = os.path.dirname(os.path.abspath(sys.argv[1])); HERE = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
x = L(os.path.basename(sys.argv[1]), rate=.81); x = norm(sat(eq(comp(x, 1.7, 25, -28), ('hp', 55), ('lo', 150, 5), ('pk', 320, -2, .7), ('pk', 2600, 5, 1), ('hi', 7000, 2)), 1.6)); T = len(x) / SR * 1000 + 420
y = fin(mix(T, (x, 0, 0), (eq(space(x, .7, 3200, None, T, seed=9).mean(0), ('hp', 200)) * .5, -13, 12)), .3, .9, 120) * .73 # as falas da folha chegam ao jogo nesta altura
subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', '128k', f'{HERE}/sons/voz-colateral.mp3'], input=y.astype('<f4').tobytes(), check=True)
print(f'{len(y) / SR:.2f} s, volume {loud(y):.3f}')
