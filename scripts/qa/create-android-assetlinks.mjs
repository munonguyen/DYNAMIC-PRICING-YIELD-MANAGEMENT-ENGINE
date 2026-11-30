import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import appConfig from '../../mobile/app.json' with { type: 'json' };

const fingerprints = process.env.ARENA_ANDROID_CERT_SHA256?.split(',').map(value => value.trim().toUpperCase()) ?? [];
if (fingerprints.length === 0 || fingerprints.some(value => !/^(?:[0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(value))) {
  throw new Error('Set ARENA_ANDROID_CERT_SHA256 to the colon-separated SHA-256 fingerprint of each release signing certificate.');
}
const output = resolve(process.argv[2] ?? 'frontend/dist', '.well-known');
const statements = [{
  relation: ['delegate_permission/common.handle_all_urls'],
  target: {
    namespace: 'android_app',
    package_name: appConfig.expo.android.package,
    sha256_cert_fingerprints: [...new Set(fingerprints)],
  },
}];
await mkdir(output, { recursive: true });
await writeFile(resolve(output, 'assetlinks.json'), JSON.stringify(statements, null, 2) + '\n');
