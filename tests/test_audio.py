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
