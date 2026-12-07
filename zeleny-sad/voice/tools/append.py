"""Add newly recorded pieces to the first pack without recording everything again.

Usage: append.py clipsdir public/voice

clipsdir: the output of gen.py for a short list (manifest.json + <id>.wav). The pieces are encoded
like pack.py does and appended to pack 0 (the sentences without numbers, downloaded first);
the pack gets a new name (its hash), voice.json points to it. Pieces already in voice.json are skipped,
unless REPLACE=1: then they point to the new recording (a better take of the same sentence).
"""
import json, os, subprocess, sys, hashlib

REPLACE = os.environ.get('REPLACE') == '1'

src, dst = sys.argv[1], sys.argv[2]
man = json.load(open(f'{src}/manifest.json'))
index = json.load(open(f'{dst}/voice.json'))
old_name = index['packs'][0]
blob = bytearray(open(f'{dst}/{old_name}', 'rb').read())
added = 0
for u in man:
    if u['key'] in index['clips'] and not REPLACE:
        continue
    wav, mp3 = f"{src}/{u['id']}.wav", f"{src}/{u['id']}.mp3"
    # The same encoding as pack.py: 24 kHz mono, 40 kbit/s, no headers, so pieces join cleanly.
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '40k',
                    '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', mp3], check=True)
    data = open(mp3, 'rb').read()
    index['clips'][u['key']] = [0, len(blob), len(data)]
    blob += data
    added += 1
if not added:
    sys.exit('nothing new')
name = f"pack-{hashlib.sha256(blob).hexdigest()[:12]}.txt"
open(f'{dst}/{name}', 'wb').write(blob)
os.remove(f'{dst}/{old_name}')
index['packs'][0] = name
json.dump(index, open(f'{dst}/voice.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(f'{added} pieces added; pack 0: {old_name} -> {name}, {len(blob) // 1024} KB')
