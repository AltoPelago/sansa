"""Run SANSA against frozen WTC 0.1 unless a different target is requested."""
import argparse
import os
from pathlib import Path
import subprocess
import sys

repository = Path(__file__).resolve().parents[1]
owners = repository.parent.parent / 'aeonite-org'
cts = Path(os.environ.get('AEONITE_CTS_ROOT', owners / 'aeonite-cts/cts')).resolve().parent
specs = os.environ.get('AEONITE_SPECS_ROOT', owners / 'aeonite-specs')
parser = argparse.ArgumentParser(add_help=False, allow_abbrev=False)
parser.add_argument('--cts-root', type=Path, default=cts)
parser.add_argument('--specs-root', type=Path, default=os.environ.get('AEONITE_WTC_SPECS_ROOT', specs))
selection, forwarded = parser.parse_known_args()
runner = selection.cts_root / 'runners/run_aeonic_temporal_wtc.py'
sys.exit(subprocess.call([sys.executable, str(runner), '--specs-root', str(selection.specs_root),
                          '--cwd', str(repository), *forwarded]))
