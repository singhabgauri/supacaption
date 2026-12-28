"""Download the speech model once. Media is never sent to the model host."""
import hashlib
from pathlib import Path
from urllib.request import urlopen

URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/speech-enhancement-models/gtcrn_simple.onnx"
SHA256 = "e77603ac0c23dac3227dd2d7135b3a585cbee2679048aecfa886657d3ae1b534"


def install():
    path = Path(__file__).resolve().parent.parent / "models/gtcrn_simple.onnx"
    if path.exists() and hashlib.sha256(path.read_bytes()).hexdigest() == SHA256:
        return
    with urlopen(URL, timeout=90) as response:
        data = response.read(8 * 1024 * 1024)
    if hashlib.sha256(data).hexdigest() != SHA256:
        raise ValueError("Voice model download did not match the expected file.")
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(data)


if __name__ == "__main__":
    install()
