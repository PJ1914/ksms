import { useEffect } from 'react';
import { SITE_CONFIG } from '../data/content';

export type LegalDocKey = 'privacy' | 'terms' | 'refund';

const LEGAL_COPY: Record<LegalDocKey, { title: string; updated: string; paragraphs: string[] }> = {
  privacy: {
    title: 'Privacy Policy',
    updated: 'Last updated: December 2026',
    paragraphs: [
      'Yapaaram collects only the information needed to operate your shop account: owner/staff names, phone numbers, shop details, product catalog, billing transactions, and khata records.',
      'Your shop data is strictly isolated per organization and branch. We never sell, rent, or share your customer lists, supplier rates, or sales history with third parties.',
      'All network traffic is encrypted over HTTPS and passwords are stored using one-way hashes. Your data is kept in a managed cloud database.',
      `To request data export or account deletion, email us at ${SITE_CONFIG.supportEmail}.`,
    ],
  },
  terms: {
    title: 'Terms of Service',
    updated: 'Last updated: December 2026',
    paragraphs: [
      'By creating a Yapaaram shop account, you confirm that you are authorized to operate the business and maintain accurate tax and billing settings (such as GSTIN and HSN rates) applicable to your store.',
      'You retain full ownership of all catalog, billing, inventory, and customer khata records entered into Yapaaram.',
      'Subscriptions renew or extend according to the billing duration you select.',
      `For support or commercial inquiries, contact ${SITE_CONFIG.supportEmail}.`,
    ],
  },
  refund: {
    title: 'Refund & Cancellation Policy',
    updated: 'Last updated: December 2026',
    paragraphs: [
      'Every new shop starts with a 14-day free trial so you can test billing, stock, and khata on your own phone before paying.',
      'You may cancel your subscription at any time before the next renewal date; your account continues working until the end of the paid period.',
      'For multi-month plans (3, 6, or 12 months), if you experience an unresolved technical issue within 7 days of purchase, contact our support team for a full refund.',
      `Approved refunds are processed back to the original payment method within 5–7 business days. Contact ${SITE_CONFIG.supportEmail} with your registered shop phone number.`,
    ],
  },
};

export function LegalModal({ doc, onClose }: { doc: LegalDocKey | null; onClose: () => void }) {
  useEffect(() => {
    if (!doc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [doc, onClose]);

  if (!doc) return null;
  const content = LEGAL_COPY[doc];

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={onClose}
    >
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <div>
            <h3 id="legal-modal-title">{content.title}</h3>
            <p className="modal-updated">{content.updated}</p>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            aria-label="Close policy dialog"
          >
            ✕
          </button>
        </div>
        <div className="modal-body">
          {content.paragraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
        <div className="modal-foot">
          <button type="button" className="btn btn-primary" onClick={onClose}>
            Got it
          </button>
        </div>
      </div>
    </div>
  );
}
