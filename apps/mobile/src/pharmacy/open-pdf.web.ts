import { downloadHeaders } from '@/auth/session';
import { API_URL } from '@/config';

/** Opens a server-made PDF (a register) in a new browser tab so it can be printed or saved. */
export async function openServerPdf(path: string, _name: string): Promise<boolean> {
  const res = await fetch(`${API_URL}${path}`, { headers: await downloadHeaders() });
  if (!res.ok) throw new Error(`The server said ${res.status}`);
  const url = URL.createObjectURL(await res.blob());
  window.open(url, '_blank');
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return true;
}
