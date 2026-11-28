"""Create a consistent SQLite backup while the app remains online."""
import os
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

os.umask(0o077)
folder = Path('/var/lib/aptiprep/backups')
folder.mkdir(mode=0o700, exist_ok=True)
target = folder / ('aptiprep-' + datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '.db')
source = sqlite3.connect('file:/var/lib/aptiprep/aptiprep.db?mode=ro', uri=True)
destination = sqlite3.connect(target)
try:
    source.backup(destination)
    if destination.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
        raise RuntimeError('Backup integrity check failed')
finally:
    destination.close()
    source.close()
print(f'Consistent backup created: {target}')
