"""Run the pinned YuE2 MLX runtime with the YuE2-RS-FTW-4.6B v2 weights.

Usage: ``python yue_ftw_runtime.py (-m MODULE | SCRIPT) [ARGS...]``.

FTW v2 is YuE2-3B grown from 28 to 38 layers; everything else is identical.  The
installed YuE2 runtime stays untouched: this process only swaps its content pins
and layer count in memory, so every integrity check still runs, against FTW v2.
"""
from __future__ import annotations

import runpy
import sys


MODEL_REPO = "goldhub/YuE2-RS-FTW-4.6B_v2"
MODEL_REVISION = "989cd2a56cdf68c3c4eb0da0831c5e0cdafa1f59"
LAYERS = 38
# Checkpoint name -> (path in the published repository, bytes, SHA-256).
SOURCE_FILES = {
    "config.json": ("config.json", 958, "8661be8f01a6b4a62de1cf14e6c29d322d1e58f916487041a74446d41955b716"),
    "qwen.tiktoken": ("qwen.tiktoken", 2561218, "b2b1b8dfb5cc5f024bafc373121c6aba3f66f9a5a0269e243470a1de16a33186"),
    "weights_manifest.json": ("weights_manifest.json", 178, "5e16f5968d331752028adadbab23799a4c43e7adf1d8868c66802f543a5bb428"),
    "model.safetensors": ("model.safetensors", 9274907648, "931726c912d105c115645e6428e49fd53b5c878eff212796212dd2e9ecceadca"),
    "LICENSE": ("LICENSE", 20850, "e66c269d4819aaab34b49ef5220c4ddab6756f21bb5180761a4eb8561f2b7bbd"),
    "THIRD_PARTY_NOTICES.md": ("base/THIRD_PARTY_NOTICES.md", 793, "14d3fd9f6fee86b4260b69b0979735b99ffec8c6b4db254567047a4215cd9af3"),
    "licenses/SnakeBeta-NVIDIA-MIT.txt": ("base/licenses/SnakeBeta-NVIDIA-MIT.txt", 1076, "da9858d516047d82096d01c112a61bd67f26d289039464d668a1d45f91738ecc"),
    "licenses/stable-audio-tools-MIT.txt": ("base/licenses/stable-audio-tools-MIT.txt", 1069, "a1fac33b7bcd791b74fb33aeb439f825e7277e239fc119fb7d2ab6f084a0c101"),
}


def apply():
    """Pin the imported runtime to FTW v2. Must run before lyra.pipeline is imported."""
    from lyra import conversion
    conversion.MODEL_REPO = MODEL_REPO
    conversion.MODEL_REVISION = MODEL_REVISION
    conversion._GENERATOR_SOURCE_FILES = {
        name: {"bytes": size, "sha256": digest} for name, (_, size, digest) in SOURCE_FILES.items()
    }
    base_layers = conversion._EXPECTED_CONFIG["num_hidden_layers"]
    conversion._EXPECTED_CONFIG["num_hidden_layers"] = LAYERS

    from lyra import ar
    validate = ar._validate_protocol_config

    def validate_ftw(config):
        if config.get("num_hidden_layers") != LAYERS:
            raise ValueError(f"Incompatible FTW v2 config: expected {LAYERS} layers")
        validate({**config, "num_hidden_layers": base_layers})

    ar._validate_protocol_config = validate_ftw


def main():
    args = sys.argv[1:]
    if not args or args == ["-m"]:
        raise SystemExit("usage: yue_ftw_runtime.py (-m MODULE | SCRIPT) [ARGS...]")
    apply()
    if args[0] == "-m":
        sys.argv = args[1:]
        runpy.run_module(args[1], run_name="__main__", alter_sys=True)
    else:
        sys.argv = args
        runpy.run_path(args[0], run_name="__main__")


if __name__ == "__main__":
    main()
