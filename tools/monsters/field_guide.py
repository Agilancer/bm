"""Rebuild field-guide assets offline with the existing Lisandra retarget tools.

Run python tools/monsters/field_guide.py EXPORT_DIR [id ...] from the repo.
Supply a dequantized <id>-raw.glb per entry, decoded from the rigModel export
(or the genModel export for the four locally rigged entries). Source assets
are identified in field-guide.json. No account or network access is used.
"""
import argparse
import hashlib
import json
from pathlib import Path

import fauna
import humanoids


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('directory', type=Path)
    parser.add_argument('ids', nargs='*')
    args = parser.parse_args()
    manifest = Path(__file__).with_name('field-guide.json')
    entries = json.loads(manifest.read_text())
    missing = set(args.ids) - {e['id'] for e in entries}
    if missing:
        parser.error(f'Unknown ids {sorted(missing)}')
    dest = Path(humanoids.OUT)
    roster = dest / 'roster.json'
    for entry in entries:
        if args.ids and entry['id'] not in args.ids:
            continue
        source = (args.directory / (entry['id'] + '-raw.glb')).resolve(strict=True)
        model = entry['model']
        if entry['topo'] == 'biped':
            humanoids.roster.add(model, str(source), entry['family'], entry['height'],
                                  group=entry['group'], square=True)
            humanoids.main([model])
            if entry['id'] in ('castellan', 'rothgar', 'grubnash', 'gravewarden', 'gorehorn'):
                data = json.loads(roster.read_text())
                original = data[entry['base']]
                for key in ('weapon', 'arms'):
                    if key in original:
                        data[model][key] = original[key]
                roster.write_text(json.dumps(data, indent=1), newline='\n')
        else:
            fauna.bake(entry, source)
        entry['sha256'] = hashlib.sha256((dest / (model + '.glb')).read_bytes()).hexdigest()
    manifest.write_text(json.dumps(entries, indent=2) + '\n', newline='\n')


if __name__ == '__main__':
    main()
