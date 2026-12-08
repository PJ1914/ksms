import { CameraView, useCameraPermissions } from 'expo-camera';
import { useEffect, useRef, useState } from 'react';
import { Modal, StyleSheet, Text, View } from 'react-native';
import { Button } from '@/components/ui';
import { colors } from '@/theme/colors';
import { haptic } from '@/utils/haptics';
import type { LabelScan } from '@/utils/label-scan';
import { canReadLabels, readLabelPhoto } from '@/utils/read-label';

// datamatrix / itf14 carry the GS1 batch and expiry printed on medicine packs and cartons
const BARCODE_TYPES = [
  'ean13',
  'ean8',
  'upc_a',
  'upc_e',
  'code128',
  'code39',
  'qr',
  'datamatrix',
  'itf14',
] as const;

/**
 * Reusable single-scan camera modal (expo-camera) for attaching a barcode to a product
 * or looking up a product from the Stock tab.
 *
 * With `onLabelRead` it can also take a photo of the printed batch / expiry / MRP block and read
 * it on the phone; the screen pre-fills its fields from that and the user checks them.
 */
export function BarcodeScannerModal({
  visible,
  title = 'Scan barcode',
  hint = 'Point the camera at the product barcode.',
  onScanned,
  onLabelRead,
  onClose,
}: {
  visible: boolean;
  title?: string;
  hint?: string;
  onScanned: (code: string) => void;
  /** Offer "Read the printed label" and hand back what was read from the photo. */
  onLabelRead?: (label: LabelScan) => void;
  onClose: () => void;
}) {
  const [permission, requestPermission] = useCameraPermissions();
  const locked = useRef(false);
  const camera = useRef<CameraView>(null);
  const [reading, setReading] = useState(false);
  const [readError, setReadError] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      locked.current = false;
      setReadError(null);
      setReading(false);
    }
  }, [visible]);

  function handleScan(raw: string) {
    const code = raw.trim();
    if (!code || locked.current) return;
    locked.current = true;
    haptic('success');
    onScanned(code);
  }

  async function readLabel() {
    if (!onLabelRead || !camera.current || locked.current) return;
    // no barcode may fire while the photo is being read
    locked.current = true;
    setReading(true);
    setReadError(null);
    try {
      const photo = await camera.current.takePictureAsync({ quality: 0.8 });
      const label = photo ? await readLabelPhoto(photo.uri) : null;
      if (label) {
        haptic('success');
        onLabelRead(label);
        return;
      }
      haptic('error');
      setReadError(
        'Could not read the batch, expiry or MRP. Hold the phone closer, with the printed text upright and in good light, then try again.',
      );
    } catch {
      haptic('error');
      setReadError(
        'This phone could not read the label. Update the app, or type the details from the pack.',
      );
    } finally {
      locked.current = false;
      setReading(false);
    }
  }

  const offerPhoto = !!onLabelRead && canReadLabels;

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
        </View>

        {!permission ? (
          <View style={styles.center} />
        ) : !permission.granted ? (
          <View style={styles.center}>
            <Text style={styles.note}>
              Camera permission is needed only to scan barcodes and read pack labels.
            </Text>
            <Button title="Allow the camera" onPress={() => void requestPermission()} />
            <Button title="Cancel" variant="secondary" onPress={onClose} />
          </View>
        ) : (
          <>
            <CameraView
              ref={camera}
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: [...BARCODE_TYPES] }}
              onBarcodeScanned={({ data }) => handleScan(data)}
            />
            <View style={styles.footer}>
              <Text style={styles.hint}>
                {offerPhoto
                  ? `${hint} No code? Point at the printed batch, expiry and MRP and tap Read the label.`
                  : hint}
              </Text>
              {readError ? <Text style={styles.error}>{readError}</Text> : null}
              {offerPhoto ? (
                <Button
                  title={reading ? 'Reading the label…' : 'Read the label'}
                  icon="text"
                  busy={reading}
                  onPress={() => void readLabel()}
                />
              ) : null}
              <Button title="Cancel" variant="secondary" onPress={onClose} />
            </View>
          </>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#000' },
  header: {
    paddingTop: 52,
    paddingBottom: 14,
    paddingHorizontal: 16,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  center: {
    flex: 1,
    justifyContent: 'center',
    padding: 24,
    backgroundColor: colors.background,
  },
  note: { fontSize: 16, color: colors.text, textAlign: 'center', marginBottom: 16 },
  footer: {
    padding: 20,
    backgroundColor: colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
  },
  hint: { fontSize: 14, color: colors.textMuted, textAlign: 'center', marginBottom: 10 },
  error: { fontSize: 14, color: colors.danger, textAlign: 'center', marginBottom: 10 },
});
