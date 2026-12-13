"""Apply the tested news classes to the V68 Community release, retaining its migrations."""
import hashlib
from pathlib import Path
import sys
import zipfile

BASE = 'b7906a680cd13c018ed1d97c1eced8fefcf6538dca50065c0b7369aef54eaa91'
PAYLOAD = '5ad68cdcc5c00be21922ded967c73f314341cd308d84573c763465ee3a49d5ef'
PREFIX = 'BOOT-INF/classes/'
SERVICE = 'com/yieldengine/service/EditorialArticleService'
BUNDLES = {'messages.properties', 'messages_en.properties', 'messages_vi.properties'}


def digest(path):
    with path.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def build(source, classes, target):
    if digest(source) != BASE:
        sys.exit('Unexpected production baseline. Revalidate the release before deploying.')
    with zipfile.ZipFile(source) as original:
        patches = {}
        for name in original.namelist():
            relative = name.removeprefix(PREFIX)
            if relative in BUNDLES or relative == SERVICE + '.class' or (
                    relative.startswith(SERVICE + '$') and relative.endswith('.class')):
                content = (classes / relative).read_bytes()
                if relative in BUNDLES:
                    old = original.read(name).splitlines()
                    if [line for line in content.splitlines() if not line.startswith(b'editorial.event.invalid_score=')] != old:
                        sys.exit('Unrelated localization changes detected')
                patches[name] = content
        if len(patches) != 14 or b'teamAScore' not in patches[PREFIX + SERVICE + '$EventDetails.class']:
            sys.exit('Unexpected news classes')
        payload = hashlib.sha256()
        for name, content in sorted(patches.items()):
            payload.update(name.removeprefix(PREFIX).encode() + b'\0' + hashlib.sha256(content).digest())
        if payload.hexdigest() != PAYLOAD:
            sys.exit('The compiled news payload differs from the tested release')
        with zipfile.ZipFile(target, 'x') as output:
            for entry in original.infolist():
                data = patches[entry.filename] if entry.filename in patches else original.read(entry)
                output.writestr(entry, data)
    with zipfile.ZipFile(source) as original, zipfile.ZipFile(target) as candidate:
        if original.namelist() != candidate.namelist():
            sys.exit('Release entries differ')
        for name in original.namelist():
            expected = patches[name] if name in patches else original.read(name)
            if candidate.read(name) != expected:
                sys.exit('Release content mismatch')
    print('Verified venue news overlay. SHA-256', digest(target))


if __name__ == '__main__':
    build(*map(Path, sys.argv[1:]))
