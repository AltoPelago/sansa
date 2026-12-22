"""Run SANSA elapsed materialization against frozen 0.1 or explicit working next."""
import argparse
import hashlib
import os
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
FAMILY = ROOT.parent.parent / "aeonite-org"
RUNNER_SHA256 = "1eafd67994b2378e0dccae2ff6d84a4e76df1474bd686daa9554ea61d8aeb92a"


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--cts-root", type=Path,
                        default=Path(os.environ.get("AEONITE_CTS_ROOT", FAMILY / "aeonite-cts/cts")).resolve().parent)
    parser.add_argument("--specs-root", type=Path,
                        default=Path(os.environ.get("AEONITE_SPECS_ROOT", FAMILY / "aeonite-specs")))
    parser.add_argument("--next", action="store_true", help="Run the mutable target")
    parser.add_argument("--integration", action="store_true", help="Run arithmetic chaining separately")
    args = parser.parse_args()
    runner = args.cts_root / "runners/run_aeonic_temporal_wtc_elapsed_materialization.py"
    if not runner.is_file() or hashlib.sha256(runner.read_bytes()).hexdigest() != RUNNER_SHA256:
        parser.error("Expected the pinned elapsed materialization snapshot runner. Check --cts-root.")
    sut = "node scripts/wtc-elapsed-materialization-cts.mjs"
    command = [sys.executable, str(runner), "--specs-root", str(args.specs_root),
               "--cwd", str(ROOT), "--sut", sut]
    if args.integration:
        command.append("--integration")
    if args.next:
        command.append("--next")
    return subprocess.call(command)


if __name__ == "__main__":
    sys.exit(main())
