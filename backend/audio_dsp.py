"""
LifelineX — Real Audio DSP Noise Filter & SNR Measurement
Applies a 4th-order zero-phase Butterworth voice bandpass filter (220–3400 Hz)
plus a frame-envelope noise gate, and reports real before/after SNR (dB).
"""

import io
import math
import wave
from typing import Dict, Any, Tuple

import numpy as np
from scipy.signal import butter, sosfiltfilt


def _estimate_snr_db(signal: np.ndarray, frame_size: int = 512) -> float:
    """Estimate SNR (dB) comparing top-25% active frames vs bottom-25% noise frames."""
    if signal.size < frame_size * 2:
        return 0.0
    usable = (signal.size // frame_size) * frame_size
    frames = signal[:usable].reshape(-1, frame_size)
    rms = np.sqrt(np.mean(frames ** 2, axis=1) + 1e-12)
    rms_sorted = np.sort(rms)
    q = max(1, rms_sorted.size // 4)
    noise_floor = float(np.mean(rms_sorted[:q])) + 1e-9
    speech_level = float(np.mean(rms_sorted[-q:])) + 1e-9
    return round(20.0 * math.log10(speech_level / noise_floor), 2)


def apply_bandpass(audio: np.ndarray, sr: int, lowcut: float = 220.0, highcut: float = 3400.0) -> np.ndarray:
    nyq = 0.5 * sr
    low = max(0.001, min(lowcut / nyq, 0.9))
    high = max(low + 0.01, min(highcut / nyq, 0.98))
    sos = butter(4, [low, high], btype="bandpass", output="sos")
    return sosfiltfilt(sos, audio)


def apply_noise_gate(audio: np.ndarray, threshold_ratio: float = 0.08, attenuation: float = 0.16) -> np.ndarray:
    max_amp = float(np.max(np.abs(audio))) if audio.size else 0.0
    if max_amp == 0.0:
        return audio
    threshold = max_amp * threshold_ratio
    out = np.copy(audio)
    win = 512
    for i in range(0, audio.size, win):
        chunk = audio[i : i + win]
        if float(np.mean(np.abs(chunk))) < threshold:
            out[i : i + win] = chunk * attenuation
    return out


def denoise_wav_with_metrics(raw_bytes: bytes) -> Tuple[bytes, Dict[str, Any]]:
    """Denoise 16-bit PCM WAV bytes and return (cleaned_bytes, real DSP metrics)."""
    try:
        with io.BytesIO(raw_bytes) as buf:
            with wave.open(buf, "rb") as wf:
                channels = wf.getnchannels()
                width = wf.getsampwidth()
                sr = wf.getframerate()
                frames = wf.readframes(wf.getnframes())

        if width != 2 or not frames:
            return raw_bytes, {
                "processed": False,
                "reason": "Only 16-bit PCM WAV supported for DSP filter",
                "snr_before_db": 0.0,
                "snr_after_db": 0.0,
                "snr_gain_db": 0.0,
                "noise_reduction_pct": 0.0,
                "filter": "passthrough",
            }

        audio = np.frombuffer(frames, dtype=np.int16).astype(np.float32)
        if channels > 1:
            audio = audio.reshape(-1, channels).mean(axis=1)

        snr_before = _estimate_snr_db(audio)
        filtered = apply_bandpass(audio, sr=sr)
        cleaned = apply_noise_gate(filtered)

        max_val = float(np.max(np.abs(cleaned))) if cleaned.size else 0.0
        if max_val > 0.0:
            cleaned = (cleaned / max_val) * 28000.0

        snr_after = _estimate_snr_db(cleaned)
        snr_gain = round(max(0.0, snr_after - snr_before), 2)
        # Convert dB improvement into perceived noise-floor energy reduction %
        reduction_pct = round(min(99.0, max(0.0, (1.0 - (10.0 ** (-snr_gain / 20.0))) * 100.0)), 1)

        cleaned_int16 = np.clip(cleaned, -32768, 32767).astype(np.int16)
        out_buf = io.BytesIO()
        with wave.open(out_buf, "wb") as out_wf:
            out_wf.setnchannels(1)
            out_wf.setsampwidth(2)
            out_wf.setframerate(sr)
            out_wf.writeframes(cleaned_int16.tobytes())

        return out_buf.getvalue(), {
            "processed": True,
            "sample_rate_hz": sr,
            "duration_sec": round(audio.size / float(sr), 2),
            "snr_before_db": snr_before,
            "snr_after_db": snr_after,
            "snr_gain_db": snr_gain,
            "noise_reduction_pct": reduction_pct,
            "filter": "Butterworth 4th-order bandpass (220–3400 Hz) + dynamic noise gate",
        }
    except Exception as exc:
        return raw_bytes, {
            "processed": False,
            "reason": str(exc),
            "snr_before_db": 0.0,
            "snr_after_db": 0.0,
            "snr_gain_db": 0.0,
            "noise_reduction_pct": 0.0,
            "filter": "passthrough",
        }
