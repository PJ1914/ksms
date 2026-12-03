/** Pharmacy look: confident blue on a cool off-white with deep navy ink. Only the pharmacy screens use it. (Names kept from the first teal version: `teal` is the main blue.) */
export const pc = {
  ink: '#0B1B3A',
  inkSoft: '#3B4C6B',
  muted: '#6B7C99',
  line: '#DDE5F3',
  bg: '#F2F5FB',
  card: '#FFFFFF',
  teal: '#2563EB',
  tealDark: '#1E40AF',
  tealSoft: '#E4EDFF',
  mint: '#BBD3FF',
  coral: '#E5533D',
  coralSoft: '#FDE8E4',
  amber: '#B26A00',
  amberSoft: '#FFF0D1',
  violet: '#5B3FA0',
  violetSoft: '#EDE6FA',
  blue: '#0E7490',
  blueSoft: '#DDF3F8',
  onTeal: '#FFFFFF',
  scrim: 'rgba(11,27,58,0.5)',
} as const;

export const pr = { sm: 10, md: 14, lg: 20, pill: 999 } as const;

/** Colour of a drug schedule chip. */
export function scheduleTone(schedule: string | null | undefined): {
  bg: string;
  fg: string;
  label: string;
} {
  switch (schedule) {
    case 'H':
      return { bg: pc.blueSoft, fg: pc.blue, label: 'Schedule H' };
    case 'H1':
      return { bg: pc.amberSoft, fg: pc.amber, label: 'Schedule H1' };
    case 'X':
      return { bg: pc.coralSoft, fg: pc.coral, label: 'Schedule X' };
    case 'C':
      return { bg: pc.violetSoft, fg: pc.violet, label: 'Schedule C' };
    case 'G':
      return { bg: pc.tealSoft, fg: pc.tealDark, label: 'Schedule G' };
    default:
      return { bg: pc.tealSoft, fg: pc.tealDark, label: 'OTC' };
  }
}
