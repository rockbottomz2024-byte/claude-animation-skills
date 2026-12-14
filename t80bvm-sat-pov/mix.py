"""Mix for the satellite-to-press-cam pass. The ground sound is always the press camera's; under the satellite
view it is held back and muffled, and it opens up as the press window pops out. usage: LIB=<library> $LIB/.venv/bin/python mix.py  -> mix.wav (48 kHz stereo)
Each tank: gas-turbine whine + jet roar + engine rumble + track clatter, level/pan/Doppler/air absorption from
its distance and screen position to the active camera (events.json 'prox', 20 Hz). Plus wind, a murmur along the
rope line, other photographers' shutters, and our own camera's burst in the POV shot."""
import json, os, sys
import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.environ['LIB'], 'core', 'audio'))
from sfx import SR, t_, noise, brown, bp, lp, hp, norm, env_exp, compress, limit, add

E = json.load(open(os.path.join(HERE, 'events.json')))
DUR, ev = E['dur'], E['ev']
N = int(DUR * SR); tt = np.arange(N) / SR
buf = np.zeros((N, 2)); rng = np.random.default_rng(11)
P = sorted([e for e in ev if e['type'] == 'prox'], key=lambda e: e['t'])
pt = np.array([e['t'] for e in P])
CUT = next(e['t'] for e in ev if e['type'] == 'cut')
POP = next(e['t'] for e in ev if e['type'] == 'pop')
LOCK = next(e['t'] for e in ev if e['type'] == 'lock')

def track(i, k):   # tank i, field k (0 distance, 1 screen x, 2 in front) at audio rate
    return np.interp(tt, pt, np.array([e['v'][i][k] for e in P]))

for i in range(3):
    d = np.maximum(track(i, 0), 2.0); sx = np.clip(track(i, 1), -1.2, 1.2)
    # a step in distance at the cut is a new perspective, not a velocity: Doppler from the smoothed rate, cut-aware
    vr = np.gradient(d) * SR; vr[np.abs(tt - CUT) < .08] = 0
    vr = sosfilt(butter(2, 3, 'low', fs=SR, output='sos'), vr)
    dop = 343 / (343 + np.clip(vr, -30, 30))
    f = 2350 * (1 + .006 * np.sin(2 * np.pi * 5.1 * tt + i)) * dop
    ph = 2 * np.pi * np.cumsum(f) / SR
    whine = np.sin(ph) * .5 + np.sin(2 * ph) * .18 + np.sin(.5 * ph + 1) * .12
    jet = bp(noise(DUR), 400, 4000) * .5
    rumble = lp(brown(DUR), 140) * 1.2
    # track links: about 37 hits a second at 6 m/s, with uneven weight
    clat = np.zeros(N); rate = 37.5
    for c in np.arange(rng.random() / rate, DUR, 1 / rate):
        s = int(c * SR); L = min(N - s, 900)
        if L > 0: clat[s:s + L] += bp(noise(L / SR), 700, 5000)[:L] * np.exp(-np.arange(L) / 160) * (.4 + .6 * rng.random())
    squeal = bp(noise(DUR), 2800, 3600) * (.5 + .5 * np.sin(2 * np.pi * .7 * tt + i)) * .25
    near = whine * .22 + jet * .45 + rumble * .9 + clat * .55 + squeal
    far = lp(near, 900)                                    # air and ground soak up the highs with distance
    w = np.clip((d - 8) / 40, 0, 1)
    x = (near * (1 - w) + far * w) * np.clip(9 / d, 0, 1.8)
    pan = np.clip(sx * .8, -.9, .9)
    buf[:, 0] += x * np.cos((pan + 1) * np.pi / 4) * 1.2; buf[:, 1] += x * np.sin((pan + 1) * np.pi / 4) * 1.2

# wind and the crowd at the rope
wind = lp(brown(DUR), 500) * .05 + bp(noise(DUR), 200, 1200) * .012 * (1 + .5 * np.sin(2 * np.pi * .23 * tt))
murmur = bp(noise(DUR), 250, 1100) * .02 * (1 + .6 * np.sin(2 * np.pi * 1.7 * tt) * np.sin(2 * np.pi * .41 * tt))
buf[:, 0] += wind + murmur * .9; buf[:, 1] += wind * .9 + murmur

def shutter(v):
    d = .11; a = hp(noise(.02), 1500) * env_exp(.02, .002); b = bp(noise(.04), 800, 6000) * env_exp(.04, .006)
    s = np.zeros(int(d * SR)); s[:len(a)] += a; o = int(.055 * SR); s[o:o + len(b)] += b * .8
    s[:int(.012 * SR)] += np.sin(2 * np.pi * 180 * t_(.012)) * env_exp(.012, .003) * .5   # mirror slap body
    return s * v
# other photographers: scattered bursts around each pass
for c in rng.uniform(.8, DUR, 45):
    add(buf, shutter(.05 + .05 * rng.random()), c, 1.0, float(rng.uniform(-.8, .8)))
# our own camera in the POV shot: close, centred, loud
for e in ev:
    if e['type'] == 'shutter': add(buf, shutter(.55), e['t'], 1.0, .05)
    if e['type'] == 'cut': add(buf, shutter(.45), e['t'] - .02, 1.0, 0)

# satellite segment: the ground is held back and muffled until the press window opens
k = np.clip((tt - POP) / (CUT - POP), 0, 1); k = k * k * (3 - 2 * k)
muff = np.stack([lp(buf[:, c], 500) for c in range(2)], 1)
buf = buf * k[:, None] + muff * (.3 * (1 - k))[:, None]
sat = (hp(noise(DUR), 3000) * .006 + np.sin(2 * np.pi * 120 * tt) * .004 + bp(noise(DUR), 900, 1400) * .004) * (1 - k)
buf += sat[:, None]
for j, c in enumerate([.3, LOCK]):                         # data blips: acquire, then lock on the press camera
    for m in range(2 if j else 1):
        L = int(.07 * SR); b = np.sin(2 * np.pi * (1800 if j else 1300) * t_(.07)) * env_exp(.07, .02) * .12
        add(buf, b, c + m * .11, 1.0, 0)
# the pop: a short rising whoosh into the window, then a shutter as it lands
wl = .45; w = bp(noise(wl), 600, 5000) * np.sin(np.pi * np.linspace(0, 1, int(wl * SR))) ** 2 * .18
add(buf, w, POP - .15, 1.0, .3); add(buf, shutter(.4), POP + .2, 1.0, .25)

fade = np.minimum(1, tt / .25) * np.minimum(1, (DUR - tt) / .4)
buf *= fade[:, None]
buf = hp(buf.T, 35).T
for ch in range(2): buf[:, ch] = limit(compress(buf[:, ch] / max(1e-9, np.abs(buf).max()) * .9, thr=.3, ratio=3), .92)
sf.write(os.path.join(HERE, 'mix.wav'), buf.astype(np.float32), SR)
print('mix.wav', buf.shape, 'peak', float(np.abs(buf).max()))
