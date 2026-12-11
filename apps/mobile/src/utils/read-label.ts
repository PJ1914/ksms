import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { postForm } from '@/auth/session';
import {
  type LabelFields,
  type LabelScan,
  mergeLabelReads,
  needsServerRead,
  parseLabelPhoto,
} from '@/utils/label-scan';

const onPhone = Platform.OS === 'android' || Platform.OS === 'ios';
/** The phone's own text reader (Google ML Kit on Android, Apple Vision on iOS). */
const hasTextReader = onPhone && requireOptionalNativeModule('ExpoTextExtractor') != null;
/** Shrinks the photo before it is sent to the server fallback. */
const hasResizer = onPhone && requireOptionalNativeModule('ExpoImageManipulator') != null;

/**
 * Builds made before these were added have neither, so the button is hidden there instead of
 * failing when tapped.
 */
export const canReadLabels = hasTextReader || hasResizer;

/**
 * Reads batch, dates, MRP and pack size from a photo of the printed label.
 *
 * 1. The phone reads it on its own (free, works offline).
 * 2. Only if batch, expiry or MRP is still missing, the photo goes to our server, which asks Gemini
 *    (docs/architecture/LABEL_READER.md). Its reading wins where both read a field.
 *
 * If the server is off, unreachable or fails, whatever the phone read is kept. Null when nothing
 * useful was read. Throws only when this build has no reader at all.
 */
export async function readLabelPhoto(uri: string): Promise<LabelScan | null> {
  if (!canReadLabels) throw new Error('The label reader is not in this build of the app.');

  let phone: LabelScan | null = null;
  if (hasTextReader) {
    try {
      // loaded only when used, and only after the check above, so an older build never loads it
      const { extractTextFromImage } = await import('expo-text-extractor');
      phone = parseLabelPhoto(await extractTextFromImage(uri));
    } catch {
      phone = null;
    }
  }
  if (!needsServerRead(phone) || !hasResizer) return phone;

  try {
    return mergeLabelReads(phone, await readOnServer(uri));
  } catch {
    return phone;
  }
}

async function readOnServer(uri: string): Promise<LabelFields> {
  const { ImageManipulator, SaveFormat } = await import('expo-image-manipulator');
  // a full camera photo is several MB; 1600 px keeps small print readable and uploads quickly
  const image = await ImageManipulator.manipulate(uri, {
    maxWidth: 1600,
    maxHeight: 1600,
  }).renderAsync();
  const small = await image.saveAsync({ compress: 0.75, format: SaveFormat.JPEG });
  const form = new FormData();
  // React Native's FormData sends a local file from { uri, name, type }
  form.append('photo', { uri: small.uri, name: 'label.jpg', type: 'image/jpeg' } as never);
  return (await postForm<{ data: LabelFields }>('/label-read', form)).data;
}
