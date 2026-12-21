"""Run SANSA elapsed arithmetic against frozen 0.1 or explicit working next."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
FAMILY = ROOT.parent.parent / "aeonite-org"
RUNNER_SHA256 = "c7e4bf43b617b9e33ccd7678bc42cdaecc8e9cd7a95ac2821b19a93df0ec1340"


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--cts-root", type=Path,
                        default=Path(os.environ.get("AEONITE_CTS_ROOT", FAMILY / "aeonite-cts/cts")).resolve().parent)
    parser.add_argument("--specs-root", type=Path,
                        default=Path(os.environ.get("AEONITE_SPECS_ROOT", FAMILY / "aeonite-specs")))
    parser.add_argument("--next", action="store_true", help="Run the mutable target")
    args = parser.parse_args()
    runner = args.cts_root / "runners/run_aeonic_temporal_wtc_elapsed.py"
    if not runner.is_file() or hashlib.sha256(runner.read_bytes()).hexdigest() != RUNNER_SHA256:
        parser.error("Expected the pinned elapsed snapshot runner. Check --cts-root.")
    sut = "node scripts/wtc-elapsed-cts.mjs"
    command = [sys.executable, str(runner), "--specs-root", str(args.specs_root),
               "--cwd", str(ROOT), "--sut", sut]
    if args.next:
        command.append("--next")
    return subprocess.call(command)


if __name__ == "__main__":
    sys.exit(main())
