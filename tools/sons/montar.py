# Monta os sons do jogo a partir de gravações reais (CC0). Uso: SONS=pasta SINT=pasta python3 tools/sons/montar.py
# Gera sons/efeitos.mp3 (mono), sons/cauda.mp3 (estéreo) e src/gravacoes.js (onde fica cada som).
import os, re, sys, json, subprocess, glob, hashlib
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dsp import *
import dsp
HERE = os.path.abspath(os.path.dirname(__file__) + '/../..'); SINT = os.environ.get('SINT', '/tmp/sint')
OUT = {}
DRY = re.compile(r'^(equip|ads|scope|pick|drop|pin|throw|denied|buy|dry|step|jump|ui(Tick|Open|Close|Resume|Pause))|\.(start|magout|magin|bolt|end|open|close|passa)$') # mexer em arma, passo e botão não têm ronco
def add(name, *variants, rms=None, peak=0.95, r=25):
    if DRY.search(name) and name[:5] not in ('round', 'alert'): variants = [eq(v, ('hp', 95), ('hp', 95)) for v in variants]
    OUT[name] = [fin(v, rms, peak, r) if rms else norm(v, peak) for v in variants]
def syn(name, v=0):
    c = [np.fromfile(f, '<f4').astype(float) for f in sorted(glob.glob(f'{SINT}/{name}.{v}.[01].f32'))]; return c[0] if len(c) == 1 else np.stack(c)
G = 'sidekick-sounds/gun/'; KI = 'k/kenney_impact-sounds/Audio/'; UI = 'k/kenney_interface-sounds/Audio/'; MW = 'oga-10/100-cc0-metal-and-wood-sfx/*/'; SW = 'sidekick-sounds/sword/'
TOWEL = 'oga-12/40-wet*/*/*/wet_towel_on_body-%02d.flac'; CLANG = 'oga-11/33*/*/cast iron clangs - Marker #%d.wav'
WET = 'oga-8/fleshy*/*/Wet Break %d.wav'; DEEP = 'oga-8/deep*/*/Deep Break %d.wav'; CRUNCH = 'oga-12/5-break*/*/*/impactcrunch%02d.mp3.flac'; SPLAT = 'oga-12/**/impactsplat%02d.mp3.flac'
E1, E2, E3, E4, E8 = ['oga-9/explosions-4/**/explosion1_0.ogg', 'oga-9/explosions-4/**/explosion2.ogg', 'oga-9/explosions-4/**/explosion3.ogg', 'oga-9/explosions-4/**/explosions4.ogg', 'oga-9/explosion-8/explosion_1.wav']
CANNON, CHUNK, MUFF, FAR = 'oga-9/cannon-fire/*.ogg', 'oga-11/chunky*/*.mp3', 'oga-11/muffled*/*.wav', 'oga-11/*/explosion_somewhere_far.mp3'
MECH, CAVE, RUMBLE, DOOR = 'oga-8/mech*/*.wav', 'oga-9/cave-in/*.ogg', 'oga-9/rumble-fx/rumble.wav', 'oga-9/iron-door/*.ogg'
DULL, BASIC, DIST = 'oga-6/**/dull_explosion.wav', 'oga-8/basic*/explosion_0.mp3', 'oga-8/basic*/explosion_distant_0.mp3'
AR, GR, R1, R2, HG, SC = 'oga-9/gun-reload-sounds/assault*.wav', 'oga-9/gun-reload-sounds/gunreload1.wav', 'oga-9/2-gun*/*/gun_reload.1.ogg', 'oga-9/2-gun*/*/gun_reload.2.ogg', 'oga-9/handgun*/reload.wav', 'oga-9/gun-reload-sounds/shotguncock*.wav'
CL1, CL2, BULLET, RACK, CHAMBER = 'oga-9/gun-reload-sound-effects/clipload1.wav', 'oga-9/gun-reload-sound-effects/clipload2.wav', 'oga-9/gun-reload-sound-effects/singlebullet1.wav', 'oga-9/shotgun*/**/Rack.mp3', 'oga-9/shotgun*/**/Shell in*.mp3'
CLOTH = 'oga-9/fabric-rustling/**/*.*'

# ---------- Tiros ----------
# near = tomada de perto (o estalo), mid = tomada a alguns metros (o ar e o eco do lugar).
GUNS = {
 'ak47':    dict(n='automatic/ak-47', dur=520, hold=300, rate=.94, sub=(150, 48, 190, -3), eq=[('pk', 900, 3, .9), ('pk', 2600, 3, .8), ('lp', 13000)], act=90, room=1.0, rms=.36),
 'm4':      dict(n='rifle/ar-15', dur=420, hold=230, rate=1.05, sub=(170, 62, 130, -7), eq=[('pk', 1800, 4, .8), ('hi', 5000, 3)], act=70, room=.85, rms=.27),
 'parafal': dict(n='rifle/springfield-1917-3006', dur=640, hold=380, rate=.95, sub=(130, 40, 260, -2), eq=[('pk', 500, 3, 1), ('pk', 2200, 4, .8), ('lo', 90, -4)], act=110, room=1.2, rms=.39),
 'awp':     dict(n='rifle/mosin-nagant', dur=1100, hold=620, rate=.8, sub=(125, 38, 420, -3), eq=[('lo', 110, -4), ('pk', 1500, 6, 1.1), ('pk', 380, 3, .8)], act=0, room=1.9, rms=.46, more='rifle/tikka'),
 'galil':   dict(n='rifle/sks', dur=460, hold=260, rate=.98, sub=(160, 55, 160, -5), eq=[('pk', 1200, 4, .7), ('lp', 12000)], act=80, room=.95, rms=.33),
 'sg553':   dict(n='rifle/savage-10-300blk', dur=470, hold=270, rate=1.06, sub=(140, 52, 170, -5), eq=[('pk', 3200, 4, .7), ('pk', 400, 3, .8)], act=75, room=1.0, rms=.33),
 'aug':     dict(n='rifle/model-1894', dur=400, hold=210, rate=1.12, sub=(180, 70, 120, -8), eq=[('pk', 1500, 3, .8), ('pk', 700, -3, .6)], act=65, room=.8, rms=.27),
 'mac10':   dict(n='automatic/carl-gustav-m45', dur=300, hold=140, rate=1.12, sub=(190, 80, 90, -8), eq=[('pk', 1000, 5, .7), ('lp', 9000)], act=48, room=.7, rms=.24),
 'mp8':     dict(n='automatic/ppsh', dur=280, hold=120, rate=1.18, sub=(210, 95, 75, -10), eq=[('pk', 3600, 5, .7), ('hp', 180)], act=42, room=.65, rms=.21),
 'scout':   dict(n='rifle/tikka', dur=800, hold=430, rate=1.02, sub=(130, 42, 300, -3), eq=[('pk', 2600, 5, .8), ('lo', 110, -5)], act=0, room=1.5, rms=.38),
 'glock':   dict(n='pistol/walther-ppq', dur=300, hold=130, rate=1.06, sub=(200, 90, 80, -8), eq=[('pk', 2000, 4, .8)], act=55, room=.65, rms=.23),
 'fiveseven': dict(n='pistol/ruger-mark-iii', dur=290, hold=120, rate=.92, sub=(220, 105, 70, -8), eq=[('pk', 3400, 4, .7), ('pk', 700, 3, .6)], act=50, room=.65, rms=.23),
 'r9':      dict(n='pistol/bersa', dur=300, hold=140, rate=.96, sub=(180, 80, 95, -7), eq=[('pk', 1300, 5, .7), ('lp', 11000)], act=58, room=.7, rms=.22),
 'deagle':  dict(n='pistol/1911-45', dur=620, hold=340, rate=.84, sub=(140, 42, 260, -1), eq=[('pk', 700, 4, .8), ('pk', 2400, 4, .8)], act=85, room=1.2, rms=.38, more='rifle/marlin-336'),
 'python':  dict(n='revolver/smith-wesson-642', dur=620, hold=360, rate=.9, sub=(125, 45, 240, -4), eq=[('lo', 110, -3), ('pk', 450, 4, .8), ('pk', 1800, 3, .7), ('hi', 6000, -3)], act=0, room=1.25, rms=.42, more='rifle/arisaka'),
}
def takes(n, kind): g = sorted(glob.glob(f'{dsp.ROOT}/{G}{n}-{kind}-shot*.flac')); return [os.path.relpath(p, dsp.ROOT) for p in g]
for i, (id, g) in enumerate(GUNS.items()):
    dur = g['dur']; dry = []
    near = takes(g['n'], 'near')
    mid = takes(g['n'], 'mid')
    extra = takes(g['more'], 'near') if g.get('more') else []
    for v in range(3):
        a = L(near[v % len(near)], onset=True, rate=g['rate'] * (1, 1.025, .975)[v])
        a = fit(a, dur); body = decay(comp(a, 2.6, 7, -46), g['hold'] * 2.1)
        # a segunda tomada, meio milissegundo depois, engrossa o estalo sem virar eco
        b = fit(L((extra or near)[(v + 1) % len(extra or near)], onset=True, rate=g['rate'] * .82), dur); b = decay(comp(b, 2.2, 9, -40), g['hold'] * 1.7)
        blast = decay(eq(noise(dur), ('hp', 120), ('lp', 2600)) * np.minimum(1, np.arange(ms(dur)) / 60), g['hold'] * 1.25) # gás que sai do cano: o corpo que o microfone de perto perde
        layers = [(norm(a), 0, 0), (norm(body), -3, 0), (norm(b), -7, .5), (norm(blast), -11, 1), (boom(*g['sub'][:3]), g['sub'][3], .4)]
        if mid: m = fit(L(mid[v % len(mid)], onset=True, rate=g['rate']), dur); layers.append((norm(decay(comp(m, 2.4, 10, -44), g['hold'] * 2)), -6, 2))
        if g['act']: layers.append((norm(eq(L(AR, 1195, 1420, rate=1.25 + .03 * i, onset=True), ('hp', 900))), -23, g['act']))
        x = eq(comp(mix(dur, *layers), 1.55, 14, -34), ('hp', 38), *g['eq']); dry.append(adsr(sat(norm(x), 3.2), .3, 90))
    add(f'shot.{id}', *dry, rms=g['rms'], peak=.96, r=60)
    # cauda: duas tomadas de longe, uma em cada ouvido, e o eco de um lugar grande
    T = 900 + 950 * g['room']; src = mid or near
    if g['n'] == 'pistol/walther-ppq' and len(src) < 2: src = src * 2
    ear = [norm(eq(fit(L(src[k % len(src)], onset=True, rate=g['rate'] * (.97, .93)[k]), T), ('hp', 90), ('lp', 7000))) for k in (0, 1)]
    wide = np.stack([decay(comp(e, 3.2, 25, -52), T * .75) for e in ear]); wide[:, :ms(14)] *= np.linspace(0, 1, ms(14)) ** 2
    room = space(np.stack([norm(eq(e[:ms(260)], ('lp', 4200))) for e in ear]), .55 + .6 * g['room'], 4200 - 900 * g['room'], None, T, seed=i + 3); room = norm(room)
    low = eq(space(boom(95, 38, 260), .8 * g['room'] + .4, 400, None, T, seed=40 + i), ('lp', 260))
    t = mix(T, (norm(wide), -2, 0), (room, 0, 0), (norm(low), -5, 0)); t = adsr(t, 6, 260)
    add(f'tail.{id}', t, rms={'awp': .19, 'scout': .165}.get(id, .145), peak=.6, r=200)

# ---------- Mecânica das armas ----------
# USP com silenciador: baque abafado e curto, com o ferrolho batendo. Nada de chiado sustentado: era ele que parecia um "psiu".
HUSH = 'oga-11/hollywood*/silencer.wav'; dry, tails = [], []
for v, r in enumerate((1.12, 1.16, 1.08)):
    puff = decay(eq(L(HUSH, onset=True, rate=r), ('lp', 3000), ('hp', 90)), 170)
    snap = decay(eq(L(takes('pistol/walther-ppq', 'near')[v % 2], onset=True, rate=.95 * r), ('lp', 2100)), 90)
    slide = eq(L(AR, 1195, 1330, rate=1.35 * r, onset=True), ('hp', 700), ('lp', 5200))
    x = eq(mix(210, (norm(puff), 0, 0), (norm(snap), -3, 0), (boom(170, 70, 90), -5, .4), (norm(slide), -17, 34)), ('hp', 55), ('pk', 1300, 2, .8), ('lp', 6500)); dry.append(adsr(sat(norm(x), 1.6), .3, 60))
add('shot.usp', *dry, rms=.17, peak=.72, r=50)
t = space(eq(mix(420, (norm(decay(L(HUSH, onset=True, rate=1.1), 200)), 0, 0)), ('lp', 2000)), .45, 1900, None, 800, seed=21); add('tail.usp', adsr(t, 6, 260), rms=.075, peak=.4, r=200)

def rumble(k, dur=300): return eq(L(CLOTH, 700 + 1130 * k, 700 + 1130 * k + dur, fade=90), ('hp', 180)) # a gravação do tecido é quase só ronco grave: serve de corpo, nunca de farfalhar
def cloth(k, dur=300): # roupa de verdade, sem grave e baixinha: acompanha o clique, não aparece sozinha
    a, b = [L('oga-11/footsteps-leather*/**/step_cloth%d.ogg' % (1 + (k + j) % 4), rate=.95 + .03 * (k % 5) - .12 * j, fade=60) for j in (0, 1)]
    return .45 * norm(adsr(eq(mix(dur, (a, 0, 0), (b, -4, dur * .3)), ('hp', 320), ('pk', 2600, 7, 1), ('lp', 7000)), 12, 70))
OUTS = [(AR, 262, 620), (GR, 140, 480), (R2, 138, 480), (HG, 600, 880), (R1, 202, 500), (HG, 104, 400)]
INS = [(AR, 1040, 1190), (R2, 1004, 1300), (R1, 522, 860), (CL1, 78, 250), (HG, 1042, 1180), (CL2, 70, 210)]
BOLTS = [(AR, 1195, 1500), (GR, 1282, 1580), (SC, 44, 470), (HG, 1178, 1500), (R2, 1100, 1330), (RACK, 630, 1130), (CHAMBER, 1075, 1500)]
KINDS = {'ak47': (0, 0, 2, .9), 'm4': (2, 1, 0, 1.08), 'parafal': (1, 2, 1, .84), 'awp': (0, 1, 2, .8), 'galil': (4, 0, 1, 1), 'sg553': (1, 1, 0, .96), 'aug': (3, 4, 4, 1.05), 'mac10': (5, 3, 2, 1.14), 'mp8': (2, 4, 0, 1.24), 'scout': (3, 0, 2, 1.06),
         'glock': (5, 4, 3, 1.12), 'usp': (3, 3, 4, 1.02), 'fiveseven': (5, 5, 3, 1.22), 'r9': (2, 3, 4, 1.16), 'deagle': (3, 1, 3, .86), 'python': (1, 4, 1, .95)}
heavy = lambda k, rate=1: norm(L(MW + 'metal_hit_0%d.ogg' % k, onset=True, rate=rate, b=160))
thud = lambda k, rate=1: norm(L(KI + 'impactSoft_medium_00%d.ogg' % k, onset=True, rate=rate))
for n, (id, (o, i, b, r)) in enumerate(KINDS.items()):
    hand = id in ('glock', 'usp', 'fiveseven', 'r9', 'deagle', 'python'); w = -4 if hand else 0
    add(f'{id}.start', mix(360, ((cloth(n % 12)), -2, 0), (norm(L(UI + 'click_00%d.ogg' % (1 + n % 5), rate=.8)), -9, 60), (thud(n % 5), -8, 40)), rms=.1, peak=.35)
    p, s, e = OUTS[o]; q = L(p, s, e, rate=r)
    add(f'{id}.magout', mix(380, (q, 0, 0), (heavy(1 + n % 3, .8 * r), -11 + w, 6), ((cloth((n + 5) % 12)), -14, 30)), rms=.165, peak=.6)
    p, s, e = INS[i]; q = L(p, s, e, rate=r)
    add(f'{id}.magin', mix(380, (q, 0, 0), (thud((n + 2) % 5, 1.1 * r), -4 + w, 2), (heavy(1 + (n + 1) % 3, .72 * r), -10 + w, 3), (norm(L(CL2, 70, 210, rate=r)), -13, 45)), rms=.21, peak=.72)
    p, s, e = BOLTS[b]; q = L(p, s, e, rate=r); q2 = L(BOLTS[(b + 1) % 5][0], *BOLTS[(b + 1) % 5][1:], rate=r)
    add(f'{id}.bolt', mix(460, (q, -1, 0), (q2, -4, 150 / r), (heavy(1 + (n + 2) % 3, .8 * r), -8 + w, 152 / r)), rms=.215, peak=.8)
    add(f'{id}.end', mix(340, ((cloth((n + 8) % 12, 260)), -3, 0), (thud(n % 5, .9), -6, 30), (norm(L(CL1, 78, 200, rate=r)), -13, 40)), rms=.09, peak=.3)
add('python.magout', mix(720, (L(GR, 140, 480, rate=.95), 0, 0), *[(norm(L(MW + 'metal_falling_02.ogg', 110, 330, rate=1 + .07 * k)), -8 - k, 230 + 55 * k) for k in range(5)], ((cloth(3)), -14, 0)), rms=.15, peak=.55)
for id, r in (('awp', .82), ('scout', 1.05)):
    add(f'{id}.open', *[mix(420, (L(SC, 44, 215, rate=r * v), 0, 0), (L(RACK, 630, 900, rate=.75 * r * v), -9, 95), (heavy(1, .8 * r), -9, 100)) for v in (1, 1.03)], rms=.17, peak=.7)
    add(f'{id}.close', *[mix(420, (L(SC, 214, 460, rate=r * v), 0, 40), (L(R1, 522, 800, rate=r), -6, 0), (heavy(3, .7 * r), -7, 48)) for v in (1, .97)], rms=.2, peak=.75)
add('dry', *[mix(130, (L(BULLET, 126, 260, rate=r), 0, 0), (norm(L(UI + 'click_002.ogg', rate=.7 * r)), -8, 2)) for r in (.8, .86, .75)], rms=.075, peak=.6)
add('casing', *[mix(520, (norm(eq(L(MW + f, a, b, rate=r), ('hp', 1500))), 0, 0), (norm(L(KI + 'impactMetal_light_00%d.ogg' % k, rate=1.9)), -9, 95), (norm(L(KI + 'impactMetal_light_00%d.ogg' % ((k + 1) % 5), rate=2.1)), -15, 170)) for k, (f, a, b, r) in enumerate([('metal_falling_02.ogg', 112, 420, 1), ('keys_05.ogg', 160, 400, .9), ('misc_12.ogg', 5, 260, 1.1), ('metal_falling_01.ogg', 100, 230, 1.1), ('keys_04.ogg', 50, 300, .85)])], rms=.07, peak=.45)
# Puxar a arma: o mesmo ferrolho do clique do menu (o que o Nando aprovou), uma mão firme e um pouco de roupa.
def draw(r, dur, first=-5, low=-9, cut=9000): return mix(dur, (eq(L(R2, 1004, 1330, rate=r), ('lp', cut)), 0, 50), (thud(4, 1.1 * r), low, 48), (eq(L(R2, 1100, 1250, rate=.9 * r), ('lp', 4000)), first - 8, 0), (cloth(2, dur - 60), -13, 0))
add('equip.rifle', *[draw(r, 460) for r in (.97, 1, 1.03)], rms=.105, peak=.48)
add('equip.pistol', *[draw(r, 340, low=-13) for r in (1.2, 1.24, 1.17)], rms=.08, peak=.4)
add('equip.python', *[draw(r, 400, low=-8, cut=6000) for r in (1.05, 1.09)], rms=.09, peak=.42)
add('equip.sniper', *[mix(640, (draw(r, 480, low=-6, cut=7500), 0, 0), (eq(L(SC, 214, 470, rate=.9 * r), ('lp', 6500)), -5, 330)) for r in (.84, .87)], rms=.115, peak=.5)
add('equip.smg', *[draw(r, 400, low=-11) for r in (1.1, 1.14)], rms=.095, peak=.45)
add('ads.in', *[mix(220, ((cloth(k, 180)), 0, 0), (norm(L(UI + 'click_004.ogg', rate=.7)), -10, 70)) for k in (2, 6, 9)], rms=.042, peak=.2); add('ads.out', *[mix(200, ((cloth(k, 170)), 0, 0)) for k in (4, 10)], rms=.032, peak=.16)
add('scope.in', *[mix(300, (norm(L(UI + 'switch_00%d.ogg' % k, rate=.8)), 0, 0), ((cloth(k, 220)), -7, 0), (norm(L(CL2, 70, 210, rate=1.2)), -9, 60)) for k in (2, 5)], rms=.085, peak=.36)
add('scope.out', *[mix(240, (norm(L(UI + 'switch_00%d.ogg' % k, rate=.95)), 0, 0), ((cloth(k, 180)), -7, 0)) for k in (3, 6)], rms=.05, peak=.28)
add('drop', *[mix(360, ((cloth(k, 300)), 0, 0), (thud(k % 5), -4, 30), (L(HG, 104, 300), -10, 40)) for k in (1, 5, 9)], rms=.1, peak=.4)
add('pick', *[mix(420, ((cloth(k, 280)), -4, 0), (L(R1, 522, 860, rate=1 + .05 * j), 0, 70), (thud(j), -4, 72)) for j, k in enumerate((2, 7, 11))], rms=.13, peak=.52)
for name, body, r, rms in (('heavy', 'impactPlate_heavy', .85, .19), ('rifle', 'impactPlate_medium', 1, .17), ('smg', 'impactPlate_medium', 1.2, .15), ('light', 'impactPlate_light', 1.3, .12), ('bomb', 'impactPlate_heavy', .7, .2)):
    add(f'fall.{name}', *[mix(700, (norm(L(KI + f'{body}_00{k}.ogg', rate=r)), 0, 0), (norm(L(KI + f'impactWood_heavy_00{k}.ogg', rate=r)), -5, 0), (heavy(1 + k, r), -8, 4), (norm(L(KI + f'{body}_00{k + 1}.ogg', rate=r * 1.12)), -9, 170 / r), (norm(L(MW + 'tools_0%d.ogg' % (2 + k), rate=r)), -16, 60)) for k in range(3)], rms=rms, peak=.62)

# ---------- Passos ----------
STEP = {'concrete': ('footstep_concrete', 'oga-11/different*/*/stone01.ogg', [('pk', 2400, 5, .8), ('pk', 180, 2, .7)]), 'wood': ('footstep_wood', 'oga-11/different*/*/wood0%d.ogg', [('pk', 420, 5, .8), ('pk', 1900, 4, .8)]),
        'metal': ('footstep_concrete', None, [('pk', 1700, 4, .7)]), 'sand': ('footstep_snow', 'oga-11/different*/*/gravel.ogg', [('pk', 3000, 4, 1)])}
GRIT = 'oga-11/footsteps-leather*/**/step_lth%d.ogg'
def foot(s, k, r):
    base, real, tone = STEP[s]; q = [(norm(L(KI + f'{base}_00{k % 5}.ogg', rate=r)), 0, 0), (norm(eq(L(GRIT % (1, 2, 33, 4)[k % 4], rate=r * 1.05), ('hp', 350))), -3, 4)]
    if s == 'concrete': q += [(norm(L(real, 42, 280, rate=r * (1 + .03 * (k % 3)))), -4, 1), (norm(eq(L('oga-11/different*/*/gravel.ogg', 40 + 95 * (k % 4), 170 + 95 * (k % 4), rate=1.2), ('hp', 1500))), -14, 25)]
    if s == 'wood': q += [(norm(L(real % (1 + k % 3), rate=r)), -2, 1), (norm(L(KI + f'impactPlank_medium_00{k % 5}.ogg', b=150, rate=r)), -8, 2)]
    if s == 'metal': q += [(norm(L(KI + f'impactPlate_light_00{k % 5}.ogg', rate=r * .95, b=240)), -2, 1), (norm(L(MW + 'metal_sheet_0%d.ogg' % (5 if k % 2 else 3), b=240, rate=r * 1.2)), -9, 3)]
    if s == 'sand': q += [(norm(L(real, 40 + 95 * (k % 4), 190 + 95 * (k % 4), rate=r)), -3, 5), (norm(L(KI + f'footstep_grass_00{k % 5}.ogg', rate=r)), -6, 0)]
    return decay(eq(comp(mix(300, *q), 1.6, 8, -36), ('hp', 70), *tone), 620)
for s in STEP:
    for j, f in enumerate('LR'): add(f'step.{s}.{f}', *[foot(s, k * 2 + j, (.97, 1.03)[j] * (1 + .02 * (k - 1))) for k in range(4)], rms=.165, peak=.6)
    add(f'jump.{s}', *[mix(320, ((cloth(k * 3 + 1, 260)), -4, 0), (norm(foot(s, k + 1, 1.1)), -1, 0)) for k in range(3)], rms=.085, peak=.34)
    add(f'land.{s}', *[mix(460, (norm(foot(s, k, .82)), 0, 0), (norm(foot(s, k + 3, .9)), -4, 28), (thud(k, .7), 0, 0), (norm(L(KI + f'impactSoft_heavy_00{k}.ogg')), -3, 0), ((cloth(k * 2, 300)), -11, 20)) for k in range(3)], rms=.29, peak=.75)

# ---------- Impactos de bala, faca, granada quicando ----------
ric = lambda k: eq(L(SW + 'flyby/crossbow-bolt-passby-%d.flac' % (1 + k % 3), 0, 330, rate=1.5), ('hp', 1200))
hits = {'concrete': lambda k: [(norm(L(KI + f'impactMining_00{k}.ogg', rate=1.5, b=330)), -2, 0), (norm(L(MW + 'hammer_0%d.ogg' % (1 + k), rate=.9, b=130)), -7, 0), (norm(eq(L('oga-11/different*/*/gravel.ogg', 170, 600, rate=1.3), ('hp', 1800))), -7, 25)],
        'metal': lambda k: [(norm(L(CLANG % (1, 24, 14, 21)[k], rate=1.15, b=430)), 0, 0), (norm(L(KI + f'impactMetal_medium_00{k}.ogg')), -4, 0), (norm(ric(k)), -14, 20)],
        'wood': lambda k: [(norm(L(MW + 'wood_hit_0%d.ogg' % (1 + k), onset=True, b=300)), 0, 0), (norm(L(MW + 'wood_cracking_0%d.ogg' % (1 + k), onset=True, b=300, rate=1.2)), -7, 8), (norm(L(KI + f'impactWood_heavy_00{k}.ogg')), -3, 0)],
        'sand': lambda k: [(norm(L(KI + f'footstep_snow_00{k}.ogg', rate=.8)), 0, 0), (norm(L(KI + f'impactSoft_heavy_00{k}.ogg', rate=1.3, b=200)), -2, 0), (norm(L('oga-11/different*/*/gravel.ogg', 170, 480)), -6, 15)],
        'glass': lambda k: [(norm(L(KI + f'impactGlass_medium_00{k}.ogg', rate=1.2)), 0, 0), (norm(L(UI + 'glass_00%d.ogg' % (1 + k))), -9, 30), (norm(syn('impact.glass', k)), -4, 0)]}
for s, f in hits.items():
    crack = norm(eq(noise(60), ('hp', 2500)) * 10 ** (-np.arange(ms(60)) / ms(14)))
    add(f'impact.{s}', *[mix(480, (crack, -8, 0), *f(k)) for k in range(4)], rms=.17, peak=.66)
    add(f'bounce.{s}', *[mix(600 if s == 'metal' else 400, (norm(L(KI + f'impactPlate_light_00{k}.ogg', rate=1.25)), -14 if s == 'sand' else 0, 0), (norm(L(KI + f'impactMetal_light_00{k}.ogg', rate=.9)), -18 if s == 'sand' else -5, 0), (f(k)[0][0], 0, 0)) for k in range(4)], rms={'metal': .2, 'sand': .085}.get(s, .185), peak=.62)
    blade = lambda k: norm(eq(L(SW + 'clash/%s-katana-%d.flac' % (('seax', 'sabre', 'axe')[k], k + 1)), ('hp', 900)))
    add(f'knife.{s}', *[mix(420, (blade(k), {'metal': 0, 'concrete': -3, 'glass': -5}.get(s, -9), 0), (f(k)[0][0], -2, 2), (f(k)[1][0], -5, 2)) for k in range(3)], rms=.145, peak=.58)
flesh = lambda k: norm(L(TOWEL % (1 + 4 * k), onset=True, b=330))
add('stab', *[mix(340, (flesh(k), 0, 0), (norm(L(f'oga-3/squish*/squish_0{1 + k}*.mp3', onset=True, b=260)), -4, 8), (thud(k), 0, 0)) for k in range(4)], rms=.17, peak=.7)
add('stab.heavy', *[mix(460, (flesh(k + 4), 0, 0), (norm(L(WET % (2 + k), onset=True, b=300)), -3, 10), (norm(L(KI + f'impactPunch_heavy_00{k}.ogg')), -1, 0), (boom(120, 45, 180), -3, 0)) for k in range(3)], rms=.26, peak=.8)
# Faca cortando o ar: golpes reais de lâmina, sem o ronco do microfone nem chiado agudo. O pico cai junto com o acerto.
cut = lambda f, r, top=3200: norm(eq(L(SW + f'chop/{f}.flac', 0, 260, rate=r, fade=70), ('hp', 210), ('hp', 210), ('lp', top)))
air = lambda n, r, a, top: norm(adsr(eq(L(f'oga/150*/*/01_combat_melee/knife_slice{n}_48*', a, 460, rate=r, fade=120), ('hp', 260), ('lp', top), ('lp', top)), 60, 90)) # o ar que a lâmina empurra
add('swing.quick', *[mix(340, (cut(f, r), 0, 30), (cut(g, r * .8, 1800), -7, 24), (air(n, 1.1, 90, 2600), -11, 0)) for f, g, r, n in (('katana-swing-1', 'spear-swing-3', .82, ''), ('katana-swing-2', 'spear-swing-1', .76, '2'), ('katana-swing-4', 'spear-swing-4', .8, ''))], rms=.12, peak=.46, r=90)
add('swing.heavy', *[mix(620, (cut(f, r), 0, 120), (cut(g, .56, 1500), -4, 150), (air(n, .8, 60, 2000), -9, 40)) for f, g, r, n in (('sabre-swing-2', 'katana-swing-1', .78, ''), ('sabre-swing-3', 'katana-swing-3', .74, '2'), ('sabre-swing-4', 'katana-swing-2', .8, ''))], rms=.15, peak=.56, r=140)
add('throw', *[mix(460, ((cloth(k * 2, 380)), -2, 0), (norm(syn('throw', k)), 0, 0)) for k in range(3)], rms=.14, peak=.5)
add('pin', *[mix(560, (L(SC, 44, 200, rate=1.5 + .06 * k), -2, 0), (norm(eq(L(MW + 'keys_0%d.ogg' % (4 + k), 50, 330), ('hp', 1500))), -5, 110), (norm(L(MW + 'metal_spring_02.ogg', 0, 300, rate=1.1)), -9, 190)) for k in range(3)], rms=.085, peak=.5)
for w, r in (('he', .9), ('flash', 1.15), ('smoke', 1.02)): add(f'equip.{w}', *[mix(400, ((cloth(k + 2, 340)), -3, 0), (norm(L(KI + f'impactMetal_light_00{k}.ogg', rate=r)), -8, 110), (thud(k, r), -5, 100)) for k in range(2)], rms=.085, peak=.4)
steel = lambda f, a, b, r=1: norm(eq(L(SW + f, a, b, rate=r), ('hp', 700)))
add('equip.m9', *[mix(520, ((cloth(k, 300)), -9, 0), (steel('shing/dagger-draw-fast-%d.flac' % (1 + k), 60, 300), 0, 40), (steel('shing/sabre-draw-fast-3.flac', 230, 640, 1.2), -13, 80)) for k in range(2)], rms=.1, peak=.42)
# Karambit: leve, sem nada raspando. Um saque curto de lâmina fina, o aço cantando baixinho e o anel dando um toque a cada volta.
def ting(fs, dur, t60): t = np.arange(ms(dur)) / SR; return norm(decay(sum(np.sin(2 * np.pi * f * t + i) * .7 ** i for i, f in enumerate(fs)), t60))
add('equip.karambit', *[mix(760, ((cloth(k, 200)), -15, 0), (norm(adsr(eq(L('oga/150*/*/01_combat_melee/draw_knife%d_48*' % (1, 3)[k], onset=True, b=170, rate=1.3), ('hp', 1500), ('lp', 7500)), 2, 90)), -7, 20), (ting((3150 + 90 * k, 5230, 7940), 520, 420), -5, 40),
    *[(ting((4100 + 260 * j, 6900), 90, 80), -13 - 2 * j, 150 + 125 * j) for j in range(3)], (norm(L(MW + 'metal_hit_02.ogg', b=70, rate=1.7)), -14, 560)) for k in range(2)], rms=.055, peak=.36, r=120)
add('equip.butterfly', *[mix(1120, (norm(syn('equip.butterfly', k)), 0, 0), *[(norm(L(MW + 'metal_hit_02.ogg', b=130, rate=1.2 + .1 * j)), -10 - j % 2, 60 + 190 * j) for j in range(5)]) for k in range(2)], rms=.07, peak=.45)

# ---------- Fumaça ----------
# Estalo abafado da lata e o gás saindo: forte no começo, some em uns 4 s.
def gas(dur, seed, top):
    r = np.random.default_rng(seed); n = ms(dur); t = np.arange(n) / SR; x = r.standard_normal(n) * .3; w = np.interp(np.arange(n), np.arange(0, n + 2400, 2400), r.random(len(np.arange(0, n + 2400, 2400)))) # sopro irregular
    return norm(eq(x, ('hp', 420), ('pk', 1500, 5, 1.2), ('lp', top), ('lp', top)) * (.55 + .45 * w) * np.minimum(1, t / .05) * np.exp(-t / 1.25))
add('smoke.pop', *[mix(420, (thud(k, 1.1), 0, 0), (norm(L(KI + f'impactMetal_light_00{k}.ogg', rate=.7)), -7, 0), (norm(eq(L(MUFF, onset=True, b=300, rate=1.7), ('lp', 1800))), -4, 4)) for k in range(2)], rms=.15, peak=.6, r=90)
add('smoke.gas', *[gas(4200, 21 + k, 4200) for k in range(2)], rms=.075, peak=.45, r=900)

# ---------- Acertos: capacete é metal, sem capacete é osso e carne ----------
punch = lambda k: norm(L(KI + f'impactPunch_medium_00{k}.ogg', onset=True))
add('hit', *[mix(170, (punch(k), 0, 0), (norm(eq(L(TOWEL % (21 + k), onset=True, b=120), ('hp', 500))), -3, 0), (norm(L(UI + 'tick_002.ogg')), -9, 0)) for k in range(4)], rms=.1, peak=.55)
helmet = lambda k, r: [(norm(L(CLANG % (4, 7, 27)[k], rate=.92 * r, b=620)), 0, 0), (norm(L(CLANG % (11, 17, 21)[k], rate=1.5 * r, b=520)), -3, 0), (norm(syn('ding', k)), -4, 0), (norm(L(KI + f'impactMetal_heavy_00{k}.ogg')), -4, 0)]
bone = lambda k, r: [(norm(L(CRUNCH % (1, 4, 3)[k], (465, 245, 200)[k], (800, 560, 560)[k], rate=r, onset=True)), -1, 0), (flesh(5 + k), -1, 0), (norm(L(DEEP % (4, 6, 8)[k], (480, 365, 150)[k], (800, 700, 430)[k], onset=True)), 0, 0)]
gore = lambda k: [(norm(L(SPLAT % (1, 3, 5)[k], onset=True, b=800)), -5, 60), (norm(L(f'oga-3/squish*/squish_0{(4, 6, 2)[k]}*.mp3', onset=True)), -7, 90)]
drop = lambda: [(boom(150, 34, 520), 0, 0), (norm(L(CANNON, onset=True, b=700)), -5, 0)]
wide = lambda x, wet=-13, size=.7: space(x, size, 5000, wet, x.shape[-1] * 1000 / SR)
add('cabeca.capacete', *[wide(eq(mix(720, *helmet(k, 1)), ('pk', 2600, 3, .8))) for k in range(3)], rms=.29, peak=.88, r=150)
add('cabeca.pele', *[wide(eq(mix(560, *bone(k, 1.1), (punch(k), -2, 0)), ('pk', 1700, 4, .9))) for k in range(3)], rms=.27, peak=.86, r=120)
# Morte com capacete: sino de aço grave que ressoa e o capacete caindo no chão. Sem capacete: osso, carne e um baque surdo, sem nada de metal.
knell = lambda k: norm(space(norm(eq(L(CLANG % (17, 11, 21)[k], rate=.62, b=1100), ('hp', 150), ('pk', 900, 5, .8))), 1.6, 6500, -9, 1300, seed=50 + k).mean(axis=0))
add('cabeca.capacete.morte', *[wide(eq(mix(1350, *helmet(k, .8), (knell(k), 3, 0), (norm(L(CLANG % (24, 14, 1)[k], rate=.7, b=700)), 0, 12), (boom(190, 62, 230), 0, 0), (norm(L(MW + 'metal_falling_01.ogg', 370, 1250, rate=.9)), -8, 420)), ('pk', 3000, 3, 1)), -12, 1.1) for k in range(3)], rms=.35, peak=.93, r=350)
add('cabeca.pele.morte', *[wide(eq(mix(950, *[(x, g + 2, at) for x, g, at in bone(k, .8)], *[(x, g + 3, at) for x, g, at in gore(k)], (norm(L(WET % (3, 7, 1)[k], onset=True, b=600)), -1, 25), (boom(120, 36, 420), 1, 0), (punch(k), 0, 0)), ('hi', 5000, -7)), -17, .6) for k in range(3)], rms=.35, peak=.93, r=300)
add('kill', *[mix(520, (norm(L(KI + f'impactPunch_heavy_00{k}.ogg')), 0, 0), (flesh(2 + k), -4, 5), (boom(130, 42, 330), -1, 0), (norm(syn('kill', k)), -6, 0)) for k in range(2)], rms=.23, peak=.7)
for n in range(1, 6): # marca de sequência: a nota de antes, com um tambor de guerra embaixo
    s = syn(f'streak.{n}'); d = 700 + 120 * n; add(f'streak.{n}', mix(d, (norm(s), 0, 0), (norm(L(CANNON, onset=True, b=600 + 80 * n, rate=1.25 - .06 * n)), -14 + 1.4 * n, 0), (space(norm(s), 1 + .2 * n, 5000, None, d, seed=n) * .3, -6, 0)), rms=.12 + .03 * n, peak=.5 + .045 * n, r=250)
def fall(k): return [((cloth(k * 3, 300)), -10, 0), (norm(L(KI + f'impactSoft_heavy_00{k}.ogg')), 0, 60), (norm(foot('concrete', k, .8)), -5, 70), (norm(L(KI + f'impactWood_heavy_00{k + 1}.ogg', rate=.8)), -5, 230), ((cloth(k * 3 + 1, 300)), -9, 210), (norm(L(MW + 'tools_0%d.ogg' % (4 + k))), -15, 260)]
add('death', *[mix(850, *fall(k)) for k in range(3)], rms=.21, peak=.75)
cry = lambda f, a, b, r=.94: norm(eq(L(f, a, b, rate=r, fade=60), ('lp', 6500)))
GR5, PAIN = 'oga-11/5-hit*/**/ogg/%s.ogg', 'oga-12/15*/**/slightscream-%02d.flac'
add('hurt', *[mix(420, (punch(k), 0, 0), (flesh(k), -3, 0), (thud(k, .8), 0, 0), (cry(GR5 % f'hit{k + 1}', 0, 400), -9, 35)) for k in range(4)], rms=.21, peak=.75)
add('hurt.head', *[mix(560, *bone(k, .95), (boom(140, 50, 220), -1, 0), (cry(GR5 % f'hit{k + 2}', 0, 400), -10, 50)) for k in range(3)], rms=.26, peak=.82)
add('hurt.capacete', *[mix(760, *helmet(k, .8), (boom(140, 50, 220), -2, 0), (cry(GR5 % f'hit{k + 1}', 0, 400), -12, 60)) for k in range(3)], rms=.27, peak=.85)
beat = 'oga-11/heart*/heartbeat_slow_0.wav'
add('die', *[wide(mix(2100, *fall(k), (cry(GR5 % 'die1', 0, 660, (.86, .92)[k]), -5, 0), (norm(L(KI + 'impactPunch_heavy_002.ogg', rate=.8)), 0, 0), (boom(90, 28, 1200), -4, 0), (norm(L(beat, 280, 1000)), -5, 700), (norm(L(beat, 1180, 1790, rate=.9)), -9, 1500)), -13, 1.1) for k in range(2)], rms=.27, peak=.85, r=400)

# ---------- Explosões ----------
low = lambda x: eq(x, ('lp', 2800))
# Granada: uma pancada só, com queda natural (estalo, peito, entulho). Achatar o volume é o que a deixava como caixa batendo.
SHOTGUN = lambda k, n='mossberg': takes(f'shotgun/{n}', 'near')[k % len(takes(f'shotgun/{n}', 'near'))]
add('boom.body', *[eq(sat(norm(mix(1700, (norm(L(BASIC, 25, rate=.92 * r)), 0, 0), (norm(L(CANNON, onset=True, rate=.9 * r)), -2, 0), (norm(decay(L(SHOTGUN(k), onset=True, rate=.5 * r), 500)), -3, 0), (boom(130, 30, 620), 0, 0), (norm(L(DIST, 40, rate=1.1 * r)), -9, 40))), 1.5), ('pk', 330, -4, .7), ('lp', 5200)) for k, r in enumerate((1, 1.06, .95))], rms=.43, peak=.95, r=500)
add('boom.crack', *[eq(mix(620, (norm(decay(L(SHOTGUN(k, 'nova'), onset=True, rate=.62 * r), 260)), 0, 0), (norm(decay(L(SHOTGUN(k + 1), onset=True, rate=.8 * r), 160)), -4, 0), (norm(L('oga-11/different*/*/gravel.ogg', 0, 480, rate=.9 * r)), -19, 130)), ('hp', 160), ('pk', 1500, 3, 1), ('lp', 9000)) for k, r in enumerate((1.05, .95, 1.12))], rms=.33, peak=.93, r=200)
def far(T, *l, wet=-6, size=2, seed=1): return space(mix(T, *l), size, 2600, wet, T, seed=seed)
add('boom.tail', far(3200, (norm(L(E1, 10, 3000, rate=.8)), -6, 0), (norm(L(MUFF, 0, 3000)), -1, 0), (norm(L('oga-11/different*/*/gravel.ogg', 0, 690, rate=.7)), -16, 500), (norm(L(CAVE, 1300, 4100)), -19, 350)), rms=.2, peak=.66, r=700)
add('flash.crack', *[mix(480, (norm(L('oga/flash*/flash_bang.wav', 0, 460, onset=True, rate=1.3 * r)), 0, 0), (norm(eq(L(E2, onset=True, rate=1.6 * r), ('hp', 900))), 1, 0), (boom(180, 60, 170), -4, 0)) for r in (1, 1.06, .95)], rms=.35, peak=.95, r=100)
add('flash.tail', far(1500, (norm(L('oga/flash*/flash_bang.wav', 60, 1500, rate=1.1)), 0, 0), wet=-8, size=1.5, seed=5), rms=.15, peak=.45, r=500)
add('c4.body', eq(sat(mix(3000, (norm(L(CHUNK, 15, 3000)), 0, 0), (norm(L(BASIC, 25, rate=.7)), -1, 0), (norm(L(E3, onset=True, rate=.7)), -4, 0), (boom(95, 20, 2000), 2, 0), (norm(L(DIST, 40, rate=.8)), -2, 60)), 2), ('lp', 7000), ('lo', 70, 5)), rms=.45, peak=.97, r=700)
add('c4.tail', decay(far(4200, (norm(L(CHUNK, 300, 5000, rate=.8)), 0, 0), (norm(L(FAR, 60, 2900, rate=.75)), -2, 200), (norm(L(RUMBLE, 11000, 15500)), -5, 200), (norm(L(CAVE, 0, 4100, rate=.8)), -15, 500), wet=-6, size=2.6, seed=9), 4800), rms=.26, peak=.78, r=1500)
add('c4.debris', space(mix(3400, (norm(L(CAVE, 200, 4100)), 0, 0), *[(norm(L(MW + f, rate=r)), g, at, s) for f, r, g, at, s in (('metal_falling_01.ogg', .75, -6, 300, -.7), ('metal_sheet_06.ogg', .7, -7, 750, .6), ('wood_falling_03.ogg', .8, -6, 1150, -.4), ('metal_falling_02.ogg', .7, -11, 1500, .8), ('metal_sheet_03.ogg', .8, -10, 1900, -.8))]), 1.2, 5000, -14, 3400, seed=11), rms=.16, peak=.62, r=600)

# ---------- C4: plantar, armar, bip, desarmar ----------
key = lambda k, r=1: norm(mix(140, (norm(L(UI + 'click_00%d.ogg' % (1 + k % 5), rate=.85 * r)), 0, 0), (norm(eq(syn('c4.beep')[0][:ms(70)], ('hp', 700))), -13, 4), (thud(k % 5, 1.4), -7, 0)))
add('c4.plant', mix(4050, (L(OUTS[0][0], 262, 620, rate=.8), -5, 40), (norm(L(KI + 'impactPlate_medium_001.ogg', rate=.8)), -4, 120), ((cloth(2, 500)), -10, 0), ((cloth(7, 600)), -12, 900),
    *[(key(k), -3 + (k % 3) * .7, at) for k, at in enumerate((760, 960, 1110, 1330, 1500, 1720, 1880))], (L(AR, 1040, 1400, rate=.85), -4, 2180), (norm(L(MW + 'lock_open_01.ogg', 290, 740, rate=.85)), -4, 2560), (norm(L('oga-10/door-lock*/**/DoorLock.wav', rate=.7)), -4, 2980), ((cloth(4, 500)), -11, 2700),
    (norm(L(MW + 'metal_close_01.ogg', 50, 600, rate=.9)), -2, 3440), (thud(1, .8), 0, 3445), (key(3), -2, 3760)), rms=.2, peak=.62)
add('c4.armed', space(mix(1500, (syn('c4.armed') * 1.5, 0, 0), (norm(L(MW + 'metal_slam_01.ogg', 35, 500, rate=.8)), -4, 0), (boom(110, 40, 600), -4, 0)), 1.2, 4500, -13, 1500, seed=13), rms=.36, peak=.7, r=300)
add('c4.beep', space(mix(620, (syn('c4.beep') * 1.6, 0, 0), (norm(L(UI + 'click_003.ogg', rate=.7)), -16, 0)), .7, 5000, -16, 620, seed=14), rms=.34, peak=.64, r=150)
TOOLS = [(MW + 'tools_02.ogg', 1), (MW + 'tools_09.ogg', .8), (MW + 'keys_01.ogg', .7), (MW + 'tools_07.ogg', .8), ('oga-10/door-lock*/**/UnlockDoor.wav', .9), (MW + 'misc_08.ogg', 1), (MW + 'lock_open_01.ogg', .9), (MW + 'tools_04.ogg', .9), (MW + 'misc_17.ogg', .8), (MW + 'tools_12.ogg', .7)]
def defuse(T, gap):
    l = [(norm(L(MW + 'metal_open_01.ogg', 60, 700, rate=.8)), -3, 60), ((cloth(3, 500)), -8, 0)]; t = 640; k = 0
    while t < T - 700:
        f, r = TOOLS[k % len(TOOLS)]; l.append((norm(L(f, onset=k % 2 == 0, rate=r * (1 + .06 * (k % 3)))), -5 - (k % 3), t)); 
        if k % 3 == 1: l.append(((cloth((k * 5) % 12, 420)), -13, t + 60))
        if k % 4 == 3: l.append((key(k, 1.2), -9, t + gap * .55))
        t += gap * (1, .8, 1.2)[k % 3]; k += 1
    return mix(T, *l, (norm(L(MW + 'metal_hit_01.ogg', rate=.8)), -1, T - 330), (thud(2), -2, T - 330))
add('c4.defuse', defuse(8050, 560), rms=.18, peak=.58); add('c4.defuse.kit', defuse(4050, 330), rms=.18, peak=.58)
snip = mix(1700, (norm(L(MW + 'hammer_03.ogg', rate=1.3)), 0, 0), (norm(L(SW + 'clash/seax-katana-1.flac', rate=1.3)), -5, 0), (syn('c4.cut') * 1.5, -1, 0), (norm(L('oga-10/sfx-circuit*/**/*ff*.*', onset=True)), -3, 190), (norm(L('oga-8/tape*/**/*stop*.*', onset=True, b=900) if glob.glob(f'{dsp.ROOT}/oga-8/tape*/**/*stop*.*', recursive=True) else boom(420, 40, 700)), -12, 260), (boom(80, 34, 700), -5, 200))
add('c4.cut', space(snip, 1.2, 5000, -13, 1700, seed=15), rms=.16, peak=.72, r=400)

# ---------- Rodada: tambores de guerra, metais e trompa ----------
HORN, GONG, DRUMS = 'oga-11/their*/theircoming3_0.ogg', 'oga-10/100-cc0-sfx/**/gong_01.ogg', CANNON
taiko = lambda r=1, b=1500: norm(mix(b, (norm(L(CANNON, onset=True, rate=r, b=b)), 0, 0), (norm(L(KI + 'impactWood_heavy_001.ogg', rate=.6 * r)), -5, 0), (boom(88 * r, 40 * r, 700), -2, 0), (norm(L(KI + 'impactPunch_heavy_001.ogg', rate=.7 * r)), -6, 0)))
hall = lambda T, *l, wet=-9, size=2.2, seed=20: space(mix(T, *l), size, 4200, wet, T, seed=seed)
def chord(notes, T, a=60, bright=1): # metais: serras somadas, abrindo e fechando
    n = ms(T); t = np.arange(n) / SR; o = np.zeros((2, n)); e = np.minimum(1, t * 1000 / a) * 10 ** (-1.6 * t * 1000 / T)
    for j, m in enumerate(notes):
        f = 440 * 2 ** ((m - 69) / 12)
        for h in range(1, 26):
            if f * h > 9000: break
            for d, s in ((-.0022, 0), (.0004, 1), (.0025, j % 2)):
                o[s] += np.sin(2 * np.pi * f * h * (1 + d) * t + h * 1.7 + j + d * 900) / h * e ** (1 + .22 * (h - 1) / bright) * (1 + .003 * h * np.sin(2 * np.pi * 5.2 * t + j))
    return norm(eq(o, ('hp', 90), ('pk', 1400, 3, 1)))
riser = lambda T: norm(eq(noise(T), ('hp', 400), ('lp', 5000)) * np.linspace(0, 1, ms(T)) ** 3)
add('round.start', hall(2600, (taiko(1), 0, 0), (taiko(1.18, 900), -5, 330), (taiko(1.18, 900), -4, 500), (taiko(.86), 1, 780), (chord((38, 45, 50, 57, 62), 1700, 90), -1, 780), (norm(L(MW + 'metal_slam_01.ogg', 35, 560, rate=.7)), -8, 780)), rms=.27, peak=.85, r=700)
add('round.live', hall(1700, (taiko(.9), 0, 0), (norm(L(GONG, onset=True, rate=.8)), -10, 0), (chord((50, 57, 62, 66), 1300, 25, 1.4), 0, 0), wet=-11, size=1.6), rms=.27, peak=.85, r=500)
add('win', hall(4200, (riser(350), -14, 0), (taiko(.95), 0, 340), (chord((38, 50, 57, 62), 1000, 30, 1.4), 0, 340), (taiko(1.1, 900), -4, 900), (chord((43, 55, 59, 62, 67), 1000, 25, 1.5), 0, 900), (taiko(.8), 1, 1460), (chord((38, 50, 57, 62, 66, 74), 2700, 25, 1.7), 3, 1460), (norm(L(GONG, onset=True, rate=.7)), -10, 1460), size=2.4, seed=21), rms=.27, peak=.85, r=1200)
add('lose', hall(4200, (taiko(.8), 0, 0), (chord((38, 50, 53, 57), 1500, 120, .8), 1, 0), (taiko(.74), -1, 1150), (chord((34, 46, 53, 58), 1300, 120, .7), 1, 1150), (taiko(.62), 1, 2200), (chord((26, 38, 45, 50, 53), 2000, 160, .6), 3, 2200), (norm(L(RUMBLE, 11000, 13000)), -9, 2200), size=2.6, seed=22), rms=.25, peak=.82, r=1300)
SIREN = 'oga-12/short-alarm/alarm_0.ogg'
add('alert.plant', hall(2700, (taiko(.75), 0, 0), (norm(syn('alert.plant')), -2, 40), (chord((26, 38, 39), 2200, 40, .8), -5, 0), wet=-12, size=1.8, seed=23), rms=.33, peak=.85, r=700)
add('alert.end', hall(2100, (norm(syn('alert.end')), -1, 0), (taiko(.7), -1, 0), (norm(L(GONG, onset=True, rate=.6)), -9, 0), wet=-12, size=1.8, seed=24), rms=.23, peak=.72, r=600)

# ---------- Menu e janelas ----------
u = lambda f, r=1, on=True: norm(L(UI + f + '.ogg', rate=r, onset=on))
wood = lambda r=1: norm(L(KI + 'impactWood_light_001.ogg', rate=r))
bell = lambda f, T=500: norm(sum(np.sin(2 * np.pi * f * h * np.arange(ms(T)) / SR) * g * 10 ** (-3 * np.arange(ms(T)) / ms(T * d)) for h, g, d in ((1, 1, 1), (2.76, .35, .5), (5.4, .15, .3), (2, .2, .7))) * np.minimum(1, np.arange(ms(T)) / 60))
soft = lambda x, wet=-15, size=.8: space(x, size, 6000, wet, x.shape[-1] * 1000 / SR, seed=30)
rack = mix(420, (L(HG, 1178, 1500), -2, 0), (heavy(1, .9), -8, 2))
MENU = { # tipo do botão: (som ao passar o mouse, som ao clicar)
 'jogar':   (mix(260, (L(CL1, 78, 250, rate=1.2), -4, 0), (bell(294, 240), -10, 0)), mix(1100, (L(SC, 44, 470), 0, 0), (heavy(1, .8), -5, 170), (taiko(1, 900), -1, 175), (chord((50, 57, 62), 800, 15, 1.4), -9, 175))),
 'modo':    (mix(220, (thud(1, 1.3), 0, 0), (bell(220, 200), -8, 0)), mix(700, (L(R1, 522, 860), 0, 0), (taiko(1.3, 600), -3, 10), (bell(440, 600), -9, 10))),
 'config':  (mix(160, (u('switch_002', 1.1), -2, 0)), mix(420, (L(AR, 1195, 1420, rate=1.15), 0, 0), (u('switch_005', .8), -3, 60), (bell(330, 380), -11, 0))),
 'amigos':  (mix(280, (bell(523, 260), 0, 0), (u('tick_001'), -8, 0)), mix(620, (bell(523, 420), 0, 0), (bell(784, 480), -1, 95), (u('click_004', .9), -6, 0))),
 'voltar':  (mix(180, (u('tick_002', .8), 0, 0), (bell(247, 160), -9, 0)), mix(380, (u('back_002', .9), -2, 0), (bell(330, 220), -6, 0), (bell(247, 280), -5, 80), (wood(.9), -5, 0))),
 'confirmar': (mix(220, (bell(392, 200), -2, 0), (u('click_003'), -6, 0)), mix(800, (rack, -3, 0), (bell(392, 400), -5, 40), (bell(494, 400), -5, 120), (bell(587, 600), -4, 200))),
 'pronto':  (mix(200, (L(CL2, 70, 210, rate=1.1), -2, 0)), mix(800, (rack, 0, 0), (norm(L(MW + 'metal_slam_01.ogg', 35, 500)), -6, 160), (bell(440, 600), -9, 170))),
 'sair':    (mix(200, (thud(3, 1), 0, 0), (u('tick_004', .7), -6, 0)), mix(600, (norm(L('oga-10/door-lock*/**/DoorOpen.wav', 235, 600)), -1, 0), (norm(L(MW + 'metal_close_01.ogg', 50, 500, rate=.9)), -4, 170), (thud(2, .8), -2, 175))),
 'aba':     (mix(180, (u('tick_001', .85), 0, 0), (bell(330, 170), -9, 0)), mix(260, (u('switch_007', .95), 0, 0), (wood(1.3), -4, 0))),
 'arma':    (decay(eq(mix(110, (L(R2, 1100, 1210, rate=1.12), 0, 0)), ('hp', 260), ('lp', 4200)), 110), mix(420, (L(R2, 1100, 1330), 0, 0), (norm(rumble(9, 300)), -8, 0), (thud(4), -4, 5))),
 'opcao':   (mix(120, (u('tick_001', .9), 0, 0)), mix(200, (u('toggle_002', .9), 0, 0), (wood(1.5), -7, 0))),
 'geral':   (mix(140, (u('tick_004'), 0, 0)), mix(260, (u('click_002', .85), 0, 0), (wood(1.1), -5, 0), (bell(392, 240), -13, 0))),
}
for k, (h, c) in MENU.items(): add(f'menu.{k}.passa', soft(h), rms={'opcao': .032, 'arma': .03}.get(k, .045), peak={'arma': .2}.get(k, .24), r=40); add(f'menu.{k}.clica', soft(c, -14, 1), rms=.13 if k in ('jogar', 'pronto', 'confirmar', 'modo') else .1, peak=.55, r=90)
add('uiStart', hall(1500, (rack, -4, 0), (taiko(.95), 0, 150), (chord((38, 50, 57), 1200, 20, 1.3), -7, 150), wet=-12, size=1.5, seed=31), rms=.2, peak=.55, r=400)
add('uiResume', mix(420, (L(CL1, 78, 250), -2, 0), (L(HG, 1178, 1500), 0, 70), (bell(440, 300), -13, 70)), rms=.12, peak=.42)
add('uiPause', mix(420, (L(HG, 1178, 1500, rate=.85), 0, 0), (bell(247, 380), -9, 0), (thud(1), -5, 0)), rms=.12, peak=.42)
add('uiMenu', mix(600, (norm(L(MW + 'metal_close_01.ogg', 50, 560, rate=.85)), 0, 0), (thud(2, .8), -2, 0), (bell(220, 500), -10, 0)), rms=.13, peak=.45)
add('uiTick', mix(90, (u('tick_002'), 0, 0)), rms=.045, peak=.32); add('uiOpen', mix(260, ((cloth(1, 240)), -3, 0), (u('open_002', .9), -2, 0)), rms=.07, peak=.3); add('uiClose', mix(240, ((cloth(6, 220)), -3, 0), (u('close_002', .9), -2, 0)), rms=.065, peak=.28)
add('denied', *[mix(220, (u('error_004', r), -3, 0), (thud(0), 0, 0)) for r in (.8, .84)], rms=.085, peak=.34)
add('buy', *[mix(640, ((cloth(k, 300)), -7, 0), (L(R1, 522, 860, rate=1 + .05 * k), -1, 30), (norm(eq(L(MW + 'keys_0%d.ogg' % (5 + k), 100, 420), ('hp', 1200))), -12, 60), (rack, -5, 200)) for k in range(2)], rms=.14, peak=.6)

# ---------- Narrador ----------
# Voz de homem, grave: mais lenta, com peito e um pouco de sala.
def grave(f, rate=.81):
    x = L(os.path.relpath(f'{HERE}/tools/sons/voz/{f}.wav', dsp.ROOT), rate=rate); x = norm(sat(eq(comp(x, 1.7, 25, -28), ('hp', 55), ('lo', 150, 5), ('pk', 320, -2, .7), ('pk', 2600, 5, 1), ('hi', 7000, 2)), 1.6)); T = len(x) / SR * 1000 + 420
    return mix(T, (x, 0, 0), (eq(space(x, .7, 3200, None, T, seed=9).mean(0), ('hp', 200)) * .5, -13, 12))
for f in ('headshot', 'first', *'23456789'): add(f'voz.{f}', grave(f), rms=.3, peak=.9, r=120)
add('voz.ace', grave('ace', .74), rms=.32, peak=.92, r=120) # a mais grossa de todas

# ---------- Grava ----------
sheets = {'efeitos': (1, []), 'cauda': (2, [])}; MAP = {}; GAP = 70; CLICK = 400
for name, vs in OUT.items():
    for x in vs: assert np.isfinite(x).all(), name
    ch = max(1 if v.ndim == 1 else 2 for v in vs); sheet = 'efeitos' if ch == 1 else 'cauda'; MAP[name] = [ch - 1, []]
    for v in vs:
        parts = sheets[sheet][1]; at = CLICK + sum(p.shape[-1] for p in parts) / SR * 1000; n = v.shape[-1]
        MAP[name][1].append([round(at / 1000, 5), round(n / SR, 5)]); parts.append(np.concatenate([v, np.zeros(v.shape[:-1] + (ms(GAP),))], axis=-1))
os.makedirs(f'{HERE}/sons', exist_ok=True); H = hashlib.sha256()
for s, (ch, parts) in sheets.items():
    lead = np.zeros((ch, ms(CLICK))); lead[:, ms(100):ms(100) + 48] = .9 # estalo de referência: o navegador acha aqui onde o arquivo começa
    parts = [p[None] if p.ndim == 1 else p for p in parts]; x = np.concatenate([lead, *parts, np.zeros((ch, ms(100)))], axis=1) * .8
    subprocess.run(['ffmpeg', '-y', '-v', 'error', '-f', 'f32le', '-ar', str(SR), '-ac', str(ch), '-i', '-', '-map_metadata', '-1', '-c:a', 'libmp3lame', '-b:a', ('128k', '160k')[ch - 1], f'{HERE}/sons/{s}.mp3'], input=x.T.astype('<f4').tobytes(), check=True)
    H.update(open(f'{HERE}/sons/{s}.mp3', 'rb').read()); print(s, f'{x.shape[1] / SR:.0f} s', os.path.getsize(f'{HERE}/sons/{s}.mp3') // 1024, 'KB')
js = ',\n'.join(f'  {json.dumps(n)}: {json.dumps(m, separators=(",", ":"))}' for n, m in MAP.items())
open(f'{HERE}/src/gravacoes.js', 'w').write(f"// Gerado por tools/sons/montar.py: onde fica cada som gravado. nome: [folha (0 mono, 1 estéreo), [[início, duração], ...]]\nexport const SHEETS = ['sons/efeitos.mp3', 'sons/cauda.mp3'], STAMP = '{H.hexdigest()[:10]}', CLICK = 0.1, SCALE = 0.8;\nexport const TAKES = {{\n{js},\n}};\n")
open('/tmp/usados.txt', 'w').write('\n'.join(sorted(dsp.USED))); np.save('/tmp/out.npy', np.array(0))
import pickle; pickle.dump(OUT, open('/tmp/out.pkl', 'wb')); print(len(OUT), 'sons', sum(map(len, OUT.values())), 'variações')
