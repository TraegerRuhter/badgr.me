import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';

export async function shareText(text: string): Promise<'shared' | 'copied' | 'failed' | 'cancelled'> {
  try {
    const r = await Share.share({ message: text });
    return r.action === Share.dismissedAction ? 'cancelled' : 'shared';
  } catch {
    return (await copy(text)) ? 'copied' : 'failed';
  }
}
export const copy = (text: string): Promise<boolean> => Clipboard.setStringAsync(text).catch(() => false);

export async function giveFile(name: string, data: string | Uint8Array, type: string): Promise<'shared' | 'saved' | 'cancelled'> {
  const file = new File(Paths.cache, name);
  if (file.exists) file.delete();
  file.create();
  file.write(data);
  await Sharing.shareAsync(file.uri, { mimeType: type });
  return 'shared';
}
export async function takeFile(_accept: string): Promise<{ name: string; bytes: Uint8Array } | null> {
  const r = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true, multiple: false });
  if (r.canceled || !r.assets[0]) return null;
  const file = new File(r.assets[0].uri);
  return { name: r.assets[0].name, bytes: await file.bytes() };
}
