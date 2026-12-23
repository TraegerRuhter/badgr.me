import './src/device/polyfills';
import { registerRootComponent } from 'expo';
import { App } from './src/App';
import { startApp } from './src/state/start';

startApp();
registerRootComponent(App);
