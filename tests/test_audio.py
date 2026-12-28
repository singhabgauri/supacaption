"""Run with the worker Python environment, e.g. python tests/test_audio.py."""
import importlib.util
import subprocess
import unittest
from pathlib import Path
import numpy as np

spec = importlib.util.spec_from_file_location("media", Path(__file__).resolve().parents[1]/"worker/media.py")
media = importlib.util.module_from_spec(spec)
spec.loader.exec_module(media)


class NoiseReduction(unittest.TestCase):
    @unittest.skipUnless((media.root / "models/gtcrn_simple.onnx").exists(), "Run setup_voice.py first")
    def test_voice_isolation_keeps_partial_final_hop(self):
        import tempfile
        import wave
        spec = importlib.util.spec_from_file_location("denoise", media.root / "worker/denoise.py")
        denoise = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(denoise)
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "in.wav"
            dest = Path(folder) / "out.wav"
            with wave.open(str(source), "wb") as wav:
                wav.setparams((1, 2, 16000, 0, "NONE", ""))
                wav.writeframes(bytes(2 * 16037))
            denoise.enhance(source, dest, media.root / "models/gtcrn_simple.onnx")
            with wave.open(str(dest), "rb") as wav:
                self.assertEqual(wav.getnframes(), 16037)
                self.assertEqual(wav.getframerate(), 16000)

    def test_rumble_and_timing(self):
        t = np.arange(96000)/48000
        source = (.06*np.sin(2*np.pi*45*t)).astype("f")
        source[60000] = 1
        original = np.std(source[12000:48000])
        for mode in ("light","balanced","strong"):
            with self.subTest(mode=mode):
                data = subprocess.check_output([
                    media.ffmpeg,"-v","error","-f","f32le","-ar","48000","-i","-",
                    "-af",media.clean_audio(mode),"-f","f32le","-"
                ], input=source.tobytes())
                result = np.frombuffer(data,"f")
                self.assertEqual(len(result),len(source))
                self.assertEqual(result.argmax(),60000)
                self.assertLess(np.std(result[12000:48000]),original*.6)


if __name__ == "__main__":
    unittest.main()
