import { Redirect, useLocalSearchParams } from 'expo-router';

/** Old links to a pharmacy receipt open the bill's invoice page. */
export default function OldPharmacyReceipt() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <Redirect href={{ pathname: '/sale/[id]', params: { id } }} />;
}
