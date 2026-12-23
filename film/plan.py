# One timing plan for the film, the captions and the soundtrack.
import json, subprocess, re
TIMES = {"s1": 8.5, "s2": 12, "s3": 9.5, "s4": 37, "s5": 8, "s6": 9, "s7": 9, "s8": 8.5}
ORDER = list(TIMES)
VO = [  # (clip, scene, seconds into scene)
  ("s1", "s1", .3), ("s1b", "s1", 5.3), ("s2", "s2", .4), ("s3", "s3", 1.0),
  ("s4a", "s4", 1.9), ("s4b", "s4", 6.0), ("s4c", "s4", 10.8), ("s4c2", "s4", 16.6), ("s4d", "s4", 20.0), ("s4e", "s4", 25.3), ("s4f", "s4", 30.6),
  ("s5", "s5", .5), ("s6", "s6", .4), ("s7", "s7", .3), ("s8", "s8", .4),
]
def starts():
    out, acc = {}, 0
    for s in ORDER: out[s] = acc; acc += TIMES[s]
    return out, acc
def dur(f): return float(subprocess.run(['ffprobe','-v','error','-show_entries','format=duration','-of','csv=p=0',f],capture_output=True,text=True).stdout)
if __name__ == '__main__':
    st, total = starts(); text = json.load(open('vo2.json')); caps = []
    for clip, scene, off in VO:
        t0 = st[scene] + off; d = dur(f'audio/k2/{clip}.wav')
        # captions: short phrases, timed by their share of the line's characters
        words = text[clip].split(); chunks, cur = [], []
        for w in words:
            cur.append(w)
            if len(cur) >= 6 or re.search(r'[.,?!:]$', w) and len(cur) >= 2: chunks.append(' '.join(cur)); cur = []
        if cur: chunks.append(' '.join(cur))
        total_chars = sum(len(c) + 1 for c in chunks); t = t0
        for c in chunks:
            cd = d * (len(c) + 1) / total_chars; caps.append([round(t, 2), round(t + cd, 2), c]); t += cd
    open('/tmp/claude-0/s/984230491647/scratchpad/plan.js', 'w').write(f'window.TIMES = {json.dumps(TIMES)};\nwindow.CAPS = {json.dumps(caps)};\n')
    json.dump({'times': TIMES, 'vo': [[c, st[s] + o] for c, s, o in VO], 'total': total}, open('plan.json', 'w'), indent=1)
    print('total', total, 'captions', len(caps))
