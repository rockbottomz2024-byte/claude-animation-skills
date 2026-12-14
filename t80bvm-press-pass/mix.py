"""Mix for the T-80BVM press pass. usage: $LIB/.venv/bin/python mix.py  (run with $LIB/core/audio on sys.path)
Telemetry (scan, lock ping, count ticks), the column (gas-turbine whine + track clatter, panned with the lead vehicle),
camera shutters at the press line, one landing hit. Writes mix.wav (48 kHz stereo)."""
import json, os, sys
import numpy as np
import soundfile as sf
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(os.environ['LIB'], 'core', 'audio'))
from sfx import SR, t_, noise, brown, bp, lp, hp, norm, env_exp, whoosh, quindar, thump, compress, limit, add

E = json.load(open(os.path.join(HERE, 'events.json')))
DUR = E['dur']; ev = E['ev']
N = int(DUR * SR); buf = np.zeros((N, 2))
rng = np.random.default_rng(3)
T_COL = next(e['t'] for e in ev if e['type'] == 'turbine')
passes = [e['t'] for e in ev if e['type'] == 'count']

# beds: orbit hum and radio hiss under everything, ducking a little once the column is loud
tt = t_(DUR)
hum = (np.sin(2 * np.pi * 55 * tt) * .5 + np.sin(2 * np.pi * 110 * tt) * .22 + np.sin(2 * np.pi * 165 * tt) * .12) * .05
hiss = bp(noise(DUR), 2500, 7000) * .012
bed = hum + hiss
add(buf, bed * np.minimum(1, tt / .4), 0, 1.0)

# the column: each vehicle is a turbine whine (GTD-1250: a high, slightly unstable tone) + low roar + track clatter,
# loudest as it passes the press line; pan from left to right with its screen position
def vehicle(tp, k):
    tv = t_(DUR) - tp                          # time relative to its pass
    amp = 1 / (1 + (tv / .55) ** 2)            # proximity
    amp *= np.clip((t_(DUR) - T_COL) / .6, 0, 1)
    f = 1850 + 40 * k + 120 * np.tanh(-tv * 1.6)   # a little Doppler across the pass
    ph = 2 * np.pi * np.cumsum(f * (1 + .004 * np.sin(2 * np.pi * 6.3 * t_(DUR) + k))) / SR
    whine = (np.sin(ph) + .35 * np.sin(2 * ph) + .2 * np.sin(.5 * ph)) * .05
    roar = lp(brown(DUR), 260) * .55 + bp(noise(DUR), 300, 1200) * .12
    clat = np.zeros(N)
    for c in np.arange(T_COL, DUR, .045 + .006 * rng.random()):   # track links (sped up ×10 → a dense rattle)
        s = int(c * SR); L = min(N - s, 600)
        if L > 0: clat[s:s + L] += hp(noise(L / SR), 1500)[:L] * np.exp(-np.arange(L) / 90) * (.6 + .4 * rng.random())
    x = (whine + roar * .5 + clat * .09) * amp
    pan = np.clip(np.tanh(tv * 1.2), -.9, .9)
    l, r = np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)
    return np.stack([x * l, x * r], 1) * 1.414

col = sum(vehicle(tp, k) for k, tp in enumerate(passes))
buf += col * .7

for e in ev:
    t = e['t']
    if e['type'] == 'scan':
        d = .9; add(buf, whoosh(d, .25) * np.linspace(1, .3, int(round(d * SR))), t, 1.0)
    elif e['type'] == 'lock':
        add(buf, quindar(.8, 2525), t, .6); add(buf, quindar(.5, 3030), t + .12, .45)
    elif e['type'] == 'count':
        d = .12; tk = np.sin(2 * np.pi * (880 + 70 * e['n']) * t_(d)) * env_exp(d, .025)
        add(buf, tk, t, .35, .35)
    elif e['type'] == 'shutter':
        d = .07; sh = hp(noise(d), 2200) * env_exp(d, .006); sh2 = hp(noise(d), 3000) * env_exp(d, .004)
        s = np.zeros(int(.16 * SR)); s[:len(sh)] += sh; s[int(.075 * SR):int(.075 * SR) + len(sh2)] += sh2 * .7
        add(buf, s, t, .22, float(rng.uniform(-.5, .3)))
    elif e['type'] == 'land':
        add(buf, thump(1.0, 62), t + .02, .8)
        d = 2.2; br = lp(np.sign(np.sin(2 * np.pi * 73.4 * t_(d))) * .6 + np.sin(2 * np.pi * 146.8 * t_(d)) * .4, 900) * env_exp(d, .6) * np.minimum(1, t_(d) / .015)
        add(buf, br, t + .02, .28)

# tail: let the last hit ring into the hum, fade the column out over the final half second
fade = np.ones(N); fade[-int(.5 * SR):] = np.linspace(1, .15, int(.5 * SR))
buf *= fade[:, None]
buf = hp(buf.T, 38).T
for ch in range(2): buf[:, ch] = limit(compress(buf[:, ch], thr=.35, ratio=3), .9)
sf.write(os.path.join(HERE, 'mix.wav'), buf.astype(np.float32), SR)
print('mix.wav', buf.shape, 'peak', float(np.abs(buf).max()))
