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
    backgroundColor: '#141517',
    web: { bundler: 'metro', output: 'single' },
    experiments: process.env.BADGR_BASE ? { baseUrl: process.env.BADGR_BASE.replace(/\/$/, '') } : {},
    ios: {
      bundleIdentifier: 'me.badgr.app',
      supportsTablet: true,
      infoPlist: {
        ITSAppUsesNonExemptEncryption: false,
        NSAlarmKitUsageDescription: 'badgr can ring with the ringer off, for the things you really can’t miss.',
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
        locationAlwaysAndWhenInUsePermission: 'badgr rings when you reach a place, or leave it, even while it’s closed.',
        locationAlwaysPermission: 'badgr rings when you reach a place, or leave it, even while it’s closed.',
        locationWhenInUsePermission: 'badgr puts you on the map and rings when you reach a place.',
        isIosBackgroundLocationEnabled: true,
      }],
      ['expo-calendar', { remindersPermission: 'badgr brings in what you add to Reminders, or tell Siri to.', calendarPermission: false }],
      ['expo-splash-screen', { backgroundColor: '#141517', image: './assets/splash.png', imageWidth: 130 }],
    ],
  },
};
