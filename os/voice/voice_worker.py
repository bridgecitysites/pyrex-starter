"""Pyrex's local voice: ears (faster-whisper) and voice (Kokoro), both running on this PC.

The Bridge starts this once and talks to it over stdin/stdout, one JSON object per line, so the
models load once and stay warm:
  {"id": 1, "op": "ping"}                              -> {"id": 1, "ok": true, "stt": bool, "tts": bool}
  {"id": 2, "op": "stt", "path": "C:/.../in.webm"}     -> {"id": 2, "ok": true, "text": "..."}
  {"id": 3, "op": "tts", "text": "...", "out": "...wav"} -> {"id": 3, "ok": true, "path": "...wav"}
Nothing leaves the machine. Packages: see docs/security/voice-packages.md.
"""
import json
import os
import sys

WHISPER_MODEL = os.environ.get("PYREX_WHISPER_MODEL", "base.en")
KOKORO_VOICE = os.environ.get("PYREX_KOKORO_VOICE", "af_heart")

_whisper = None
_kokoro = None


def have(mod):
    try:
        __import__(mod)
        return True
    except Exception:
        return False


def whisper():
    global _whisper
    if _whisper is None:
        _av_compat()
        from faster_whisper import WhisperModel
        _whisper = WhisperModel(WHISPER_MODEL, device="cpu", compute_type="int8")
    return _whisper


def kokoro():
    global _kokoro
    if _kokoro is None:
        from kokoro import KPipeline
        _kokoro = KPipeline(lang_code="a")  # American English
    return _kokoro


def _av_compat():
    """faster-whisper 1.2.1 opens audio with av.open(..., metadata_errors="ignore"), an argument newer PyAV
    releases removed (the owner hit "open() got an unexpected keyword argument 'metadata_errors'"). Drop it."""
    try:
        import av
        if getattr(av.open, "_pyrex_compat", False):
            return
        orig = av.open
        def open_compat(*args, **kwargs):
            try:
                return orig(*args, **kwargs)
            except TypeError as e:
                if "metadata_errors" in str(e):
                    kwargs.pop("metadata_errors", None)
                    return orig(*args, **kwargs)
                raise
        open_compat._pyrex_compat = True
        av.open = open_compat
    except Exception:
        pass


def stt(path):
    segments, _info = whisper().transcribe(path, vad_filter=True, beam_size=1)
    return "".join(s.text for s in segments).strip()


_piper = {}


def piper_tts(text, out, model):
    """A Piper voice model (.onnx plus its .onnx.json) the person uploaded in Settings -> Voice."""
    try:
        from piper import PiperVoice
    except Exception:
        raise RuntimeError("Piper isn't installed. In a terminal: py -m pip install piper-tts (then restart Pyrex).")
    import wave
    if model not in _piper:
        _piper[model] = PiperVoice.load(model)
    with wave.open(out, "wb") as w:
        _piper[model].synthesize_wav(text, w) if hasattr(_piper[model], "synthesize_wav") else _piper[model].synthesize(text, w)
    return out


def voice_pack(path):
    """A Kokoro voice pack (.pt): read as plain tensors only (weights_only), so a file can't run code."""
    import torch
    return torch.load(path, map_location="cpu", weights_only=True)


def tts(text, out, voice="", engine="kokoro"):
    import numpy as np
    import soundfile as sf
    if engine == "piper" and voice:
        return piper_tts(text, out, voice)
    v = voice_pack(voice) if voice and voice.lower().endswith(".pt") else KOKORO_VOICE
    chunks = [audio for _gs, _ps, audio in kokoro()(text, voice=v)]
    if not chunks:
        raise RuntimeError("Kokoro returned no audio")
    sf.write(out, np.concatenate([np.asarray(c) for c in chunks]), 24000)
    return out


def main():
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
        except ValueError:
            continue
        rid = req.get("id")
        try:
            op = req.get("op")
            if op == "ping":
                res = {"ok": True, "stt": have("faster_whisper"), "tts": have("kokoro") and have("soundfile")}
            elif op == "stt":
                res = {"ok": True, "text": stt(req["path"])}
            elif op == "tts":
                res = {"ok": True, "path": tts(req["text"][:2000], req["out"], req.get("voice") or "", req.get("engine") or "kokoro")}
            else:
                res = {"ok": False, "error": "unknown op"}
        except Exception as e:  # report, keep serving
            res = {"ok": False, "error": f"{type(e).__name__}: {e}"[:500]}
        res["id"] = rid
        sys.stdout.write(json.dumps(res) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
