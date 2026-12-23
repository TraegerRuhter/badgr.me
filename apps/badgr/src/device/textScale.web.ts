import { useEffect, useState } from 'react';

/** The phone's own text size, as a factor. iPhones only tell a page through their system font. */
function read(): number {
  const iPhone = CSS.supports('font: -apple-system-body') && /iP(hone|ad|od)/.test(navigator.userAgent);
  const el = document.createElement('p');
  el.style.cssText = `position:absolute;visibility:hidden;${iPhone ? 'font:-apple-system-body' : 'font-size:1rem'}`;
  document.body.append(el);
  const px = parseFloat(getComputedStyle(el).fontSize);
  el.remove();
  const k = px / (iPhone ? 17 : 16);
  return Number.isFinite(k) ? Math.min(1.8, Math.max(0.8, k)) : 1;
}

export function useTextScale(): number {
  const [k, setK] = useState(read);
  useEffect(() => {
    const again = () => document.visibilityState === 'visible' && setK(read());
    document.addEventListener('visibilitychange', again);
    return () => document.removeEventListener('visibilitychange', again);
  }, []);
  return k;
}
