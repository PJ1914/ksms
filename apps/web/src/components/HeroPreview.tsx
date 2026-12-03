import { useState } from 'react';

type PreviewMode = 'phone' | 'desktop';

const WEEK_BARS = [
  { day: 'Mon', pct: 58, today: false },
  { day: 'Tue', pct: 72, today: false },
  { day: 'Wed', pct: 64, today: false },
  { day: 'Thu', pct: 81, today: false },
  { day: 'Fri', pct: 76, today: false },
  { day: 'Sat', pct: 88, today: false },
  { day: 'Today', pct: 100, today: true },
];

const RECENT_BILLS = [
  {
    customer: 'Lakshmi Provisions',
    meta: 'INV-1042 · 11:18 am',
    amount: '₹1,240',
    tag: 'UPI',
    tone: 'upi',
    icon: '/assets/cat-rice.png',
  },
  {
    customer: 'Walk-in',
    meta: 'INV-1041 · 11:12 am',
    amount: '₹385',
    tag: 'Cash',
    tone: 'cash',
    icon: '/assets/cat-oil.png',
  },
  {
    customer: 'Ramesh Kirana',
    meta: 'INV-1040 · 10:54 am',
    amount: '₹890',
    tag: 'On khata',
    tone: 'khata',
    icon: '/assets/cat-dairy.png',
  },
] as const;

const DESKTOP_CART = [
  { name: 'Sona Masoori Rice (5 kg)', qty: '1 Bag', price: '₹310', icon: '/assets/cat-rice.png' },
  { name: 'Sunflower Oil (1 L)', qty: '2 Pcs', price: '₹270', icon: '/assets/cat-oil.png' },
  { name: 'Surf Excel Quick Wash', qty: '1 Pkt', price: '₹135', icon: '/assets/cat-cleaning.png' },
];

export function HeroPreview() {
  const [mode, setMode] = useState<PreviewMode>('phone');

  return (
    <div className="preview-shell">
      <div className="preview-toggle" role="tablist" aria-label="App preview mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'phone'}
          className={`preview-tab ${mode === 'phone' ? 'is-active' : ''}`}
          onClick={() => setMode('phone')}
        >
          Android Phone
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'desktop'}
          className={`preview-tab ${mode === 'desktop' ? 'is-active' : ''}`}
          onClick={() => setMode('desktop')}
        >
          Counter Desktop
        </button>
      </div>

      {mode === 'phone' ? (
        <div className="phone-frame" aria-label="Yapaaram Android phone preview">
          <div className="phone-notch" />
          <div className="phone-head">
            <div>
              <div className="phone-shop">Sri Sai Kirana · Main Branch</div>
              <div className="phone-greet">Namaste, Ramesh</div>
            </div>
            <span className="status-pill">Synced</span>
          </div>

          <div className="mood-hero">
            <div className="mood-hero-top">
              <span>Today&apos;s sales</span>
              <span className="mood-hero-link">Reports →</span>
            </div>
            <div className="mood-hero-body">
              <div>
                <div className="mood-hero-amount num">₹18,450</div>
                <div className="mood-chip">↑ 18% vs same time yesterday</div>
                <div className="mood-title">A good day</div>
              </div>
              <div className="mood-pic">
                <img src="/assets/reports.png" alt="Sales going up" />
              </div>
            </div>
            <div className="mood-stats">
              <div className="mood-stat">
                <span>Profit</span>
                <strong className="num">₹2,940</strong>
              </div>
              <div className="mood-stat">
                <span>Bills</span>
                <strong className="num">46</strong>
              </div>
              <div className="mood-stat">
                <span>Cash</span>
                <strong className="num">₹11,200</strong>
              </div>
            </div>
          </div>

          <div className="phone-cta-row">
            <div className="phone-new-bill">+ New bill</div>
            <div className="phone-scan" aria-hidden="true">
              |||
            </div>
          </div>

          <div className="mini-card">
            <div className="mini-card-head">
              <strong>Last 7 days</strong>
              <span className="num">₹1,14,820 in all</span>
            </div>
            <div className="mini-bars">
              {WEEK_BARS.map((b) => (
                <div key={b.day} className="mini-bar-col">
                  <div
                    className={`mini-bar ${b.today ? 'is-today' : ''}`}
                    style={{ height: `${Math.round(b.pct * 0.46)}px` }}
                  />
                  <span className={b.today ? 'is-today-label' : ''}>{b.day}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="mini-card">
            <div className="mini-card-head">
              <strong>Recent bills</strong>
              <span>See all</span>
            </div>
            <div className="mini-bills">
              {RECENT_BILLS.map((b) => (
                <div key={b.meta} className="mini-bill-row">
                  <img src={b.icon} alt="" className="mini-bill-icon" />
                  <div className="mini-bill-info">
                    <div className="mini-bill-name">{b.customer}</div>
                    <div className="mini-bill-meta">{b.meta}</div>
                  </div>
                  <div className="mini-bill-right">
                    <strong className="num">{b.amount}</strong>
                    <span className={`mini-tag tone-${b.tone}`}>{b.tag}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ) : (
        <div className="desktop-frame" aria-label="Yapaaram Counter Desktop preview">
          <div className="desktop-bar">
            <div className="desktop-dots">
              <span />
              <span />
              <span />
            </div>
            <div className="desktop-url">app.yapaaram.com · Counter #1</div>
            <span className="status-pill">Saved on phone</span>
          </div>

          <div className="desktop-grid">
            <div className="desktop-left">
              <div className="desktop-section-label">Quick-sell shelf</div>
              <div className="quick-tiles">
                <div className="quick-tile">
                  <img src="/assets/cat-rice.png" alt="" />
                  <span>Rice 5kg</span>
                  <strong className="num">₹310</strong>
                </div>
                <div className="quick-tile">
                  <img src="/assets/cat-oil.png" alt="" />
                  <span>Oil 1L</span>
                  <strong className="num">₹135</strong>
                </div>
                <div className="quick-tile">
                  <img src="/assets/cat-dairy.png" alt="" />
                  <span>Milk 500ml</span>
                  <strong className="num">₹28</strong>
                </div>
                <div className="quick-tile">
                  <img src="/assets/cat-cleaning.png" alt="" />
                  <span>Surf 1kg</span>
                  <strong className="num">₹135</strong>
                </div>
              </div>

              <div className="desktop-alerts">
                <div className="desktop-alert is-warn">
                  <strong>4 items low on stock</strong>
                  <span>Tap to reorder from supplier</span>
                </div>
                <div className="desktop-alert is-danger">
                  <strong>2 batches expiring in 30 days</strong>
                  <span>Review before shelf loss</span>
                </div>
              </div>
            </div>

            <div className="desktop-right">
              <div className="desktop-section-label">Live Bill · Walk-in</div>
              <div className="desktop-cart">
                {DESKTOP_CART.map((line) => (
                  <div key={line.name} className="desktop-cart-row">
                    <img src={line.icon} alt="" />
                    <div>
                      <div className="desktop-cart-name">{line.name}</div>
                      <div className="desktop-cart-qty">{line.qty}</div>
                    </div>
                    <strong className="num">{line.price}</strong>
                  </div>
                ))}
              </div>
              <div className="desktop-total">
                <span>Total (incl. GST)</span>
                <strong className="num">₹715.00</strong>
              </div>
              <div className="desktop-pay-row">
                <span className="pay-chip">
                  <img src="/assets/pay-cash.png" alt="" /> Cash
                </span>
                <span className="pay-chip is-selected">
                  <img src="/assets/pay-upi.png" alt="" /> UPI
                </span>
                <span className="pay-chip">
                  <img src="/assets/pay-khata.png" alt="" /> Khata
                </span>
              </div>
              <div className="phone-new-bill">Save &amp; Share Bill</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
