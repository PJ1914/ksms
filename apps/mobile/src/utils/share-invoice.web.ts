import { downloadHeaders } from '@/auth/session';
import { API_URL } from '@/config';

async function fetchPdf(invoiceId: string): Promise<Blob> {
  const res = await fetch(`${API_URL}/invoices/${invoiceId}/pdf`, {
    headers: await downloadHeaders(),
  });
  if (!res.ok) throw new Error(`The server said ${res.status}`);
  return res.blob();
}

function fileName(invoiceNumber: string): string {
  return `Invoice-${invoiceNumber.replace(/[^A-Za-z0-9_-]/g, '-')}.pdf`;
}

/** Saves the invoice PDF to the computer (the browser's download). */
export async function downloadInvoicePdf(
  invoiceId: string,
  invoiceNumber: string,
): Promise<boolean> {
  const blob = await fetchPdf(invoiceId);
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName(invoiceNumber);
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return true;
}

/** Shares the PDF through the system share sheet when the browser has one, otherwise downloads it. */
export async function shareInvoicePdf(invoiceId: string, invoiceNumber: string): Promise<boolean> {
  const blob = await fetchPdf(invoiceId);
  const file = new File([blob], fileName(invoiceNumber), { type: 'application/pdf' });
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], title: `Invoice ${invoiceNumber}` });
      return true;
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return true; // the person closed the sheet
    }
  }
  return downloadInvoicePdf(invoiceId, invoiceNumber);
}
