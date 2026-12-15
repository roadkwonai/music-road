"""Prepare the pinned YuE2-RS-FTW-4.6B v2 model for the installed YuE2 MLX runtime.

Usage: ``python yue_ftw_setup.py <ftw-root> <yue-mlx-root>``.  The caller must be the
YuE2 MLX virtual environment.  stdout is JSONL for the setup UI.
"""
from __future__ import annotations

import json
import os
from pathlib import Path
import shutil
import sys
import threading
import time

import yue_ftw_runtime as ftw
from yue_mlx_setup import backup_invalid_models, emit, run, runtime_env


RUNTIME = str(Path(__file__).with_name("yue_ftw_runtime.py"))


def models_valid(models: Path):
    """Check the converted weights alone, so a decoder or Metal problem never condemns them."""
    from lyra.conversion import verify_conversion
    try:
        return "8bit" in verify_conversion(models)["precisions"]
    except (OSError, ValueError):
        return False


def doctor(models: Path, vae: Path, env):
    report = json.loads(run([sys.executable, RUNTIME, "-m", "lyra.cli", "doctor", "--model", str(models),
                             "--vae", str(vae), "--verify-hashes"], env=env))
    if report.get("status") != "pass":
        raise RuntimeError("FTW v2 엔진 점검에 실패했습니다.")
    return report


def report_progress(source: Path, done: threading.Event):
    total = sum(size for _, size, _ in ftw.SOURCE_FILES.values())
    while not done.wait(2):
        got = 0
        for file in source.rglob("*"):
            try:
                got += file.stat().st_size if file.is_file() else 0
            except OSError:  # a partial file was just renamed
                pass
        try:
            emit(type="progress", step="models", bytes=min(got, total), total=total)
        except OSError:  # the app is gone; a retry must not race this download
            os._exit(1)


def download(root: Path) -> Path:
    """Fetch the pinned files and lay them out as the runtime's checkpoint tree."""
    from huggingface_hub import snapshot_download
    source, checkpoint = root / "source", root / "checkpoint"
    done = threading.Event()
    threading.Thread(target=report_progress, args=(source, done), daemon=True).start()
    try:
        snapshot_download(ftw.MODEL_REPO, revision=ftw.MODEL_REVISION, local_dir=source,
                          allow_patterns=[path for path, _, _ in ftw.SOURCE_FILES.values()])
    finally:
        done.set()
    shutil.rmtree(checkpoint, ignore_errors=True)
    for name, (path, _, _) in ftw.SOURCE_FILES.items():
        target = checkpoint / name
        target.parent.mkdir(parents=True, exist_ok=True)
        try:
            os.link(source / path, target)
        except OSError:  # exFAT and network drives have no hard links
            shutil.copy2(source / path, target)
    return checkpoint


def main(argv=None):
    args = list(sys.argv[1:] if argv is None else argv)
    if len(args) != 2:
        raise ValueError("사용법: yue_ftw_setup.py <ftw-root> <yue-mlx-root>")
    root, base = (Path(arg).expanduser().resolve() for arg in args)
    saved = json.loads((base / "paths.json").read_text(encoding="utf-8"))
    vae = Path(saved["vae"])
    env = runtime_env(base)
    # The caller gives no PYTHONPATH; this process imports the installed runtime too.
    sys.path[:0] = env["PYTHONPATH"].split(os.pathsep)
    ftw.apply()
    root.mkdir(parents=True, exist_ok=True)
    models = root / "models"

    emit(type="step", step="models", status="run")
    if models_valid(models):
        emit(type="step", step="models", status="done", detail="기존 검증 대상 재사용")
    else:
        backup_invalid_models(models)
        emit(type="log", message="FTW v2 원본 모델(약 9.3GB)을 받아 MLX 8bit 형식으로 준비합니다.")
        # Conversion checks the size and SHA-256 of every source file before it writes.
        from lyra.conversion import prepare
        prepare(download(root), models, precision="8bit")
        emit(type="step", step="models", status="done")
    emit(type="step", step="verify", status="run")
    report = doctor(models, vae, env)
    # The converted files hold every weight, so the 9.3GB original is not needed again.
    for name in ("checkpoint", "source", "hf-cache"):
        shutil.rmtree(root / name, ignore_errors=True)
    value = {
        "schema": 1, "model": str(models), "vae": str(vae), "precision": "8bit",
        "source": {**saved["source"], "modelRepo": ftw.MODEL_REPO, "modelRevision": ftw.MODEL_REVISION},
        "doctor": report, "installedAt": time.strftime("%Y-%m-%dT%H:%M:%S"),
    }
    temporary = root / f".paths.{os.getpid()}.tmp"
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    temporary.replace(root / "paths.json")
    emit(type="step", step="verify", status="done")
    emit(type="done", model=str(models), vae=str(vae))
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except Exception as error:  # noqa: BLE001
        emit(type="error", message=f"{type(error).__name__}: {error}")
        raise SystemExit(1)
