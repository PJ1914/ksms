import { useEffect, useState, type FormEvent } from 'react';
import { HeroPreview } from './components/HeroPreview';
import { LegalModal, type LegalDocKey } from './components/LegalModal';
import { PricingSection } from './components/PricingSection';
import {
  FAQS,
  SERVICES,
  SHOP_KINDS,
  SHOWCASE_TABS,
  SITE_CONFIG,
  TRUST_PILLARS,
} from './data/content';
import { type BillingMonths, buildWhatsAppDemoUrl, validateIndianPhone } from './utils/pricing';

const SHOP_TYPES = [
  'Kirana & General Store',
  'Supermarket / Mini-Mart',
  'Wholesale / Distributor / Agency',
  'Fertilizer, Seeds & Pesticides Store',
  'Medical / Pharmacy',
  'Other Retail Shop',
] as const;

/** Shop types we are still building dedicated features for. */
const COMING_SOON_TYPES: readonly string[] = ['Fertilizer, Seeds & Pesticides Store'];

/** What a medical shop gets today (all of it is in the app; keep this list honest). */
const MEDICAL_FEATURES = [
  {
    title: 'Medicines by brand or salt',
    detail:
      'Search Paracetamol and see every brand. Import your medicine list instead of typing it.',
  },
  {
    title: 'Batch, expiry & MRP on every strip',
    detail:
      'Receive supplier bills with batch, expiry, MRP and free quantity. Sell by strip or loose tablet.',
  },
  {
    title: 'Never bill an expired strip',
    detail:
      'The earliest-expiring batch is billed first and expired batches are blocked. Return or write off from the Expiry screen.',
  },
  {
    title: 'Prescriptions & drug registers',
    detail:
      'Schedule H, H1 and X medicines ask for a prescription; Rx, H1 and X registers fill themselves, with PDF export.',
  },
  {
    title: 'Licence on every bill',
    detail: 'Your drug licence numbers and registered pharmacist are printed on each GST bill.',
  },
  {
    title: 'Order list & pharmacy reports',
    detail:
      'Share a list of medicines running low with your supplier; see sales, GST and purchase reports.',
  },
];

const SHOP_STATUS_LABEL = {
  ready: 'Ready today',
  dedicated: 'Dedicated mode',
  basics: 'Basics ready · more coming',
} as const;

const LEGAL_HASHES: Record<string, LegalDocKey> = {
  '#privacy': 'privacy',
  '#terms': 'terms',
  '#refund': 'refund',
};

export function App() {
  const [menuOpen, setMenuOpen] = useState(false);
  const [activeTabId, setActiveTabId] = useState(SHOWCASE_TABS[0]!.id);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [legalDoc, setLegalDoc] = useState<LegalDocKey | null>(null);

  // Demo / callback form state
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [shopName, setShopName] = useState('');
  const [city, setCity] = useState('');
  const [shopType, setShopType] = useState<string>(SHOP_TYPES[0]);
  const [selectedPlanNote, setSelectedPlanNote] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [submittedUrl, setSubmittedUrl] = useState<string | null>(null);

  // Policy links can be shared and opened directly: /#privacy, /#terms, /#refund (app stores ask for a URL)
  useEffect(() => {
    const open = () => {
      const key = LEGAL_HASHES[window.location.hash];
      if (key) setLegalDoc(key);
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);

  function closeLegal() {
    setLegalDoc(null);
    if (LEGAL_HASHES[window.location.hash]) {
      history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  }

  const activeShowcase = SHOWCASE_TABS.find((t) => t.id === activeTabId) ?? SHOWCASE_TABS[0]!;

  function handleSelectPlan(planName: string, months: BillingMonths) {
    setSelectedPlanNote(`${planName} plan (${months === 1 ? 'Monthly' : `${months} months`})`);
    setSubmittedUrl(null);
    document.getElementById('demo')?.scrollIntoView({ behavior: 'smooth' });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError(null);
    if (name.trim().length < 2) {
      setFormError('Please enter your name.');
      return;
    }
    if (!validateIndianPhone(phone)) {
      setFormError('Please enter a valid 10-digit Indian mobile number.');
      return;
    }
    if (shopName.trim().length < 2) {
      setFormError('Please enter your shop name.');
      return;
    }

    const url = buildWhatsAppDemoUrl(SITE_CONFIG.whatsappNumber, {
      name,
      phone,
      shopName: selectedPlanNote
        ? `${shopName.trim()} — Interested in ${selectedPlanNote}`
        : shopName,
      city,
      shopType,
    });
    setSubmittedUrl(url);
  }

  const quickWhatsAppUrl = buildWhatsAppDemoUrl(SITE_CONFIG.whatsappNumber, {
    name: 'Shop Owner',
    phone: '',
    shopName: 'My Retail Shop',
    city: '',
    shopType: 'Kirana & General Store',
  });

  return (
    <div className="page">
      {/* Top Navbar */}
      <header className="nav-wrap">
        <div className="container nav">
          <a href="#top" className="brand" aria-label="Yapaaram Home">
            <img src="/assets/icon.png" alt="Yapaaram logo" className="brand-icon" />
            <div>
              <span className="brand-name">Yapaaram</span>
              <span className="brand-sub">Shop OS for India</span>
            </div>
          </a>

          <nav className="nav-links" aria-label="Primary navigation">
            <a href="#shops">Who It&apos;s For</a>
            <a href="#services">Services</a>
            <a href="#medical">Medical Shops</a>
            <a href="#work">How It Works</a>
            <a href="#plans">Plans</a>
            <a href="#faq">FAQ</a>
          </nav>

          <div className="nav-actions">
            <a
              href={SITE_CONFIG.appUrl}
              target="_blank"
              rel="noreferrer"
              className="btn btn-ghost btn-sm"
            >
              Open Web App
            </a>
            <a href="#demo" className="btn btn-primary btn-sm">
              Book Free Demo
            </a>
            <button
              type="button"
              className="nav-burger"
              aria-label="Toggle navigation menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
            >
              {menuOpen ? '✕' : '☰'}
            </button>
          </div>
        </div>

        {menuOpen ? (
          <div className="mobile-menu">
            <a href="#shops" onClick={() => setMenuOpen(false)}>
              Who It&apos;s For
            </a>
            <a href="#services" onClick={() => setMenuOpen(false)}>
              Services
            </a>
            <a href="#medical" onClick={() => setMenuOpen(false)}>
              Medical Shops
            </a>
            <a href="#work" onClick={() => setMenuOpen(false)}>
              How It Works
            </a>
            <a href="#plans" onClick={() => setMenuOpen(false)}>
              Plans &amp; Pricing
            </a>
            <a href="#faq" onClick={() => setMenuOpen(false)}>
              FAQ
            </a>
            <a href="#demo" className="btn btn-primary btn-full" onClick={() => setMenuOpen(false)}>
              Book Free Demo
            </a>
          </div>
        ) : null}
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="hero">
          <div className="container hero-grid">
            <div className="hero-copy">
              <span className="eyebrow">
                Built for Indian Kirana, Medical &amp; Wholesale Shops
              </span>
              <h1>
                Bill in 3 taps. Track every rupee.{' '}
                <span className="hero-accent">Even when the network is weak.</span>
              </h1>
              <p className="hero-lead">
                Yapaaram replaces paper registers and slow billing software with one calm app for
                fast barcode billing, loose &amp; packed stock, digital khata, GST invoices, and
                true daily profit—on your Android phone and counter computer. Medical shops get
                batches, expiry, prescriptions and drug registers too.
              </p>

              <div className="hero-ctas">
                <a
                  href={SITE_CONFIG.appUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-accent btn-lg"
                >
                  Start 14-day Free Trial
                </a>
                {SITE_CONFIG.apkUrl ? (
                  <a href={SITE_CONFIG.apkUrl} className="btn btn-secondary btn-lg" download>
                    Download Android App
                  </a>
                ) : (
                  <a href="#demo" className="btn btn-secondary btn-lg">
                    Book a Free Demo
                  </a>
                )}
                <a
                  href={quickWhatsAppUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="btn btn-secondary btn-lg"
                >
                  Chat on WhatsApp
                </a>
              </div>

              <div className="hero-proof">
                <div>
                  <strong className="num">14-day</strong>
                  <span>Free full trial</span>
                </div>
                <div className="hero-proof-sep" />
                <div>
                  <strong className="num">Weak net</strong>
                  <span>Bills are never lost</span>
                </div>
                <div className="hero-proof-sep" />
                <div>
                  <strong className="num">Phone + PC</strong>
                  <span>Share one set of books</span>
                </div>
              </div>
            </div>

            <div className="hero-visual">
              <HeroPreview />
            </div>
          </div>
        </section>

        {/* Trust Pillars */}
        <section className="trust-strip" aria-label="Core guarantees">
          <div className="container trust-grid">
            {TRUST_PILLARS.map((item) => (
              <div key={item.label} className="trust-item">
                <span className="trust-dot" aria-hidden="true">
                  ✓
                </span>
                <div>
                  <strong>{item.label}</strong>
                  <p>{item.detail}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Who it's for */}
        <section id="shops" className="section section-shops">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">Who It&apos;s For</span>
              <h2>One app for every kind of Indian shop</h2>
              <p>
                From a corner kirana to a medicine counter or a wholesale agency, Yapaaram fits the
                way you already sell. Here is exactly what each shop gets today.
              </p>
            </div>

            <div className="shops-grid">
              {SHOP_KINDS.map((k) => (
                <article key={k.id} className="shop-card">
                  <div className="shop-card-top">
                    <div className={`service-art tint-${k.tint}`}>
                      <img src={k.art} alt="" loading="lazy" />
                    </div>
                    <span className={`shop-status shop-status-${k.status}`}>
                      {SHOP_STATUS_LABEL[k.status]}
                    </span>
                  </div>
                  <h3>{k.title}</h3>
                  <ul className="service-list">
                    {k.points.map((pt) => (
                      <li key={pt}>
                        <span className="check-dot" aria-hidden="true">
                          ✓
                        </span>
                        <span>{pt}</span>
                      </li>
                    ))}
                  </ul>
                  {k.id === 'medical' ? (
                    <a href="#medical" className="shop-card-link">
                      See the medical shop features →
                    </a>
                  ) : (
                    <a
                      href="#demo"
                      className="shop-card-link"
                      onClick={() => setShopType(k.demoType)}
                    >
                      Book a demo for this shop →
                    </a>
                  )}
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Services / Features */}
        <section id="services" className="section">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow">Our Services</span>
              <h2>Everything your counter needs — nothing you don&apos;t</h2>
              <p>
                Designed around real Indian retail habits: loose weights, repeat daily staples,
                part-khata payments, and reliable profit tracking.
              </p>
            </div>

            <div className="services-grid">
              {SERVICES.map((svc) => (
                <article key={svc.id} className="service-card">
                  <div className="service-top">
                    <div className={`service-art tint-${svc.tint}`}>
                      <img src={svc.art} alt={svc.title} loading="lazy" />
                    </div>
                    <span className={`service-badge tint-${svc.tint}`}>{svc.badge}</span>
                  </div>
                  <h3>{svc.title}</h3>
                  <p className="service-desc">{svc.description}</p>
                  <ul className="service-list">
                    {svc.highlights.map((h) => (
                      <li key={h}>
                        <span className="check-dot" aria-hidden="true">
                          ✓
                        </span>
                        <span>{h}</span>
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* Medical shops */}
        <section id="medical" className="section section-alt">
          <div className="container">
            <div className="section-head">
              <span className="eyebrow eyebrow-medical">New · For Medical Shops</span>
              <h2>Run your medical shop on Yapaaram</h2>
              <p>
                Pick &ldquo;Medical&rdquo; when you sign up and the app turns into a pharmacy
                counter: batches, expiry, MRP, prescriptions and drug registers, with the same fast
                billing, khata and GST.
              </p>
            </div>

            <div className="medical-grid">
              {MEDICAL_FEATURES.map((f) => (
                <article key={f.title} className="service-card medical-card">
                  <span className="medical-tick" aria-hidden="true">
                    ✓
                  </span>
                  <h3>{f.title}</h3>
                  <p className="service-desc">{f.detail}</p>
                </article>
              ))}
            </div>

            <div className="medical-ctas">
              <a
                href={SITE_CONFIG.appUrl}
                target="_blank"
                rel="noreferrer"
                className="btn btn-accent btn-lg"
              >
                Start free trial as a medical shop
              </a>
              <a
                href="#demo"
                className="btn btn-secondary btn-lg"
                onClick={() => setShopType('Medical / Pharmacy')}
              >
                Book a pharmacy demo
              </a>
            </div>
          </div>
        </section>

        {/* Interactive "Our Work / How It Works" Showcase */}
        <section id="work" className="section section-deep">
          <div className="container">
            <div className="section-head section-head-light">
              <span className="eyebrow eyebrow-light">How Yapaaram Works</span>
              <h2>Built for every kind of Indian counter</h2>
              <p>
                See how shopkeepers, wholesale counters, and multi-branch owners run their day on
                Yapaaram from opening bell to daily closing.
              </p>
            </div>

            <div className="showcase-tabs" role="tablist" aria-label="Shop type workflows">
              {SHOWCASE_TABS.map((tab) => {
                const active = tab.id === activeShowcase.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    className={`showcase-tab ${active ? 'is-active' : ''}`}
                    onClick={() => setActiveTabId(tab.id)}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="showcase-card">
              <div className="showcase-left">
                <div className="showcase-metric">
                  <strong className="num">{activeShowcase.metric}</strong>
                  <span>{activeShowcase.metricLabel}</span>
                </div>
                <h3>{activeShowcase.headline}</h3>
                <p className="showcase-summary">{activeShowcase.summary}</p>
                <div className="showcase-art-wrap">
                  <img src={activeShowcase.art} alt={activeShowcase.label} loading="lazy" />
                </div>
              </div>

              <div className="showcase-steps">
                {activeShowcase.steps.map((step, idx) => (
                  <div key={step.title} className="step-card">
                    <div className="step-num num">0{idx + 1}</div>
                    <div>
                      <h4>{step.title}</h4>
                      <p>{step.detail}</p>
                    </div>
                  </div>
                ))}
                <div className="showcase-cta-row">
                  <a href="#demo" className="btn btn-accent">
                    See this live in a 10-min demo
                  </a>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Plans & Pricing */}
        <PricingSection onSelectPlan={handleSelectPlan} />

        {/* Demo & WhatsApp Callback */}
        <section id="demo" className="section">
          <div className="container demo-grid">
            <div className="demo-info">
              <span className="eyebrow">Get Started Today</span>
              <h2>Set up your shop in 10 minutes — we help you onboard free</h2>
              <p>
                Share your shop details and our team will walk you through billing, starter kirana
                categories, barcode setup, and khata migration on a quick call or WhatsApp chat.
              </p>

              <div className="demo-highlights">
                <div className="demo-point">
                  <img src="/assets/shopfront.png" alt="" />
                  <div>
                    <strong>Starter Kirana Catalog Ready</strong>
                    <span>
                      Common categories like Rice, Dal, Oils, Soaps &amp; Dairy auto-tag as you add
                      items.
                    </span>
                  </div>
                </div>
                <div className="demo-point">
                  <img src="/assets/sync-backup.png" alt="" />
                  <div>
                    <strong>No Extra Hardware Needed</strong>
                    <span>
                      Start right away with any Android phone camera—share bills as PDF, or open the
                      counter computer view later.
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="demo-form-card">
              <h3>Request a Free Shop Demo</h3>
              {selectedPlanNote ? (
                <div className="selected-plan-pill">
                  <span>Selected: {selectedPlanNote}</span>
                  <button
                    type="button"
                    onClick={() => setSelectedPlanNote(null)}
                    aria-label="Clear selected plan"
                  >
                    ✕
                  </button>
                </div>
              ) : null}

              <form onSubmit={handleSubmit} className="demo-form" noValidate>
                <label className="field">
                  <span>Your name</span>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. Ramesh Kumar"
                    autoComplete="name"
                    required
                  />
                </label>

                <label className="field">
                  <span>Mobile / WhatsApp number</span>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="10-digit number (e.g. 9876543210)"
                    autoComplete="tel"
                    required
                  />
                </label>

                <div className="field-row">
                  <label className="field">
                    <span>Shop name</span>
                    <input
                      type="text"
                      value={shopName}
                      onChange={(e) => setShopName(e.target.value)}
                      placeholder="e.g. Sri Sai Kirana"
                      required
                    />
                  </label>
                  <label className="field">
                    <span>City / Town</span>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="e.g. Hyderabad"
                    />
                  </label>
                </div>

                <label className="field">
                  <span>Shop type</span>
                  <select value={shopType} onChange={(e) => setShopType(e.target.value)}>
                    {SHOP_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </label>

                {COMING_SOON_TYPES.includes(shopType) ? (
                  <p className="field-hint">
                    Billing, batch &amp; expiry stock, khata and GST work for your shop today.
                    Features made for your trade, such as licence numbers on bills and registers,
                    are coming. Tell us what you need.
                  </p>
                ) : shopType === 'Medical / Pharmacy' ? (
                  <p className="field-hint">
                    Medical shops are fully supported: batches, expiry, MRP, prescriptions and Rx,
                    H1 &amp; X registers. We&apos;ll help you import your medicine list.
                  </p>
                ) : null}

                {formError ? (
                  <div className="form-error" role="alert">
                    {formError}
                  </div>
                ) : null}

                {submittedUrl ? (
                  <div className="form-success" role="status">
                    <strong>Ready to connect!</strong>
                    <p>
                      Tap below to send your pre-filled demo request directly on WhatsApp for the
                      fastest response.
                    </p>
                    <a
                      href={submittedUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="btn btn-primary btn-full"
                    >
                      Send Demo Request on WhatsApp →
                    </a>
                  </div>
                ) : (
                  <button type="submit" className="btn btn-primary btn-lg btn-full">
                    Book Free Demo
                  </button>
                )}
              </form>
            </div>
          </div>
        </section>

        {/* FAQ */}
        <section id="faq" className="section section-alt">
          <div className="container faq-wrap">
            <div className="section-head">
              <span className="eyebrow">Common Questions</span>
              <h2>Answers before you start</h2>
            </div>

            <div className="faq-list">
              {FAQS.map((item, idx) => {
                const isOpen = openFaq === idx;
                return (
                  <div key={item.question} className={`faq-item ${isOpen ? 'is-open' : ''}`}>
                    <button
                      type="button"
                      className="faq-q"
                      aria-expanded={isOpen}
                      onClick={() => setOpenFaq(isOpen ? null : idx)}
                    >
                      <span>{item.question}</span>
                      <span className="faq-icon" aria-hidden="true">
                        {isOpen ? '−' : '+'}
                      </span>
                    </button>
                    {isOpen ? <div className="faq-a">{item.answer}</div> : null}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="footer">
        <div className="container footer-grid">
          <div className="footer-brand">
            <div className="brand">
              <img src="/assets/icon.png" alt="Yapaaram" className="brand-icon" />
              <div>
                <span className="brand-name footer-brand-name">Yapaaram</span>
                <span className="brand-sub footer-brand-sub">
                  Billing, Stock &amp; Khata for Indian Retail
                </span>
              </div>
            </div>
            <p className="footer-about">
              Built for kirana, medical and wholesale shopkeepers who want fast counter billing,
              exact stock, and books that always match.
            </p>
          </div>

          <div className="footer-col">
            <h4>Product</h4>
            <a href="#shops">Who It&apos;s For</a>
            <a href="#services">Services</a>
            <a href="#medical">Medical Shops</a>
            <a href="#work">How It Works</a>
            <a href="#plans">Plans &amp; Pricing</a>
            <a href="#faq">FAQ</a>
          </div>

          <div className="footer-col">
            <h4>Get Started</h4>
            {SITE_CONFIG.apkUrl ? <a href={SITE_CONFIG.apkUrl}>Download Android App</a> : null}
            <a href={SITE_CONFIG.appUrl} target="_blank" rel="noreferrer">
              Open Web App
            </a>
            <a href="#demo">Book Free Demo</a>
            <a href={`mailto:${SITE_CONFIG.supportEmail}`}>{SITE_CONFIG.supportEmail}</a>
          </div>

          <div className="footer-col">
            <h4>Legal</h4>
            <button
              type="button"
              className="footer-link-btn"
              onClick={() => setLegalDoc('privacy')}
            >
              Privacy Policy
            </button>
            <button type="button" className="footer-link-btn" onClick={() => setLegalDoc('terms')}>
              Terms of Service
            </button>
            <button type="button" className="footer-link-btn" onClick={() => setLegalDoc('refund')}>
              Refund &amp; Cancellation
            </button>
          </div>
        </div>

        <div className="container footer-bottom">
          <span>© {new Date().getFullYear()} Yapaaram. All rights reserved.</span>
          <span>Made for Indian kirana, medical &amp; retail counters</span>
        </div>
      </footer>

      <LegalModal doc={legalDoc} onClose={closeLegal} />
    </div>
  );
}
