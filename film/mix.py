# Builds the soundtrack for the film: narration, music loop (ducked under the voice), and sound effects.
import json, subprocess, sys
PLAN = json.load(open('plan.json')); T = PLAN['times']; order = list(T)
start = {}; acc = 0
for s_ in order: start[s_] = acc; acc += T[s_]
total = acc
s4 = start['s4']
G = [0.8, 1.8, 2.9, 5.8, 6.9, 10.6, 11.8, 12.5, 16.9, 17.6, 19.8, 20.8, 25.3, 26.3, 27.8, 28.5, 31.0, 33.4, 34.2]  # chat bubbles in scene 4
sfx = []  # (file, time, volume)
sfx += [('pop', start['s1'] + .3, .35), ('pop', start['s1'] + 1.6, .2), ('whoosh', start['s1'] + 5.2, .55)]
sfx += [('stamp', start['s2'] + at + 1.0, .55) for at in (1.2, 5.0, 7.9)]
sfx += [('riser', start['s3'] - 2.6, .55)]
sfx += [('whoosh', start[s], .45) for s in ('s4', 's5', 's6', 's7', 's8')]
sfx += [('pop', s4 + t, .22) for t in G]
sfx += [('chime', start['s7'] + 2.6, .35), ('chime', start['s7'] + 4.2, .45), ('chime', start['s8'] + .4, .5)]
inputs = []; parts = []
def add(path):
    inputs.extend(['-i', path]); return len(inputs) // 2 - 1
# voice bus
vlabels = []
cues = PLAN['vo']
for s, at in cues:
    i = add(f'audio/k2/{s}.wav'); ms = int(at * 1000)
    parts.append(f'[{i}:a]adelay={ms}|{ms},apad=whole_dur={total}[v{s}]'); vlabels.append(f'[v{s}]')
parts.append(f'{"".join(vlabels)}amix=inputs={len(vlabels)}:normalize=0,volume=1.6[voice]')
parts.append('[voice]asplit=2[voiceout][voicekey]')
# music: loop, fade in/out, duck under the voice
i = add('audio/loop.mp3')
parts.append(f'[{i}:a]aloop=loop=-1:size=2e9,atrim=0:{total},volume=0.32,afade=t=in:d=1.5,afade=t=out:st={total-3}:d=3[mus]')
parts.append('[mus][voicekey]sidechaincompress=threshold=0.03:ratio=6:attack=40:release=400[duck]')
# effects
slabels = []
for n, (f, t, v) in enumerate(sfx):
    i = add(f'audio/{f}.mp3'); ms = int(max(0, t) * 1000)
    parts.append(f'[{i}:a]volume={v},adelay={ms}|{ms},apad=whole_dur={total}[x{n}]'); slabels.append(f'[x{n}]')
parts.append(f'{"".join(slabels)}amix=inputs={len(slabels)}:normalize=0[fx]')
parts.append(f'[voiceout][duck][fx]amix=inputs=3:normalize=0,atrim=0:{total},loudnorm=I=-14:TP=-1.5:LRA=11[out]')
cmd = ['ffmpeg', '-v', 'error', '-y', *inputs, '-filter_complex', ';'.join(parts), '-map', '[out]', '-ar', '48000', '-c:a', 'pcm_s16le', sys.argv[1]]
subprocess.run(cmd, check=True); print('soundtrack', total, 's')
