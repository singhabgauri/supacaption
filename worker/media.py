import json
import subprocess
import sys
from pathlib import Path

import imageio_ffmpeg

root = Path(__file__).resolve().parent.parent
ffmpeg = imageio_ffmpeg.get_ffmpeg_exe()


def align_onset(audio, word):
    # Look for a sustained rise after a quiet lead-in, in 20 ms windows.
    import numpy as np
    audio.setpos(min(audio.getnframes(), int(word.start * 16000)))
    samples = np.frombuffer(audio.readframes(int(min(2, word.end-word.start)*16000)),
                            dtype="<i2").astype(float)
    count = len(samples)//320
    if count < 6:
        return float(word.start)
    energy = np.sqrt(np.mean(samples[:count*320].reshape(count,320)**2, axis=1))
    loud = energy > energy.max() * .09
    rise = np.flatnonzero(loud[:-1] & loud[1:])
    if len(rise) and rise[0] >= 5 and not loud[:rise[0]].any():
        return round(float(word.start + (rise[0]-2)*.02), 3)
    return float(word.start)


def transcribe():
    import av
    with av.open("source") as container:
        if not container.streams.audio:
            print("[]")
            return
    from faster_whisper import WhisperModel
    model = WhisperModel(str(root / "models/base"), device="cpu", compute_type="int8", cpu_threads=3)
    # Use the container clock, including any delay before the first audio packet.
    subprocess.run([ffmpeg, "-v", "error", "-i", "source", "-vn", "-ac", "1",
                    "-af", "aresample=16000:async=1:first_pts=0", "speech.wav"], check=True)
    segments, _ = model.transcribe("speech.wav", beam_size=1, vad_filter=True, word_timestamps=True)
    import wave
    with wave.open("speech.wav", "rb") as audio:
        print(json.dumps(caption_rows(segments, audio)))


def caption_rows(segments, audio):
    rows = []
    for segment in segments:
        words = segment.words or [segment]
        group = []
        for i, word in enumerate(words):
            group.append(word)
            if (len(group) >= 6 or i == len(words)-1 or word.end-group[0].start >= 3
                    or words[i+1].start - word.end > 0.35):
                tokens = [dict(start=align_onset(audio, w), text=getattr(w, "word", segment.text)) for w in group]
                start = max(rows[-1]["end"] if rows else 0, tokens[0]["start"])
                text = "".join(getattr(w, "word", segment.text) for w in group).strip()
                if text and word.end > start:
                    rows.append(dict(start=start, end=word.end, caption=text, cut=False, tokens=tokens))
                group = []
    return rows


def clean_audio(level):
    cutoff, reduction, floor = {
        "light": (65, 6, -42),
        "balanced": (90, 12, -34),
        "strong": (115, 20, -28),
    }[level]
    # afftdn delays the signal by 1200 samples at 48 kHz. Flush the tail
    # and remove the delay once, after all the cuts have been joined.
    return (f"aresample=48000,highpass=f={cutoff},apad=pad_len=1200,"
            f"afftdn=nr={reduction}:nf={floor}:tn=1:gs=5,"
            "atrim=start_sample=1200,asetpts=PTS-STARTPTS")


VOICE_FILTER = "highpass=f=100,volume=4dB,alimiter=limit=0.95:latency=1:level=0,aresample=48000"


def isolate_voice():
    sys.path.insert(0, str(root / "worker"))
    from denoise import enhance
    subprocess.run([ffmpeg, "-v", "error", "-nostdin", "-i", "source", "-vn",
                    "-af", "aresample=16000:async=1:first_pts=0,highpass=f=110",
                    "-ac", "1", "voice-input.wav"], check=True)
    enhance("voice-input.wav", "voice.wav", root / "models/gtcrn_simple.onnx")


def listen():
    # Copy video frames so the editor can seek on the original, uncut timeline.
    level = Path("noise.txt").read_text().strip()
    cmd = [ffmpeg, "-v", "error", "-nostdin", "-i", "source"]
    if level == "voice":
        isolate_voice()
        cmd += ["-i", "voice.wav", "-map", "0:v:0", "-map", "1:a:0", "-af", VOICE_FILTER]
    else:
        cmd += ["-map", "0:v:0", "-map", "0:a:0", "-af",
                "aresample=async=1:first_pts=0," + clean_audio(level)]
    subprocess.run(cmd + ["-c:v", "copy", "-c:a", "aac", "edited.mp4"], check=True)


def render():
    import av
    with av.open("source") as container:
        audio = bool(container.streams.audio)
    level = Path("noise.txt").read_text().strip() if Path("noise.txt").exists() else "off"
    isolate = audio and level == "voice"
    if isolate:
        isolate_voice()
    audio_source = "1:a" if isolate else "0:a"
    cuts = json.loads(Path("cuts.json").read_text())
    intervals = []
    cursor = 0
    for start, end in cuts:
        if start > cursor:
            intervals.append((cursor, start))
        cursor = end
    intervals.append((cursor, None))
    filters = []
    inputs = ""
    for i, (start, end) in enumerate(intervals):
        span = f"start={start}" + (f":end={end}" if end else "")
        filters.append(f"[0:v]trim={span},setpts=PTS-STARTPTS[v{i}]")
        inputs += f"[v{i}]"
        if audio:
            filters.append(f"[{audio_source}]aresample=async=1:first_pts=0,atrim={span},asetpts=PTS-STARTPTS[a{i}]")
            inputs += f"[a{i}]"
    filters.append(inputs + f"concat=n={len(intervals)}:v=1:a={int(audio)}[joined]" + ("[sound]" if audio else ""))
    style = "FontName=Arial,FontSize=22,Bold=1,Outline=2,Shadow=0,MarginV=38,Alignment=2"
    if Path("portrait").exists():
        size = round(float(Path("portrait").read_text()) * 25, 2)
        style = f"FontName=Arial,FontSize={size},Bold=1,Outline=1,Shadow=0,MarginV=38,Alignment=2,WrapStyle=2"
    subtitle_filter = "ass=captions.ass" if Path("captions.ass").exists() else (
                   f"subtitles=captions.srt:force_style='{style}'")
    cmd = [ffmpeg, "-nostdin", "-v", "error", "-i", "source"]
    if isolate:
        cmd += ["-i", "voice.wav"]
    if Path("layers.ffconcat").exists():
        offset = int(Path("offset").read_text())
        cmd += ["-f", "concat", "-safe", "0", "-i", "layers.ffconcat"]
        filters.append("[joined]pad=ceil(iw/2)*2:ceil(ih/2)*2[base]")
        layer = 2 if isolate else 1
        filters.append(f"[base][{layer}:v]overlay=0:{offset}:eof_action=repeat[out]")
    else:
        filters.append("[joined]pad=ceil(iw/2)*2:ceil(ih/2)*2," + subtitle_filter + "[out]")
    sound = "[sound]"
    if isolate:
        filters.append("[sound]" + VOICE_FILTER + "[clean]")
        sound = "[clean]"
    elif audio and level != "off":
        filters.append("[sound]" + clean_audio(level) + "[clean]")
        sound = "[clean]"
    cmd += ["-filter_complex", ";".join(filters), "-map", "[out]"]
    if audio:
        cmd += ["-map", sound, "-c:a", "aac"]
    subprocess.run(cmd + ["-c:v", "libx264", "-threads", "3", "-preset", "veryfast",
                          "-pix_fmt", "yuv420p", "-movflags", "+faststart", "edited.mp4"], check=True)


if __name__ == "__main__":
    {"transcribe": transcribe, "export": render, "listen": listen}[sys.argv[1]]()






