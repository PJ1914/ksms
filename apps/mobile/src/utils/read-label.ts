import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { type LabelScan, parseLabelPhoto } from '@/utils/label-scan';

/**
 * The photo text reader is on the phone apps only (Google ML Kit on Android, Apple Vision on iOS),
 * and only in builds made after it was added. An older build has no native reader, so the button is
 * hidden there instead of failing when tapped.
 */
export const canReadLabels =
  (Platform.OS === 'android' || Platform.OS === 'ios') &&
  requireOptionalNativeModule('ExpoTextExtractor') != null;

/**
 * Reads batch, dates, MRP and pack size from a photo of the printed label, on the phone (no
 * internet needed once the phone has the reading model). Null when nothing useful was read.
 * Throws when the reader is not in this build of the app.
 */
export async function readLabelPhoto(uri: string): Promise<LabelScan | null> {
  if (!canReadLabels) throw new Error('The label reader is not in this build of the app.');
  // loaded only when used, and only after the check above, so an older build never loads it
  const { extractTextFromImage } = await import('expo-text-extractor');
  const blocks = await extractTextFromImage(uri);
  return parseLabelPhoto(blocks);
}
