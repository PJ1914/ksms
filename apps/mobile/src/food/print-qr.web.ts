/** Web: show the A6 page in a new window and open its print dialog. */
export async function printQrPage(html: string): Promise<void> {
  const w = window.open('', '_blank', 'width=480,height=640');
  if (!w) return;
  w.document.open();
  w.document.write(html);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 300);
}

/** Web: the print dialog also saves as PDF, so "share" is the same page. */
export async function shareQrPage(html: string): Promise<boolean> {
  await printQrPage(html);
  return true;
}
