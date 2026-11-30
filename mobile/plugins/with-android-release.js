const path = require('node:path');
const { AndroidConfig, withAndroidManifest, withAppBuildGradle, withDangerousMod } = require('expo/config-plugins');

const overlayPermission = 'android.permission.SYSTEM_ALERT_WINDOW';

module.exports = function withAndroidRelease(config) {
  // The global custom scheme is used by iOS. Android uses the verified HTTPS callback.
  config = withAndroidManifest(config, result => {
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(result.modResults);
    application.$['android:usesCleartextTraffic'] = 'false';
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(result.modResults);
    activity['intent-filter'] = (activity['intent-filter'] || []).filter(filter => {
      const handlesLink = filter.action?.some(action => action.$['android:name'] === 'android.intent.action.VIEW');
      return !handlesLink || filter.data?.every(data => data.$['android:scheme'] === 'https');
    });
    return result;
  });

  // Expo adds the overlay permission to both debug templates. ArenaPulse does not need overlay access.
  config = withDangerousMod(config, ['android', async result => {
    for (const variant of ['debug', 'debugOptimized']) {
      const file = path.join(result.modRequest.platformProjectRoot, 'app', 'src', variant, 'AndroidManifest.xml');
      let manifest;
      try {
        manifest = await AndroidConfig.Manifest.readAndroidManifestAsync(file);
      } catch (error) {
        if (error.code === 'ENOENT') continue;
        throw error;
      }

      const permissions = manifest.manifest['uses-permission'];
      if (permissions?.some(permission => permission.$['android:name'] === overlayPermission)) {
        manifest.manifest['uses-permission'] = permissions.filter(permission =>
          permission.$['android:name'] !== overlayPermission);
        await AndroidConfig.Manifest.writeAndroidManifestAsync(file, manifest);
      }
    }
    return result;
  }]);

  // Set release optimization directly and leave signing to the project's release certificate.
  return withAppBuildGradle(config, result => {
    if (result.modResults.language !== 'groovy') throw new Error('Review the Android release build configuration.');
    const releaseBlock = /^        release \{[\s\S]*?^        \}/m;
    const block = result.modResults.contents.match(releaseBlock)?.[0];
    if (!block || !/^\s*minifyEnabled\b/m.test(block) || !/^\s*shrinkResources\b/m.test(block)) {
      throw new Error('Expo release build template changed. Review signing and optimization before release.');
    }
    const release = block
      .replace(/^[ \t]*signingConfig signingConfigs\.debug[ \t]*\r?\n/m, '')
      .replace(/^[ \t]*def enableShrinkResources = [^\r\n]*\r?\n/m, '')
      .replace(/^([ \t]*)minifyEnabled[^\r\n]*/m, '$1minifyEnabled true')
      .replace(/^([ \t]*)shrinkResources[^\r\n]*/m, '$1shrinkResources true');
    result.modResults.contents = result.modResults.contents.replace(releaseBlock, release);
    return result;
  });
};
