/** One app, two homes. BADGR_BASE is the folder the web version lives in, when that isn't the top of the site. */
const { readdirSync } = require('node:fs');

const sounds = readdirSync(`${__dirname}/assets/sounds`).filter((f) => f !== 'tick.wav').map((f) => `./assets/sounds/${f}`);

module.exports = {
  expo: {
    name: 'badgr',
    slug: 'badgr',
    version: '2.0.0',
    scheme: 'badgr',
    icon: './assets/icon.png',
    userInterfaceStyle: 'automatic',
    orientation: 'default',
    backgroundColor: '#101113',
    web: { bundler: 'metro', output: 'single' },
    experiments: process.env.BADGR_BASE ? { baseUrl: process.env.BADGR_BASE.replace(/\/$/, '') } : {},
    ios: {
      bundleIdentifier: 'me.badgr.app',
      supportsTablet: true,
      infoPlist: {
        // `name` above also names the Xcode project, which can't have a dot. These two are what people see.
        CFBundleDisplayName: 'badgr.me',
        CFBundleName: 'badgr.me',
        ITSAppUsesNonExemptEncryption: false,
        NSAlarmKitUsageDescription: 'badgr.me can ring with the ringer off, for the things you really can’t miss.',
        CADisableMinimumFrameDurationOnPhone: true,
      },
    },
    plugins: [
      'expo-sqlite',
      'expo-maps',
      'expo-font',
      'expo-asset',
      'expo-localization',
      'expo-secure-store',
      'expo-sharing',
      ['expo-audio', { microphonePermission: false, enableBackgroundPlayback: false }],
      ['expo-notifications', { enableRemoteNotifications: false, sounds }],
      ['expo-location', {
        locationAlwaysAndWhenInUsePermission: 'badgr.me rings when you reach a place, or leave it, even while it’s closed.',
        locationAlwaysPermission: 'badgr.me rings when you reach a place, or leave it, even while it’s closed.',
        locationWhenInUsePermission: 'badgr.me puts you on the map and rings when you reach a place.',
        isIosBackgroundLocationEnabled: true,
      }],
      ['expo-calendar', { remindersPermission: 'badgr.me brings in what you add to Reminders, or tell Siri to.', calendarPermission: false }],
      ['expo-splash-screen', { backgroundColor: '#101113', image: './assets/splash.png', imageWidth: 130 }],
    ],
  },
};
