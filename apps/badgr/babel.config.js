/**
 * What Expo does by itself, with one change for the web. Every animation carries its own source code as
 * text, for a phone's second thread to run. A browser has no such thread, and that text was an eighth of
 * everything it had to download and read before it could draw.
 */
const preset = require.resolve('babel-preset-expo', { paths: [require.resolve('expo/package.json')] });

module.exports = (api) => {
  const web = api.caller((c) => c?.platform === 'web');
  return web
    ? { presets: [[preset, { worklets: false, reanimated: false }]], plugins: [['react-native-worklets/plugin', { omitNativeOnlyData: true, substituteWebPlatformChecks: true }]] }
    : { presets: [preset] };
};
