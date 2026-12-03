"""Import Zelda Dungeon's complete Ocarina of Time MIDI pack without altering bytes."""
import json, pathlib, sys, urllib.parse, zipfile
root = pathlib.Path(__file__).resolve().parents[1]
archive = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'data/ocarina-of-time-midis.zip'
listing = root / 'data/ocarina-of-time-listing.json'
titles = {pathlib.PurePosixPath(urllib.parse.urlparse(r['url']).path).name: r['title'] for r in json.loads(listing.read_text())} if listing.exists() else {}
destination = root / 'public/library'
index = destination / 'index.json'
items = [item for item in json.loads(index.read_text()) if item.get('collection') != 'oot']
with zipfile.ZipFile(archive) as source:
    names = sorted(n for n in source.namelist() if n.lower().endswith(('.mid', '.midi')))
    for i, name in enumerate(names):
        raw = source.read(name)
        if raw[:4] != b'MThd':
            raise ValueError(f'Not a Standard MIDI File: {name}')
        original = pathlib.PurePosixPath(name).name
        key = f'oot-{i:03d}.mid'
        title = titles.get(original, pathlib.PurePosixPath(original).stem.replace('-', ' '))
        (destination / key).write_bytes(raw)
        items.append({'id': key, 'file': '/library/' + key, 'collection': 'oot',
                      'variant': 'Remixes' if 'remix' in original.lower() else 'Arrangements',
                      'title': title, 'disc': 0, 'number': i + 1, 'original': original,
                      'source': 'https://www.zeldadungeon.net/Zelda05/Midis/' + urllib.parse.quote(original)})
index.write_text(json.dumps(items, indent=2) + '\n')
print(f'Imported {len(names)} Ocarina of Time MIDIs')
