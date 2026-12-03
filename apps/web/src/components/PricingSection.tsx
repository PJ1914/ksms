import { useState } from 'react';
import { DURATION_OPTIONS, PLANS, SITE_CONFIG, type PlanTier } from '../data/content';
import { type BillingMonths, calculatePlanQuote, formatINR } from '../utils/pricing';

interface PricingSectionProps {
  onSelectPlan: (planName: string, months: BillingMonths) => void;
}

export function PricingSection({ onSelectPlan }: PricingSectionProps) {
  const [months, setMonths] = useState<BillingMonths>(6);

  return (
    <section id="plans" className="section section-alt">
      <div className="container">
        <div className="section-head">
          <span className="eyebrow">Simple, Honest Plans</span>
          <h2>Pay for what your shop actually needs</h2>
          <p>
            Start with a 14-day free trial. No setup fees, no hidden hardware lock-in—switch plans
            or save when you pay for 3, 6 or 12 months.
          </p>
        </div>

        <div className="duration-bar" role="radiogroup" aria-label="Billing duration">
          {DURATION_OPTIONS.map((opt) => {
            const active = months === opt.months;
            return (
              <button
                key={opt.months}
                type="button"
                role="radio"
                aria-checked={active}
                className={`duration-pill ${active ? 'is-active' : ''}`}
                onClick={() => setMonths(opt.months)}
              >
                <span>{opt.label}</span>
                {opt.badge ? <span className="duration-badge">{opt.badge}</span> : null}
              </button>
            );
          })}
        </div>

        <div className="plans-grid">
          {PLANS.map((plan: PlanTier) => {
            const q = calculatePlanQuote(plan.monthlyPrice, months, plan.durationDiscounts);
            const hasDiscount = q.discountPercent !== '0';
            return (
              <article key={plan.code} className={`plan-card ${plan.popular ? 'is-popular' : ''}`}>
                {plan.popular ? <div className="plan-popular-tag">Most Popular</div> : null}
                <div className="plan-header">
                  <h3>{plan.name}</h3>
                  <p>{plan.tagline}</p>
                </div>

                <div className="plan-price-block">
                  <div className="plan-price-row">
                    <span className="plan-amount num">{formatINR(q.effectiveMonthly)}</span>
                    <span className="plan-period">/ month</span>
                  </div>
                  <div className="plan-billing-note num">
                    {months === 1 ? (
                      <span>Billed monthly · GST extra if applicable</span>
                    ) : (
                      <span>
                        {formatINR(q.netTotal)} for {months} months
                        {hasDiscount ? (
                          <strong className="plan-save"> · Save {formatINR(q.savings)}</strong>
                        ) : null}
                      </span>
                    )}
                  </div>
                </div>

                <div className="plan-limits">{plan.limits}</div>

                <ul className="plan-features">
                  {plan.features.map((feat) => (
                    <li key={feat}>
                      <span className="check-dot" aria-hidden="true">
                        ✓
                      </span>
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                {plan.contactOnly ? (
                  <button
                    type="button"
                    className="btn btn-secondary btn-full"
                    onClick={() => onSelectPlan(plan.name, months)}
                  >
                    {plan.cta}
                  </button>
                ) : (
                  <>
                    <a
                      href={SITE_CONFIG.appUrl}
                      target="_blank"
                      rel="noreferrer"
                      className={`btn ${plan.popular ? 'btn-primary' : 'btn-secondary'} btn-full`}
                    >
                      {plan.cta}
                    </a>
                    <button
                      type="button"
                      className="plan-demo-link"
                      onClick={() => onSelectPlan(plan.name, months)}
                    >
                      Or ask for a demo of {plan.name}
                    </button>
                  </>
                )}
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
