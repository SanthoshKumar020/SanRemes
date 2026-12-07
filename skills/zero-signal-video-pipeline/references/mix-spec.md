# Mix spec

- 48kHz / 24-bit throughout.
- Dialogue anchored at −16 to −14 LUFS integrated.
- Music bed normalized to −23 LUFS, then sidechain-ducked 6–12 dB
  under speech.
- One shared light reverb and one continuous room tone under the
  whole edit.
- EQ voices: high-pass at 80Hz, cut 6–10kHz harshness, compress
  3:1–4:1.
- True peak ≤ −1 dBTP.
- Verify with `scripts/mix-check.py` against ffmpeg loudnorm output.
