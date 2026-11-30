const { AndroidConfig, withAndroidManifest, withAppBuildGradle } = require('expo/config-plugins');

module.exports = function withAndroidWebLinks(config) {
  // Expo inserts the global custom scheme on Android even though iOS is its sole consumer.
  config = withAndroidManifest(config, result => {
    const activity = AndroidConfig.Manifest.getMainActivityOrThrow(result.modResults);
    activity['intent-filter'] = (activity['intent-filter'] || []).filter(filter => {
      const handlesLink = filter.action?.some(action => action.$['android:name'] === 'android.intent.action.VIEW');
      return !handlesLink || filter.data?.every(data => data.$['android:scheme'] === 'https');
    });
    return result;
  });

  // Keep the development key attached to debug only. Release artifacts need project credentials.
  return withAppBuildGradle(config, result => {
    if (result.modResults.language !== 'groovy') throw new Error('Review the Android release signing configuration.');
    const releaseBlock = /^        release \{[\s\S]*?^        \}/m;
    if (!releaseBlock.test(result.modResults.contents)) {
      throw new Error('Expo release signing template changed. Review the native project before building a release.');
    }
    result.modResults.contents = result.modResults.contents.replace(releaseBlock, block =>
      block.replace(/^\s*signingConfig signingConfigs\.debug[ \t]*\r?\n/m, ''));
    return result;
  });
};
