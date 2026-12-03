"""Import the user's archive locally, retaining the original names and variants."""
import json, pathlib, re, sys, zipfile

root = pathlib.Path(__file__).resolve().parents[1]
archive = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'data/ff7-ost.zip'
destination = root / 'public/library'
destination.mkdir(parents=True, exist_ok=True)
existing = destination / 'index.json'
other_collections = [item for item in json.loads(existing.read_text()) if item.get('collection')] if existing.exists() else []
items = []
with zipfile.ZipFile(archive) as source:
    for name in sorted(source.namelist()):
        if not name.lower().endswith(('.mid', '.midi')):
            continue
        raw = source.read(name)
        if raw[:4] != b'MThd':
            continue
        filename = pathlib.PurePosixPath(name).name
        match = re.match(r'(GM|AWE|XG|YGM) - (.+)\.(?:mid|midi)$', filename, re.I)
        variant, title = match.groups() if match else ('Other', filename)
        order = re.match(r'(\d)-(\d+) (.+)', title)
        key = f'{len(items):03d}.mid'
        (destination / key).write_bytes(raw)
        items.append({'id': key, 'file': '/library/' + key, 'variant': variant,
                      'title': order[3].strip() if order else title,
                      'disc': int(order[1]) if order else 0,
                      'number': int(order[2]) if order else 0, 'original': filename})
(destination / 'index.json').write_text(json.dumps(items + other_collections, indent=2))
print(f'Imported {len(items)} MIDI files into {destination}')
