/** With badgr.me open in three tabs, one of them makes the noise. The one you're looking at gets first pick. */
export async function claim(what: string, forMs = 4_000): Promise<boolean> {
  if (!navigator.locks) return document.visibilityState === 'visible';
  if (document.visibilityState !== 'visible') await new Promise((ok) => setTimeout(ok, 250));
  return new Promise((ok) => {
    void navigator.locks.request(`badgr-${what}`, { ifAvailable: true }, async (lock) => {
      ok(lock !== null);
      if (lock) await new Promise((r) => setTimeout(r, forMs));
    });
  });
}
