# SupaStudio

Choose a video to transcribe speech locally with Faster-Whisper Base (CPU INT8). Review caption text, cut or restore lines, then download a retimed SRT or a captioned H.264 MP4. Cuts remove the matching audio and video. The source stays unchanged.

## Windows setup

Use Node.js 24 and Python 3.11. In PowerShell at the repository root run these commands on a fresh clone.

```powershell
npm ci
py -3.11 -m venv .venv
.venv\Scripts\python.exe -m pip install -r worker/requirements.txt
.venv\Scripts\python.exe worker/setup_model.py
.venv\Scripts\python.exe worker/setup_voice.py
npm run dev -- --hostname 127.0.0.1 --port 3010
```

Open http://127.0.0.1:3010. Initial setup downloads model weights and FFmpeg. The editor requires no API keys. Use only on localhost. The browser sends the video to the local Next.js server for each action. Temporary processing files are cleaned up after each request.

## Voice isolation

Run worker/setup_voice.py once with the project Python to download the
[GTCRN model from sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/speech-enhancement-models).
Select Noise reduction → Voice isolation and wait for Processed audio. This mode enhances
speech locally in mono and may reduce music or soften speech. Switch between Original audio and Processed audio to compare at the same timestamp. Export uses the selected noise reduction setting. The transcript and timestamps are unchanged.

## Editing

Use **Caption style → Apply to** to style all captions, one caption or one word.
Individual changes override just the properties you edit. Reset removes overrides
for the selected scope. Word styles follow word positions within the caption.

Motion & emphasis controls entrance animations, gradients and spoken-word color.
Effects includes shadow, glow and rounded background boxes. Set the corner
radius to zero for square corners. Adjust line alignment and spacing under
Spacing & alignment. Word timing is estimated when an SRT has no word timestamps.

The browser draws transparent caption frames for the local FFmpeg worker.
Video and effects together must fit the 256 MB request limit. MP4 includes the
visual effects. SRT contains plain text and timing only.

- Choose a short browser-compatible video under 256 MB. Wait for local transcription or import an SRT after processing.
- Click a timestamp to seek. Change caption text to correct spelling. Cut removes the whole timed interval. Restore reverses the cut.
- Export uses the edited timeline even while previewing Original. Keep at least one nonempty caption. Up to 100 cut lines per export, 30 minute processing timeout per job. Use short clips on low-memory machines.
- Save downloads before refreshing. Projects are held in memory.

## Development

Run `npm test`, `npm run lint` and `npm run build`. The Next.js route in src/app/api/media starts worker/media.py. Editor code lives in src/features/editor. The old paid API code in legacy is inactive.
