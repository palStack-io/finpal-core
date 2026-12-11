import React, { useCallback, useEffect, useState } from 'react';
import { goalService, type DebtCompare, type DebtCompareOrder } from '../../services/goalService';
import { accountService } from '../../services/accountService';
import { formatMoney, formatMoneyParts, tabular } from '../../styles/money';
import { apiErrorMessage } from '../../utils/apiError';
import { formatDate } from '../../utils/formatDate';
import { FillBar } from '../../motion';

/**
 * What you owe, inside the Accounts page's "What you owe" card (Wave 1 look, core catch-up Task 8).
 *
 * *** IT RECOMMENDS NEITHER ORDER. *** No trial shows smallest-first or highest-rate-first works better for everyone,
 * so both are shown with their interest and the month the last debt clears, and the person picks. Choosing saves the
 * debt plan (`PUT /goals/debt-plan`). A debt without a rate is asked for its rate; it is never simulated with a guess.
 *
 * *** CORE'S OWN FIGURES. *** Every number is the server's `GET /goals/debt-compare` (`src/services/goal/debt_compare.py`),
 * never hosted finPal's debt view: core states when the LAST debt clears and the interest along the way for each
 * order, not a per-debt timeline. No card of its own (it sits in the page's card) and no second list of the debts.
 *
 * Ported from finpal-premium f42f57a: web-ui/src/components/accounts/WhatYouOwe.tsx (the embedded view, rebuilt on
 * core's figures; no small-win line).
 */

type Method = 'snowball' | 'avalanche';

const muted: React.CSSProperties = { color: 'var(--text-secondary)', fontSize: '14px', lineHeight: 1.5 };
const field: React.CSSProperties = {
  minHeight: '40px', padding: '0 10px', borderRadius: '10px', border: '1px solid var(--border-light)',
  background: 'var(--surface-hover)', color: 'var(--text-primary)', fontSize: '14px', width: '120px',
};
const button: React.CSSProperties = {
  minHeight: '40px', padding: '0 16px', borderRadius: '20px', border: '1px solid var(--border-light)',
  background: 'var(--surface-hover)', color: 'var(--text-primary)', fontWeight: 600, cursor: 'pointer',
};

const TITLE: Record<Method, string> = { snowball: 'Smallest balance first', avalanche: 'Highest rate first' };
const HOW: Record<Method, string> = {
  snowball: 'Pay the minimums, and put the rest on the smallest balance.',
  avalanche: 'Pay the minimums, and put the rest on the highest rate.',
};

/** "Mar 2027": the month the last debt clears, counted from this month. */
function clearedBy(months: number | null): string {
  if (months == null) return 'not paid off at this amount';
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() + months);
  return `all paid off by ${formatDate(d, { month: 'short', year: 'numeric' })}`;
}

function RateField({ id, name, onSaved }: { id: number; name: string; onSaved: () => void }) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const apr = parseFloat(value.replace(',', '.'));
    if (!Number.isFinite(apr) || apr < 0 || apr > 100) { setError('Type the yearly rate as a number, like 19.99.'); return; }
    try {
      await accountService.updateAccount(id, { apr });
      onSaved();
    } catch (e) {
      setError(apiErrorMessage(e as never, 'That rate did not save. Try again in a moment.'));
    }
  };
  return (
    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '8px', marginTop: '8px' }}>
      <span style={muted}>{`${name}: add the rate from your statement to see what this costs:`}</span>
      <input aria-label={`Interest rate for ${name}, percent a year`} inputMode="decimal" value={value}
        onChange={(e) => setValue(e.target.value)} placeholder="19.99" style={field} />
      <button type="button" onClick={() => void save()} style={button}>Save</button>
      {error && <span role="alert" style={{ ...muted, color: 'var(--text-primary)' }}>{error}</span>}
    </div>
  );
}

function OrderColumn({ method, order, names, currency, chosen, onChoose, share }: {
  method: Method; order: DebtCompareOrder; names: Record<string, string>; currency: string; chosen: boolean;
  onChoose: (m: Method) => void;
  /** This order's interest as a share of the larger of the two (a bar's length, nothing more). */
  share: number;
}) {
  return (
    <div data-testid={`order-${method}`} className="fp-owe-order">
      <h3 style={{ fontSize: '16px', fontWeight: 600, color: 'var(--text-primary)', margin: '0 0 4px' }}>
        {TITLE[method]}
      </h3>
      <p style={{ ...muted, margin: '0 0 12px' }}>{HOW[method]}</p>
      <ol style={{ margin: '0 0 12px', paddingLeft: '20px', color: 'var(--text-primary)', fontSize: '14px' }}>
        {order.ids.map((id) => <li key={id} style={{ marginBottom: '4px' }}>{names[String(id)]}</li>)}
      </ol>
      <p style={{ ...muted, margin: '0 0 8px' }}>{clearedBy(order.never ? null : order.months)}</p>
      <span className="fp-owe-order__bar" aria-hidden="true">
        <FillBar value={share} style={{ background: method === 'avalanche' ? 'var(--brand-main-green)' : 'var(--kt-seg-2, #8fb59a)' }} />
      </span>
      {!order.never && order.interest_total != null && (
        <p style={{ margin: '0 0 12px', color: 'var(--text-primary)', fontSize: '15px' }}>
          Interest along the way:{' '}
          <strong style={tabular}>{formatMoney(order.interest_total, { currency })}</strong>
        </p>
      )}
      {chosen
        ? <span style={{ ...muted, fontWeight: 600 }}>Your order</span>
        : <button type="button" onClick={() => onChoose(method)} style={button}>Use this order</button>}
    </div>
  );
}

export function WhatYouOwe() {
  const [view, setView] = useState<DebtCompare | null>(null);
  const [amount, setAmount] = useState('');
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (monthly?: number) => {
    try {
      const v = await goalService.getDebtCompare(monthly);
      setView(v);
      if (v?.monthly_amount != null && monthly === undefined) setAmount(String(v.monthly_amount));
    } catch (e) {
      setError(apiErrorMessage(e as never, 'What you owe could not load just now.'));
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  if (error) return <p role="alert" style={muted}>{error}</p>;
  if (!view || view.debt_count === 0) return null;

  const currency = view.currency_code;
  const parsed = () => {
    const n = parseFloat(amount.replace(',', '.'));
    return Number.isFinite(n) && n > 0 ? n : undefined;
  };
  const tryAmount = () => { const n = parsed(); if (n !== undefined) void load(n); };
  const choose = async (method: Method) => {
    const n = parsed();
    await goalService.setDebtPlan(method, n);
    await load(n);
  };
  const orders = view.orders;
  const interest = (o: DebtCompareOrder) => (o.never || o.interest_total == null ? 0 : o.interest_total);
  const most = orders ? Math.max(interest(orders.snowball), interest(orders.avalanche)) : 0;

  return (
    <section aria-labelledby="what-you-owe-plan" className="fp-owe-plan" data-testid="what-you-owe-plan">
      <h3 id="what-you-owe-plan" className="fp-owe-plan__title">
        {view.monthly_amount != null
          ? `Two ways out, paying ${formatMoney(view.monthly_amount, { currency })} a month`
          : 'Two ways out'}
      </h3>
      {view.missing_rate_ids.map((id) => (
        <div key={id} data-testid={`debt-${id}`}>
          <RateField id={id} name={view.names[String(id)]} onSaved={() => void load(parsed())} />
        </div>
      ))}
      <div className="fp-owe-plan__amount">
        <label htmlFor="owe-amount">Each month toward these:</label>
        <span className="fp-money-field">
          <span aria-hidden="true">{formatMoneyParts(0, { currency }).symbol}</span>
          <input id="owe-amount" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') tryAmount(); }} />
        </span>
        <button type="button" onClick={tryAmount} className="fp-owe-plan__try">Show me</button>
      </div>
      {view.monthly_amount == null && (
        <p style={{ ...muted, margin: '0 0 8px' }}>Type what you can put toward these each month to see both orders.</p>
      )}
      {view.missing_rate_ids.length > 0 && view.compared_ids.length > 0 && (
        <p style={{ ...muted, margin: '0 0 8px' }}>
          {`Comparing ${view.compared_ids.length} of ${view.debt_count} debts. Add the other rates to include them.`}
        </p>
      )}
      {orders && (view.same_for_you ? (
        <p data-testid="same-for-you" style={{ color: 'var(--text-primary)', fontSize: '15px', margin: 0 }}>
          {orders.avalanche.never
            ? 'Both orders are the same for you, and at this amount neither pays these off.'
            : `Both orders are the same for you: about ${formatMoney(interest(orders.avalanche), { currency })} in interest along the way.`}
        </p>
      ) : (
        <>
          <div className="fp-owe-plan__orders">
            {(['avalanche', 'snowball'] as Method[]).map((m) => (
              <OrderColumn key={m} method={m} order={orders[m]} names={view.names} currency={currency}
                share={most > 0 ? interest(orders[m]) / most : 0}
                chosen={view.plan_method === m} onChoose={(x) => void choose(x)} />
            ))}
          </div>
          <p style={{ ...muted, margin: 0, fontSize: '14px' }}>
            Smallest first gives you an early finish to see. Highest rate first costs less interest. Neither is proven
            better for everyone.
          </p>
        </>
      ))}
    </section>
  );
}
