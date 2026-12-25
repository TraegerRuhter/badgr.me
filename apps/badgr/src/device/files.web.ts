export async function shareText(text: string): Promise<'shared' | 'copied' | 'failed' | 'cancelled'> {
  if (navigator.share && /Mobi|iP(hone|ad)|Android/.test(navigator.userAgent)) {
    try {
      await navigator.share({ text });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  return (await copy(text)) ? 'copied' : 'failed';
}
export async function copy(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // No clipboard without https, or without focus. The old way still works.
    const el = document.createElement('textarea');
    el.value = text;
    el.style.cssText = 'position:fixed;opacity:0';
    document.body.append(el);
    el.select();
    const ok = document.execCommand('copy');
    el.remove();
    return ok;
  }
}
/** Hands over a file: the share sheet on a phone, a download everywhere else. */
export async function giveFile(name: string, data: string | Uint8Array, type: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const blob = new Blob([data as BlobPart], { type });
  const file = new File([blob], name, { type });
  if (/iP(hone|ad)|Android/.test(navigator.userAgent) && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
  return 'saved';
}
export function takeFile(accept: string): Promise<{ name: string; bytes: Uint8Array } | null> {
  return new Promise((ok) => {
    const el = document.createElement('input');
    el.type = 'file';
    el.accept = accept;
    el.style.display = 'none';
    el.onchange = async () => {
      const f = el.files?.[0];
      el.remove();
      ok(f ? { name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) } : null);
    };
    el.oncancel = () => {
      el.remove();
      ok(null);
    };
    document.body.append(el);
    el.click();
  });
}
