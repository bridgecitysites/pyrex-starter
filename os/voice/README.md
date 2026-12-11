# voice

`voice_worker.py`: Pyrex's local ears (faster-whisper) and voice (Kokoro). The bridge starts it once and keeps the models warm; nothing leaves the PC.

Installed by the installer into `os/voice/.venv` (Python 3.10–3.12), pinned: `faster-whisper==1.2.1`, `kokoro==0.9.4`, `soundfile==0.13.1`. Registry checks: [docs/security/voice-packages.md](../../docs/security/voice-packages.md). Models download from Hugging Face on first use (Whisper `base.en`, Kokoro-82M).
