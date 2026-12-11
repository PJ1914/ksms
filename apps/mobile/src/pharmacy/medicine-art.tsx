import { MaterialCommunityIcons } from '@expo/vector-icons';
import { View } from 'react-native';
import { tints } from '@/theme/colors';
import { medicineLook } from './medicine-look';

/** A medicine's picture in a list, the same size and shape as a kirana product's tile. */
export function MedicineTile({
  name,
  dosageForm,
  baseUnitCode,
  size = 48,
}: {
  name: string;
  dosageForm?: string | null;
  baseUnitCode?: string | null;
  size?: number;
}) {
  const look = medicineLook(name, dosageForm, baseUnitCode);
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size * 0.32,
        backgroundColor: tints[look.tint].bg,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <MaterialCommunityIcons name={look.icon} size={size * 0.56} color={tints[look.tint].fg} />
    </View>
  );
}
