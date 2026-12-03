import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { downloadHeaders } from '@/auth/session';
import { API_URL } from '@/config';

/** Downloads a server-made PDF (a register) and hands it to the share sheet. Returns false when sharing is not possible. */
export async function openServerPdf(path: string, name: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const target = new File(Paths.cache, name.replace(/[^A-Za-z0-9_.-]/g, '-'));
  try {
    const file = await File.downloadFileAsync(`${API_URL}${path}`, target, {
      headers: await downloadHeaders(),
      idempotent: true,
    });
    await Sharing.shareAsync(file.uri, {
      mimeType: 'application/pdf',
      dialogTitle: name,
      UTI: 'com.adobe.pdf',
    });
    return true;
  } finally {
    try {
      if (target.exists) target.delete();
    } catch {
      // the cache is cleared by the system anyway
    }
  }
}
