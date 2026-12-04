import { Redirect } from 'expo-router';

/** Medical shops bill on the same counter screen as every shop (it shows batch, MRP and prescriptions). */
export default function OldPharmacyBill() {
  return <Redirect href="/sale/new" />;
}
