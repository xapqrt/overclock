#!/usr/bin/env python3
"""Generate OVERCLOCK's spoken dialogue offline (docs/AUDIO_DIRECTION.md "Voice").

Engine: Kokoro-82M (weights Apache-2.0, hexgrad) through kokoro-onnx (MIT), ONNX model files from the kokoro-onnx
release "model-files-v1.0". espeak-ng (bundled by espeakng-loader) is used for phonemes at generation time only; it is
not shipped with the game. ffmpeg applies a per-character treatment and encodes Ogg Opus.

Usage:
  python3 -m venv /tmp/tts/venv && /tmp/tts/venv/bin/pip install kokoro-onnx soundfile
  curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
  curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
  node tools/voice/dump-lines.mjs > /tmp/lines.json
  /tmp/tts/venv/bin/python tools/voice/generate.py /tmp/lines.json --models /tmp/tts/models

Only lines whose id has no file yet are synthesized (use --force to redo all). Writes public/assets/voice/*.ogg and
public/assets/voice/manifest.json.
"""
import argparse
import json
import os
import re
import subprocess
import sys
import tempfile

import soundfile as sf
from kokoro_onnx import Kokoro

OUT = os.path.join(os.path.dirname(__file__), '..', '..', 'public', 'assets', 'voice')

# Character voices. Treatments are ffmpeg -af chains applied after synthesis.
CAST = {
    # AGENT/7B: dry, measured British male; a little band-limited and compressed like a console speaker.
    'agent': {
        'voice': 'bm_george', 'lang': 'en-gb', 'speed': 0.94,
        'af': 'highpass=f=110,lowpass=f=7800,acompressor=threshold=-20dB:ratio=3:attack=5:release=80',
    },
    # WATCHDOG: slower, lower, metallic supervisor: slight pitch drop, short comb echo, gentle bit reduction.
    'watchdog': {
        'voice': 'am_onyx', 'lang': 'en-us', 'speed': 0.9,
        'af': 'asetrate=24000*0.93,aresample=24000,atempo=1.0753,aecho=0.8:0.55:9|17:0.35|0.22,'
              'acrusher=bits=10:mode=log:aa=1:mix=0.35,highpass=f=140,lowpass=f=6200,'
              'acompressor=threshold=-18dB:ratio=4',
    },
    # MAREN HOLT: warm British female heard through an old voice recorder: telephone band, slow wow.
    # (A mixed-in hiss layer was tried and dropped: the amix path produced near-silent clips.)
    'holt': {
        'voice': 'bf_emma', 'lang': 'en-gb', 'speed': 0.96,
        'af': 'highpass=f=280,lowpass=f=3600,vibrato=f=0.7:d=0.03,acompressor=threshold=-22dB:ratio=3',
    },
}

# Every clip is loudness-normalised so speakers sit at the same level in the mix (single-pass EBU R128).
NORM = 'loudnorm=I=-19:TP=-2:LRA=9,alimiter=limit=0.89'

# Pronunciation fixes for the TTS (subtitles keep the original text).
SAY = [
    (re.compile(r'\bD-0(\d)\b'), lambda m: 'D zero ' + ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'][int(m.group(1))]),
    (re.compile(r'\bWREN\b'), lambda m: 'Wren'),
]


def spoken(text):
    for rx, fn in SAY:
        text = rx.sub(fn, text)
    return text


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('lines')
    ap.add_argument('--models', default='/tmp/tts/models')
    ap.add_argument('--force', action='store_true')
    args = ap.parse_args()

    lines = json.load(open(args.lines))
    os.makedirs(OUT, exist_ok=True)
    man_path = os.path.join(OUT, 'manifest.json')
    manifest = {'lines': {}}
    if os.path.exists(man_path) and not args.force:
        manifest = json.load(open(man_path))
    kokoro = Kokoro(os.path.join(args.models, 'kokoro-v1.0.onnx'), os.path.join(args.models, 'voices-v1.0.bin'))

    wanted = set()
    made = 0
    for l in lines:
        sid, speaker, text = l['id'], l['speaker'], l['text']
        wanted.add(sid)
        cast = CAST[speaker]
        fname = f'{sid}.ogg'
        path = os.path.join(OUT, fname)
        if not args.force and sid in manifest['lines'] and os.path.exists(path):
            continue
        samples, sr = kokoro.create(spoken(text), voice=cast['voice'], speed=cast['speed'], lang=cast['lang'])
        with tempfile.TemporaryDirectory() as td:
            wav = os.path.join(td, 'raw.wav')
            sf.write(wav, samples, sr)
            af = cast['af'] + ',apad=pad_dur=0.12,' + NORM
            cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-i', wav]
            if cast.get('hiss'):
                cmd += ['-f', 'lavfi', '-i', f'anoisesrc=color=pink:amplitude={cast["hiss"]}:sample_rate={sr}']
                af = f'[0:a]{cast["af"]}[v];[1:a]highpass=f=900,lowpass=f=5000[n];[v][n]amix=inputs=2:duration=first:weights=1 1,apad=pad_dur=0.12,' + NORM
                cmd += ['-filter_complex', af]
            else:
                cmd += ['-af', af]
            cmd += ['-ac', '1', '-ar', '24000', '-c:a', 'libopus', '-b:a', '28k', path]
            subprocess.run(cmd, check=True)
        dur = float(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path],
                                   capture_output=True, text=True, check=True).stdout.strip())
        manifest['lines'][sid] = {'file': fname, 'dur': round(dur, 3), 'speaker': speaker, 'text': text}
        made += 1
        print(f'{made:4d} {speaker:9s} {dur:5.2f}s {text[:70]}', flush=True)

    # Drop clips for lines no longer in the script
    for sid in list(manifest['lines']):
        if sid not in wanted:
            f = os.path.join(OUT, manifest['lines'][sid]['file'])
            if os.path.exists(f):
                os.remove(f)
            del manifest['lines'][sid]
    manifest['engine'] = 'Kokoro-82M (Apache-2.0) via kokoro-onnx 0.6.1 (MIT), model-files-v1.0; ffmpeg treatment'
    manifest['cast'] = {k: v['voice'] for k, v in CAST.items()}
    json.dump(manifest, open(man_path, 'w'), indent=1, sort_keys=True)
    print(f'done: {made} new, {len(manifest["lines"])} total', file=sys.stderr)


if __name__ == '__main__':
    main()
