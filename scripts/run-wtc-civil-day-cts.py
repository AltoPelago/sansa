"""Run SANSA civil-day shifts against frozen 0.1 or explicit working next."""
import argparse
import hashlib
import os
from pathlib import Path
import shlex
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
FAMILY = ROOT.parent.parent / "aeonite-org"
RUNNER_SHA256 = "52a10b99fd002ef371260210d49d1480f65c5d8ddbffcbadd0292412e6eae897"


def main():
    parser = argparse.ArgumentParser(description=__doc__, allow_abbrev=False)
    parser.add_argument("--cts-root", type=Path,
                        default=Path(os.environ.get("AEONITE_CTS_ROOT", FAMILY / "aeonite-cts/cts")).resolve().parent)
    parser.add_argument("--specs-root", type=Path,
                        default=Path(os.environ.get("AEONITE_SPECS_ROOT", FAMILY / "aeonite-specs")))
    parser.add_argument("--aeonic-root", type=Path, help="Aeonic checkout for integration only")
    parser.add_argument("--next", action="store_true", help="Run the mutable target")
    parser.add_argument("--integration", action="store_true", help="Run separate Sun-dial handoffs")
    args = parser.parse_args()
    runner = args.cts_root / "runners/run_aeonic_temporal_wtc_civil_day.py"
    if not args.next:
        # Older dispatchers ran mutable tests by default and have no frozen mode.
        if not runner.is_file() or hashlib.sha256(runner.read_bytes()).hexdigest() != RUNNER_SHA256:
            parser.error("Expected the pinned civil-day snapshot runner. Check --cts-root.")
    sut = "node scripts/wtc-civil-day-cts.mjs"
    command = [sys.executable, str(runner), "--specs-root", str(args.specs_root),
               "--cwd", str(ROOT), "--sut", sut]
    if args.next:
        command.append("--next")
    if args.integration:
        archive = args.cts_root.resolve() / "cts/wtc-zone-resolution/v1/fixtures/tzdata2025b.tar.gz"
        if not args.aeonic_root:
            parser.error("--integration requires --aeonic-root for the Python Sun-dial resolver")
        adapter = args.aeonic_root.resolve() / "scripts/civil-day-resolver.py"
        resolver = shlex.join([sys.executable, str(adapter), str(archive)])
        command.extend(["--integration", "--resolver", resolver])
    return subprocess.call(command)


if __name__ == "__main__":
    sys.exit(main())
