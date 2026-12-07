import { useEffect, useRef, useState, type ReactNode } from 'react';

/** How long each screen stays before the next one slides in. */
const AUTO_MS = 5000;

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

const RX_CART = [
  {
    name: 'Paracetamol 650 mg',
    batch: 'Batch PC2411 · Exp 08/2027',
    qty: '1 strip (15)',
    price: '₹30.90',
    schedule: null,
  },
  {
    name: 'Azithromycin 500 mg',
    batch: 'Batch AZ0925 · Exp 11/2027',
    qty: '3 tablets',
    price: '₹71.40',
    schedule: 'H1',
  },
  {
    name: 'Cough Syrup 100 ml',
    batch: 'Batch CS118 · Exp 03/2027',
    qty: '1 bottle',
    price: '₹112.00',
    schedule: null,
  },
];

const EXPIRING = [
  { name: 'Amoxicillin 500 mg', meta: 'Batch AM331 · 40 tablets', when: 'Expired', tone: 'danger' },
  { name: 'Cetirizine 10 mg', meta: 'Batch CT207 · 3 strips', when: 'Dec 2026', tone: 'warn' },
  { name: 'ORS Orange 21 g', meta: 'Batch OR552 · 12 sachets', when: 'Feb 2027', tone: 'info' },
] as const;

const REGISTERS = [
  { name: 'Prescription register', count: '128 entries' },
  { name: 'Schedule H1 register', count: '14 entries' },
  { name: 'Schedule X register', count: '0 entries' },
];

function KiranaHome() {
  return (
    <div className="phone-frame">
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
            <img src="/assets/reports.png" alt="" />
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
  );
}

function CounterDesktop() {
  return (
    <div className="desktop-frame">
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
  );
}

function MedicalBill() {
  return (
    <div className="phone-frame is-rx">
      <div className="phone-notch" />
      <div className="phone-head">
        <div>
          <div className="phone-shop">Sri Venkateswara Medicals</div>
          <div className="phone-greet">New bill</div>
        </div>
        <span className="status-pill rx-pill">Rx added</span>
      </div>

      <div className="rx-search">
        <span aria-hidden="true">⌕</span> Search brand or salt…
      </div>

      <div className="mini-card rx-lines">
        {RX_CART.map((m) => (
          <div key={m.name} className="rx-line">
            <div className="rx-line-info">
              <div className="rx-line-name">
                {m.name}
                {m.schedule ? <span className="rx-badge">{m.schedule}</span> : null}
              </div>
              <div className="rx-line-meta">{m.batch}</div>
              <div className="rx-line-qty">{m.qty}</div>
            </div>
            <strong className="num">{m.price}</strong>
          </div>
        ))}
      </div>

      <div className="rx-card">
        <strong>Prescription · Dr. S. Rao</strong>
        <span>Reg. no. 45213 · goes into the H1 register</span>
      </div>

      <div className="mini-card rx-totals">
        <div>
          <span>Items (MRP)</span>
          <span className="num">₹214.30</span>
        </div>
        <div>
          <span>Discount 10%</span>
          <span className="num">−₹21.43</span>
        </div>
        <div className="rx-grand">
          <strong>Total</strong>
          <strong className="num">₹192.87</strong>
        </div>
      </div>

      <div className="rx-save">Save &amp; Share Bill</div>
      <div className="rx-licence">DL 20B/TS/2024/1123 · Pharmacist on every bill</div>
    </div>
  );
}

function ExpiryRegisters() {
  return (
    <div className="phone-frame is-rx">
      <div className="phone-notch" />
      <div className="phone-head">
        <div>
          <div className="phone-shop">Sri Venkateswara Medicals</div>
          <div className="phone-greet">Expiry &amp; registers</div>
        </div>
        <span className="status-pill rx-pill">FEFO on</span>
      </div>

      <div className="exp-chips">
        <span className="exp-chip tone-danger">
          <strong className="num">2</strong> Expired
        </span>
        <span className="exp-chip tone-warn">
          <strong className="num">5</strong> This month
        </span>
        <span className="exp-chip tone-info">
          <strong className="num">14</strong> 3 months
        </span>
      </div>

      <div className="mini-card">
        <div className="mini-card-head">
          <strong>Expiring stock</strong>
          <span>Return or write off</span>
        </div>
        <div className="exp-rows">
          {EXPIRING.map((x) => (
            <div key={x.name} className="exp-row">
              <div className="mini-bill-info">
                <div className="mini-bill-name">{x.name}</div>
                <div className="mini-bill-meta">{x.meta}</div>
              </div>
              <span className={`mini-tag exp-tag tone-${x.tone}`}>{x.when}</span>
            </div>
          ))}
        </div>
        <div className="exp-actions">
          <span>Return to supplier</span>
          <span>Write off</span>
        </div>
      </div>

      <div className="mini-card">
        <div className="mini-card-head">
          <strong>Drug registers</strong>
          <span>Filled from bills</span>
        </div>
        <div className="exp-rows">
          {REGISTERS.map((r) => (
            <div key={r.name} className="exp-row">
              <div className="mini-bill-info">
                <div className="mini-bill-name">{r.name}</div>
                <div className="mini-bill-meta">{r.count}</div>
              </div>
              <span className="reg-pdf">PDF</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const SLIDES: { id: string; tab: string; caption: string; render: () => ReactNode }[] = [
  {
    id: 'home',
    tab: 'Shop home',
    caption: 'Today’s sales, profit and recent bills the moment you open the app.',
    render: KiranaHome,
  },
  {
    id: 'counter',
    tab: 'Counter PC',
    caption: 'Quick-sell shelf and split payments on the counter computer.',
    render: CounterDesktop,
  },
  {
    id: 'medical',
    tab: 'Medical bill',
    caption: 'Medicines by strip or tablet, with batch, expiry and prescription on the bill.',
    render: MedicalBill,
  },
  {
    id: 'expiry',
    tab: 'Expiry & registers',
    caption: 'Expiring stock and the Rx, H1 and X registers, filled from every bill.',
    render: ExpiryRegisters,
  },
];

function usePrefersReducedMotion() {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    const on = () => setReduced(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return reduced;
}

/** The hero's app preview: real screens from the app, one after another. */
export function HeroPreview() {
  const [index, setIndex] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const reduced = usePrefersReducedMotion();
  const touchX = useRef<number | null>(null);
  const count = SLIDES.length;
  const shellRef = useRef<HTMLDivElement>(null);
  const [inView, setInView] = useState(true);
  // only play while the hero is on screen: on phones each slide has its own height, so changing
  // slides while the reader is further down the page would move what they are reading
  useEffect(() => {
    const el = shellRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => setInView(!!e?.isIntersecting), {
      threshold: 0.25,
    });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const playing = !hovered && !focused && !reduced && inView;

  // restarts on every change, so a tap gives the chosen screen its full time
  useEffect(() => {
    if (!playing) return;
    const t = window.setTimeout(() => setIndex((i) => (i + 1) % count), AUTO_MS);
    return () => window.clearTimeout(t);
  }, [index, playing, count]);

  // on phones the tab strip scrolls sideways: keep the current tab in view (sideways only, never the page)
  const tabsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = tabsRef.current;
    const tab = strip?.children[index] as HTMLElement | undefined;
    if (!strip || !tab || strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollTo({
      left: tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2,
      behavior: reduced ? 'auto' : 'smooth',
    });
  }, [index, reduced]);

  const go = (step: number) => setIndex((i) => (i + step + count) % count);
  const active = SLIDES[index]!;

  return (
    <div
      ref={shellRef}
      className="preview-shell"
      role="region"
      aria-roledescription="carousel"
      aria-label="Yapaaram app screens"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocused(false);
      }}
    >
      <div
        ref={tabsRef}
        className="preview-toggle carousel-tabs"
        role="tablist"
        aria-label="Choose a screen"
      >
        {SLIDES.map((s, i) => (
          <button
            key={s.id}
            type="button"
            role="tab"
            id={`hero-tab-${s.id}`}
            aria-selected={i === index}
            aria-controls={`hero-slide-${s.id}`}
            className={`preview-tab ${i === index ? 'is-active' : ''}`}
            onClick={() => setIndex(i)}
          >
            {s.tab}
            {i === index && playing ? (
              <span
                key={index}
                className="carousel-progress"
                style={{ animationDuration: `${AUTO_MS}ms` }}
                aria-hidden="true"
              />
            ) : null}
          </button>
        ))}
      </div>

      <div
        className="carousel-stage"
        onTouchStart={(e) => {
          touchX.current = e.touches[0]?.clientX ?? null;
        }}
        onTouchEnd={(e) => {
          const start = touchX.current;
          touchX.current = null;
          const end = e.changedTouches[0]?.clientX;
          if (start == null || end == null) return;
          if (Math.abs(end - start) > 40) go(end < start ? 1 : -1);
        }}
      >
        {SLIDES.map((s, i) => (
          <div
            key={s.id}
            id={`hero-slide-${s.id}`}
            role="tabpanel"
            aria-roledescription="slide"
            aria-labelledby={`hero-tab-${s.id}`}
            aria-hidden={i !== index}
            inert={i !== index}
            className={`carousel-slide ${i === index ? 'is-active' : ''}`}
          >
            {s.render()}
          </div>
        ))}
      </div>

      <div className="carousel-foot">
        <button
          type="button"
          className="carousel-arrow"
          aria-label="Previous screen"
          onClick={() => go(-1)}
        >
          ‹
        </button>
        <p className="carousel-caption" aria-live={playing ? 'off' : 'polite'}>
          {active.caption}
        </p>
        <button
          type="button"
          className="carousel-arrow"
          aria-label="Next screen"
          onClick={() => go(1)}
        >
          ›
        </button>
      </div>
    </div>
  );
}
