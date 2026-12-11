import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

/** Opens the system print dialog for the A6 table page. */
export async function printQrPage(html: string): Promise<void> {
  await Print.printAsync({ html, width: 298, height: 420 }); // A6 in points
}

/** Makes a PDF of the A6 page and hands it to the share sheet. Returns false when sharing is not possible. */
export async function shareQrPage(html: string, table: string): Promise<boolean> {
  if (!(await Sharing.isAvailableAsync())) return false;
  const file = await Print.printToFileAsync({ html, width: 298, height: 420 });
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/pdf',
    dialogTitle: `QR code for ${table}`,
    UTI: 'com.adobe.pdf',
  });
  return true;
}
