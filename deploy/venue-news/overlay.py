"""Apply the tested news classes and V69/V71 only to the installed score release."""
import hashlib
from pathlib import Path
import sys
import zipfile

BASE = '48b2441032e585aa481dcf348bb4223171abfaaaa3174d7b3d4836d4e4d70da7'
PAYLOAD = '5462cc6e92a5663b7a6d7d2260576354cee52ff2eda0188e455d64a5a7040972'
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
        paths = BUNDLES | {
            'com/yieldengine/controller/publicapi/EditorialArticleController.class',
            'com/yieldengine/repository/custom/EditorialArticleRepositoryCustomImpl.class',
            'com/yieldengine/repository/custom/EditorialArticleRepositoryCustom.class',
            'db/migration/V69__venue_tournaments.sql',
            'db/migration/V71__venue_event_updates.sql',
        }
        for service in (SERVICE, 'com/yieldengine/service/VenueTournamentService',
                        'com/yieldengine/service/VenueNewsDelivery'):
            paths.add(service + '.class')
            paths.update(str(f.relative_to(classes)) for f in classes.glob(service + '$*.class'))
        patches = {PREFIX + p: (classes / p).read_bytes() for p in paths}
        if len(patches) != 30:
            sys.exit('The clean CI build produced an unexpected venue news overlay file count')
        if any(not patches[PREFIX + p].startswith(original.read(PREFIX + p)) for p in BUNDLES):
            sys.exit('News translation bundles must preserve the deployed prefix')
        added = sorted(set(patches) - set(original.namelist()))
        payload = hashlib.sha256()
        for name, content in sorted(patches.items()):
            payload.update(name.removeprefix(PREFIX).encode() + b'\0' + hashlib.sha256(content).digest())
        if payload.hexdigest() != PAYLOAD:
            sys.exit('The compiled news payload differs from the tested release')
        with zipfile.ZipFile(target, 'x') as output:
            for entry in original.infolist():
                data = patches[entry.filename] if entry.filename in patches else original.read(entry)
                output.writestr(entry, data)
            for name in added:
                output.writestr(zipfile.ZipInfo(name), patches[name])
    with zipfile.ZipFile(source) as original, zipfile.ZipFile(target) as candidate:
        if original.namelist() + added != candidate.namelist():
            sys.exit('Release entries differ')
        for name in candidate.namelist():
            expected = patches[name] if name in patches else original.read(name)
            if candidate.read(name) != expected:
                sys.exit('Release content mismatch')
    print('Verified venue news overlay. SHA-256', digest(target))


if __name__ == '__main__':
    build(*map(Path, sys.argv[1:]))
