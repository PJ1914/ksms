import type { MaterialCommunityIcons } from '@expo/vector-icons';
import type { Tint } from '@/theme/colors';

type McIcon = React.ComponentProps<typeof MaterialCommunityIcons>['name'];

export interface MedicineLook {
  icon: McIcon;
  tint: Tint;
}

/** Each kind of medicine and how it is drawn. The first match wins, so the more exact words come first. */
const LOOKS: [RegExp, MedicineLook][] = [
  [/inj|vial|ampoule|amp\b|syringe/, { icon: 'needle', tint: 'tomato' }],
  [/drop/, { icon: 'eyedropper', tint: 'blue' }],
  [/spray|nasal|inhal|rotacap|respule/, { icon: 'spray', tint: 'lavender' }],
  [
    /syrup|suspension|liquid|solution|tonic|elixir|linctus|\bml\b|\d\s*ml/,
    { icon: 'bottle-tonic-plus-outline', tint: 'mango' },
  ],
  [/gel|cream|ointment|oint|lotion|tube|balm|paste/, { icon: 'lotion-outline', tint: 'green' }],
  [/bandage|gauze|dressing|plaster|cotton|crepe/, { icon: 'bandage', tint: 'mango' }],
  [/powder|sachet|granule|ors\b/, { icon: 'flask-outline', tint: 'lavender' }],
  [/baby|infant|feeding/, { icon: 'baby-bottle-outline', tint: 'blue' }],
  [/capsule|\bcap\b|caps\b/, { icon: 'pill-multiple', tint: 'lavender' }],
  [/tablet|\btab\b|tabs\b|strip/, { icon: 'pill', tint: 'blue' }],
];

/**
 * Which picture a medicine gets: from its form (Tablet, Syrup…) when known, else from words in its name, else
 * from the unit it is counted in. Anything unknown gets the medical bag.
 */
export function medicineLook(
  name: string,
  dosageForm?: string | null,
  baseUnitCode?: string | null,
): MedicineLook {
  for (const text of [dosageForm, name, baseUnitCode]) {
    const t = (text ?? '').toLowerCase();
    if (!t) continue;
    for (const [re, look] of LOOKS) if (re.test(t)) return look;
  }
  return { icon: 'medical-bag', tint: 'blue' };
}
