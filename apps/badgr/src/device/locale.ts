import { getLocales } from 'expo-localization';

const here = getLocales()[0];
export const usesMiles = here?.measurementSystem ? here.measurementSystem !== 'metric' : /^(US|LR|MM|GB)$/.test(here?.regionCode ?? 'US');
