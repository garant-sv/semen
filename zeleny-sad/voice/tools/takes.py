"""Several takes of a few phrases, to pick the liveliest by ear or by numbers:
takes.py phrases.json outdir [rates]   (rates like 1.0,0.9 times the model's own speed; every take differs a bit)
Writes <clip id>-r<rate>-<n>.wav, finished the same way as gen.py, and takes.json."""
import json, os, sys
import soundfile as sf
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from gen import SR, SPEAKER_ID, Vosk, clip_id, finish, fix
from norm import spell

TAKES = int(os.environ.get('TAKES', '4'))

if __name__ == '__main__':
    units = json.load(open(sys.argv[1]))
    out = sys.argv[2]
    rates = [float(x) for x in (sys.argv[3] if len(sys.argv) > 3 else '1.0').split(',')]
    os.makedirs(out, exist_ok=True)
    v = Vosk()
    base = v.model.config['inference'].get('speech_rate', 1.0)
    done = []
    for u in units:
        say = fix(spell(u['text']))
        cid = clip_id(u['key'])
        text = v.prepare(say)
        for r in rates:
            for n in range(TAKES):
                a = v.synth.synth_audio(text, SPEAKER_ID, speech_rate=base * r).astype('float32') / 32768
                name = f'{cid}-r{r}-{n}.wav'
                sf.write(f'{out}/{name}', finish(a), SR)
                done.append({**u, 'say': say, 'id': cid, 'rate': r, 'take': n, 'file': name})
        print(u['text'], flush=True)
    json.dump(done, open(f'{out}/takes.json', 'w'), ensure_ascii=False, indent=0)
