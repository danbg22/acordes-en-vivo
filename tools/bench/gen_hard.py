#!/usr/bin/env python3
# Genera canciones de prueba realistas (MIDI + soundfont) con acordes conocidos.
import json, os, random, subprocess, sys
import mido

NOTES = ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B']
QI = {'':[0,4,7],'m':[0,3,7],'7':[0,4,7,10],'maj7':[0,4,7,11],'m7':[0,3,7,10],'dim':[0,3,6],'sus4':[0,5,7]}
SF = '/usr/share/sounds/sf2/FluidR3_GM.sf2'
OUT = sys.argv[1] if len(sys.argv) > 1 else 'hard'
import math
os.makedirs(OUT, exist_ok=True)

def parse(c):
    r = c[:2] if len(c) > 1 and c[1] in '#b' else c[:1]
    return NOTES.index(r.replace('Db','C#').replace('Gb','F#')), c[len(r):]

def tr(c, k):
    r, q = parse(c); return NOTES[(r + k) % 12] + q

SONGS = [
 dict(name='pop', bpm=100, key=2, prog='C:4 G:4 Am:4 F:4', inst=dict(comp=0, lead=73, bass=33), style='pop'),
 dict(name='vallenato', bpm=124, key=11, prog='C:4 C:2 F:2 G7:4 C:2 G7:2 C:4 F:2 C:2 G7:2 G7:2 C:4', inst=dict(comp=21, lead=21, bass=33), style='vallenato'),
 dict(name='balada', bpm=72, key=5, prog='C:3 E7:1 Am:4 F:2 G:2 C:3 A7:1 Dm:3 G7:1 C:4', inst=dict(comp=0, lead=52, bass=32), style='ballad'),
 dict(name='rock', bpm=132, key=4, prog='C:4 F:2 G:2 Am:4 F:2 G:2', inst=dict(comp=29, lead=30, bass=34), style='rock'),
 dict(name='jazz', bpm=110, key=7, prog='Dm7:4 G7:4 Cmaj7:4 A7:4 Dm7:2 G7:2 Cmaj7:2 A7:2', inst=dict(comp=0, lead=65, bass=32), style='jazz'),
 dict(name='andaluza', bpm=96, key=9, prog='Am:4 G:4 F:4 E:4', inst=dict(comp=24, lead=40, bass=32), style='latin', minor=True),
 dict(name='daniel', bpm=100, key=0, prog='Em:3 D:1 C:4 G:3 D:1 Em:3 D:1 C:4 G:4', inst=dict(comp=25, lead=53, bass=33), style='pop', minor=True),
 dict(name='bolero', bpm=88, key=3, prog='C:2 Am:2 Dm:2 G7:2 Em:2 A7:2 Dm:2 G7:2', inst=dict(comp=48, lead=71, bass=32), style='ballad'),
]

def build(song, seed):
    rnd = random.Random(seed)
    tpq = 480; bpm = song['bpm']; k = song['key']
    items = [(tr(c.split(':')[0], k), int(c.split(':')[1])) for c in song['prog'].split()]
    reps = max(2, int(float(os.environ.get('LEN', 40)) / (sum(b for _, b in items) * 60 / bpm)) + 1)
    items = items * reps
    pushes = [rnd.random() < 0.4 for _ in items]
    mid = mido.MidiFile(ticks_per_beat=tpq)
    tracks = {n: mido.MidiTrack() for n in ['comp', 'bass', 'lead', 'drums']}
    for t in tracks.values(): mid.tracks.append(t)
    ev = {n: [] for n in tracks}  # (tick, msg)
    def note(tr_, ch, n, t0, dur, vel):
        ev[tr_].append((int(t0), mido.Message('note_on', channel=ch, note=int(n), velocity=int(vel))))
        ev[tr_].append((int(t0 + dur), mido.Message('note_off', channel=ch, note=int(n), velocity=0)))
    prog = {'comp': (0, song['inst']['comp']), 'bass': (1, song['inst']['bass']), 'lead': (2, song['inst']['lead'])}
    for n, (ch, p) in prog.items(): ev[n].append((0, mido.Message('program_change', channel=ch, program=p)))
    ev['comp'].append((0, mido.MetaMessage('set_tempo', tempo=mido.bpm2tempo(bpm))))
    tonic = k + (9 if song.get('minor') else 0)
    scale = [0,2,3,5,7,8,10] if song.get('minor') else [0,2,4,5,7,9,11]
    truth = []; beat = 0
    for i, (c, b) in enumerate(items):
        r, q = parse(c); ivs = QI[q]; t0 = beat * tpq
        truth.append([beat, beat + b, c])
        nxt = parse(items[(i + 1) % len(items)][0])[0]
        nq = parse(items[(i + 1) % len(items)][0])[1]
        nb_ = 52 + ((nxt - 4) % 12); nvoic = sorted(set((nb_ + iv - (12 if nb_ + iv > 67 else 0)) for iv in QI[nq]))
        push = song['style'] in ('pop', 'rock', 'latin') and nxt != r and pushes[(i + 1) % len(items)]
        if i > 0 and pushes[i] and song['style'] in ('pop', 'rock', 'latin') and r != parse(items[i - 1][0])[0]:
            truth[-1][0] = truth[-1][0]  # placeholder

        # acompañamiento: voicing cerrado alrededor de E3–E4, inversiones variadas
        base = 52 + ((r - 4) % 12)
        voic = sorted(set((base + iv - (12 if base + iv > 67 else 0)) for iv in ivs))
        st = song['style']
        for bb in range(b):
            tb = t0 + bb * tpq
            if st in ('pop', 'rock', 'latin'):
                for e in range(2):
                    vv = nvoic if (push and bb == b - 1 and e == 1) else voic
                    for j, n in enumerate(vv + [vv[0] + 12]):
                        note('comp', 0, n, tb + e * tpq // 2 + j * 12, tpq // 2 - 20, 70 + rnd.randint(-8, 8) + (15 if st == 'rock' else 0))
            elif st == 'vallenato':
                note('comp', 0, voic[0] - 12 + 12, tb, tpq // 2 - 30, 60)
                for n in voic: note('comp', 0, n + 12, tb + tpq // 2, tpq // 2 - 30, 72)
            elif st == 'jazz':
                if bb % 2 == 0:
                    for n in voic: note('comp', 0, n + 12, tb + (tpq // 3 if rnd.random() < .4 else 0), tpq - 40, 64)
            else:
                for j, n in enumerate(voic * 2):
                    note('comp', 0, n + (12 if j >= len(voic) else 0), tb + j * tpq // (2 * len(voic)) * 2 // 2, tpq // 2, 58)
            # bajo: raíz, quinta y nota de aproximación cromática hacia el siguiente acorde
            broot = 36 + r % 12
            if bb == 0: note('bass', 1, broot, tb, tpq - 30, 92)
            elif bb == b - 1 and nxt != r:
                tgt = 36 + nxt % 12; ap = tgt - 1 if tgt > broot else tgt + 1
                note('bass', 1, broot + 7 if b > 1 else broot, tb, tpq // 2 - 20, 80); note('bass', 1, tgt if push else ap, tb + tpq // 2, tpq // 2 - 20, 78)
            else: note('bass', 1, broot + (7 if bb % 2 else 0), tb, tpq - 30, 85)
            # batería (sin batería en los primeros 8 tiempos)
            if beat + bb < 8: continue
            note('drums', 9, 36, tb, 60, 100 if bb % 2 == 0 else 70)
            if bb % 2 == 1: note('drums', 9, 38 if st != 'vallenato' else 69, tb, 60, 90)
            for e in range(2): note('drums', 9, 42 if st != 'vallenato' else 82, tb + e * tpq // 2, 40, 60)
        beat += b
    # melodía: paseo por la escala con notas de paso; notas largas en tiempos fuertes tienden a ser del acorde
    t = 0; end = beat * tpq; m = 72 + tonic % 12 if 72 + tonic % 12 < 80 else 60 + tonic % 12; idx = 0
    deg = lambda n: (n - tonic) % 12
    while t < end - tpq:
        cur = next(x for x in truth if x[0] * tpq <= t < x[1] * tpq)
        r, q = parse(cur[2]); tones = [(r + iv) % 12 for iv in QI[q]]
        dur = rnd.choice([tpq // 2, tpq // 2, tpq, tpq * 2]) if t % tpq == 0 else tpq // 2
        if dur >= tpq:  # nota larga: del acorde
            cands = [n for n in range(m - 5, m + 6) if n % 12 in tones]
        else:
            cands = [n for n in range(m - 3, m + 4) if deg(n) in scale]
        m = min(cands, key=lambda n: abs(n - m) + rnd.random() * 3) if cands else m
        m = max(64, min(84, m))
        if rnd.random() > 0.1: note('lead', 2, m, t, dur - 15, 88)
        t += dur
    for i in range(1, len(truth)):
        if song['style'] in ('pop', 'rock', 'latin') and pushes[i] and parse(truth[i][2])[0] != parse(truth[i - 1][2])[0]:
            truth[i][0] -= 0.5; truth[i - 1][1] -= 0.5
    # tiempo humano: el tempo deriva ±6 % lentamente y cada golpe se adelanta/atrasa unos ms
    A = 0.06; per = 32.0; ph = rnd.random() * 6.28
    def sec(beats):  # integra 60/(bpm*(1+A*sin)) en pasos finos
        n = int(beats * 16); s_ = 0.0
        for k_ in range(n): s_ += (60 / bpm) / 16 / (1 + A * math.sin(2 * math.pi * (k_ / 16) / per + ph))
        return s_ + (beats * 16 - n) * (60 / bpm) / 16 / (1 + A * math.sin(2 * math.pi * beats / per + ph))
    cache = {}
    def sec_c(tk):
        if tk not in cache: cache[tk] = sec(tk / tpq)
        return cache[tk]
    jit = {}
    for n in ev:
        new = []
        for tick, msg in ev[n]:
            if msg.type == 'set_tempo': msg = msg.copy(tempo=480000)
            j = 0
            if msg.type == 'note_on': j = jit.setdefault((n, tick), rnd.gauss(0, 0.010))
            new.append((max(0, int(round((sec_c(tick) + j) * 1000))), msg))
        ev[n] = new
    truth = [[sec(a), sec(b_), c] for a, b_, c in truth]
    beats_s = [sec(k_) for k_ in range(beat)]
    for n, tr_ in tracks.items():
        last = 0
        for tick, msg in sorted(ev[n], key=lambda x: (x[0], x[1].type == 'note_on')):
            tr_.append(msg.copy(time=tick - last)); last = tick
    return mid, truth, beats_s

meta = []
for i, s in enumerate(SONGS):
    mid, truth, tb = build(s, i)
    mp = f'{OUT}/{s["name"]}.mid'; wp = f'{OUT}/{s["name"]}.wav'
    mid.save(mp)
    subprocess.run(['fluidsynth', '-ni', '-g', '0.7', '-r', '22050', '-F', wp, SF, mp], check=True, capture_output=True)
    meta.append(dict(name=s['name'], wav=wp, truth=truth, bpm=s['bpm'], tb=tb))
json.dump(meta, open(f'{OUT}/truth.json', 'w'), indent=0)
print('ok', [m['name'] for m in meta])
