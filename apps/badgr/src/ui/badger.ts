/**
 * The badger, as plain path data on a 100 by 100 grid, so the app, the icon and the notification
 * badge are all drawn from the same lines. Five moods, matching `mood()` in core.
 */
export const HEAD = "M50 7C67 7 82 15 88 30C93 43 87 56 79 65L64 85C60 92 56 95 50 95C44 95 40 92 36 85L21 65C13 56 7 43 12 30C18 15 33 7 50 7Z";
/** Outer edge to snout, passing behind the eye: the marking that makes it a badger. */
export const MASK_LEFT = "M38 6.4C27 8.8 16.5 16.5 12.7 28C9 42 14 54 22 65L37 84.5C41 80 43 73 42.5 64C42 47 39 27 38 6.4Z";
export const MASK_RIGHT = "M62 6.4C73 8.8 83.5 16.5 87.3 28C91 42 86 54 78 65L63 84.5C59 80 57 73 57.5 64C58 47 61 27 62 6.4Z";
/** White cheek showing outside the mask. */
export const CHEEK_LEFT = "M12.3 31C8 43 13 55 21 65L30.5 76.5C27 66 19 60 16.5 48C15.2 41.5 14.5 36 12.3 31Z";
export const CHEEK_RIGHT = "M87.7 31C92 43 87 55 79 65L69.5 76.5C73 66 81 60 83.5 48C84.8 41.5 85.5 36 87.7 31Z";
export const EAR_LEFT = "M27 13C22 5 11 5 8.5 13C6.5 20 11 27 16 28C17.5 21.5 21.5 16.5 27 13Z";
export const EAR_RIGHT = "M73 13C78 5 89 5 91.5 13C93.5 20 89 27 84 28C82.5 21.5 78.5 16.5 73 13Z";
export const EAR_TIP_LEFT = "M23 9.6C18.5 6.2 11.5 7.5 10 13.5C9.3 16.5 9.8 19.3 11 21.5C12.5 16 17 11.5 23 9.6Z";
export const EAR_TIP_RIGHT = "M77 9.6C81.5 6.2 88.5 7.5 90 13.5C90.7 16.5 90.2 19.3 89 21.5C87.5 16 83 11.5 77 9.6Z";
export const NOSE = "M50 80C55.5 80 59 82.3 59 85.5C59 89.5 54.5 93.2 50 93.2C45.5 93.2 41 89.5 41 85.5C41 82.3 44.5 80 50 80Z";

/** Eyes sit in the dark of the mask, so they are light shapes. Left one; the right is its mirror. */
export const EYES = [
  "M24.5 47A5.2 5.2 0 1 0 34.9 47A5.2 5.2 0 1 0 24.5 47Z",
  "M24.5 46.2H34.9A5.2 5.2 0 0 1 24.5 46.2Z M24.5 46.2H34.9V44.6H24.5Z",
  "M23.5 45.5L35.3 47V49.3C33 52 27 52 24.3 49Z",
  "M22.3 42.2L36.2 49.3C33.8 52.7 26.5 52.3 23.3 47.6Z",
  "M20.8 39L37.2 48.8C35.5 53.3 26 53.5 22 46.5Z",
] as const;
/** Teeth, for when it has really had enough. */
export const TEETH = "M41.5 90L44.3 99L48.3 92.6ZM51.7 92.6L55.7 99L58.5 90Z";
export const mirror = "translate(100 0) scale(-1 1)";
