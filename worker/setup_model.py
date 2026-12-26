import sys
from pathlib import Path
from huggingface_hub import snapshot_download

root = Path(__file__).resolve().parent.parent
snapshot_download("Systran/faster-whisper-base",local_dir=root/"models/base",
                  allow_patterns=["config.json","tokenizer.json","vocabulary.txt","model.bin"])
