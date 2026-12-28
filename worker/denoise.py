"""Streaming 16 kHz speech enhancement with the GTCRN ONNX model."""
import wave
import numpy as np
import onnxruntime as ort


def enhance(source, dest, model):
    options = ort.SessionOptions()
    options.intra_op_num_threads = 1
    session = ort.InferenceSession(str(model), options, providers=["CPUExecutionProvider"])
    state = {i.name: np.zeros(i.shape, dtype=np.float32) for i in session.get_inputs()[1:]}
    hop = 256
    window = np.sqrt(np.hanning(513)[:-1])
    previous = tail = np.zeros(hop)
    with wave.open(str(source), "rb") as src, wave.open(str(dest), "wb") as out:
        out.setparams((1, 2, 16000, 0, "NONE", ""))
        # Pad one hop on each end and discard the leading overlap.
        count = 0
        while True:
            data = np.frombuffer(src.readframes(hop), dtype="<i2")
            current = np.pad(data.astype(float)/32768, (0, hop-len(data)))
            spectrum = np.fft.rfft(np.concatenate((previous, current))*window)
            mix = np.stack([spectrum.real, spectrum.imag], axis=-1).astype("f")[None,:,None,:]
            enhanced, *cache = session.run(None, {"mix":mix, **state})
            state = dict(zip(state, cache))
            spec = enhanced[0,:,0]
            block = np.fft.irfft(spec[:,0]+1j*spec[:,1])*window
            if count:
                audio = (block[:hop]+tail)[:count]
                out.writeframesraw(np.clip(audio*32768,-32768,32767).astype("<i2").tobytes())
            if not len(data):
                break
            tail, previous, count = block[hop:], current, len(data)
