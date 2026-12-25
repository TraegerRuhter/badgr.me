import { useWindowDimensions } from 'react-native';

/** The phone's own text size, as a factor. Worked out for the whole page, not by each word for itself, so that columns and keys grow along. */
export const useTextScale = (): number => Math.min(1.8, Math.max(0.8, useWindowDimensions().fontScale));
