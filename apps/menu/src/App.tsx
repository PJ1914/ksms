import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ApiError,
  ONLINE_PAY,
  OfflineError,
  getMenu,
  getStatus,
  newKey,
  placeOrder,
  type Menu,
  type MenuItem,
  type MenuOption,
  type OrderStatus,
} from './api';
import {
  addLine,
  changeQuantity,
  itemCount,
  removeProduct,
  rupees,
  setNote,
  totalOf,
  type CartLine,
} from './cart';
import { NO_MENU, OFFLINE, errorText, isFinal, stateText } from './labels';
import { clear, load, save } from './store';

/** /m/{tableToken} is the menu; /m/o/{statusToken} is the order status page. */
function route(): { kind: 'menu'; token: string } | { kind: 'status'; token: string } | null {
  const parts = window.location.pathname
    .replace(/^\/m\/?/, '')
    .split('/')
    .filter(Boolean);
  if (parts[0] === 'o' && parts[1]) return { kind: 'status', token: parts[1] };
  if (parts[0] && parts.length === 1) return { kind: 'menu', token: parts[0] };
  return null;
}

export function App() {
  const [r, setR] = useState(route);
  if (!r) return <Notice text={NO_MENU} />;
  return r.kind === 'status' ? (
    <StatusPage token={r.token} />
  ) : (
    <MenuPage
      token={r.token}
      onPlaced={(statusToken) => {
        window.history.replaceState(null, '', `/m/o/${statusToken}`);
        setR(route());
      }}
    />
  );
}

function Notice({ text, retry }: { text: string; retry?: () => void }) {
  return (
    <main className="wrap center" role="alert">
      <p className="notice">{text}</p>
      {retry ? (
        <button className="btn primary" onClick={retry}>
          Try again
        </button>
      ) : null}
    </main>
  );
}

const Dot = ({ veg }: { veg: boolean }) => (
  <span
    className={`dot ${veg ? 'veg' : 'non'}`}
    role="img"
    aria-label={veg ? 'Vegetarian' : 'Non-vegetarian'}
  />
);

type Page = 'menu' | 'order';

function MenuPage({ token, onPlaced }: { token: string; onPlaced: (statusToken: string) => void }) {
  const [menu, setMenu] = useState<Menu | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const [lines, setLines] = useState<CartLine[]>([]);
  const [key, setKey] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [page, setPage] = useState<Page>('menu');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [retry, setRetry] = useState<(() => void) | null>(null);
  const scope = useRef('');
  // Refs, not state: two taps in the same instant must see the same key and the same in-flight flag.
  const keyRef = useRef<string | null>(null);
  const inflight = useRef(false);

  const fetchMenu = useCallback(() => {
    setProblem(null);
    getMenu(token)
      .then((m) => {
        setMenu(m);
        if (scope.current !== `${m.shopName}|${m.table}`) {
          scope.current = `${m.shopName}|${m.table}`;
          const s = load(scope.current);
          setLines(s.lines);
          setKey(s.key);
          keyRef.current = s.key;
          setName(s.name);
        }
        document.title = `${m.shopName} · ${m.table}`;
      })
      .catch((e: unknown) => {
        if (e instanceof OfflineError) setProblem(OFFLINE);
        else setGone(true);
      });
  }, [token]);
  useEffect(fetchMenu, [fetchMenu]);

  // keep the cart across a refresh
  useEffect(() => {
    if (scope.current) save({ scope: scope.current, lines, key, name });
  }, [lines, key, name]);

  /** Any change to the cart is a different order, so it gets a new Idempotency-Key when placed. */
  const edit = (next: CartLine[]) => {
    setLines(next);
    setKey(null);
    keyRef.current = null;
    setMessage(null);
    setRetry(null);
  };

  if (gone) return <Notice text={NO_MENU} />;
  if (problem) return <Notice text={problem} retry={fetchMenu} />;
  if (!menu)
    return (
      <main className="wrap center" aria-busy="true">
        Loading the menu…
      </main>
    );

  const count = itemCount(lines);

  async function place(payMode: 'COUNTER' | 'ONLINE') {
    if (inflight.current || lines.length === 0) return;
    inflight.current = true;
    const orderKey = keyRef.current ?? newKey();
    keyRef.current = orderKey;
    setKey(orderKey);
    setBusy(true);
    setMessage(null);
    setRetry(null);
    try {
      const res = await placeOrder(token, orderKey, {
        payMode,
        ...(name.trim() ? { name: name.trim() } : {}),
        items: lines.map((l) => ({
          productId: l.productId,
          unitId: l.unitId,
          quantity: String(l.quantity),
          ...(l.note ? { note: l.note } : {}),
        })),
      });
      clear();
      onPlaced(res.statusToken);
    } catch (e) {
      if (e instanceof OfflineError) {
        setMessage(OFFLINE);
        setRetry(() => () => void place(payMode)); // same key: it can only ever make one order
      } else if (e instanceof ApiError) {
        setMessage(errorText(e.code));
        if ((e.code === 'SOLD_OUT' || e.code === 'NOT_ON_MENU') && e.details?.productId) {
          setLines(removeProduct(lines, e.details.productId));
          setKey(null);
          keyRef.current = null;
          fetchMenu();
        } else if (e.status === 404) {
          setGone(true);
        }
      } else {
        setMessage(errorText(undefined));
      }
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  if (page === 'order') {
    return (
      <main className="wrap">
        <header className="bar">
          <button className="btn link" onClick={() => setPage('menu')}>
            ← Menu
          </button>
          <h1>Your order</h1>
        </header>
        {lines.length === 0 ? (
          <p className="muted">Your order is empty.</p>
        ) : (
          <ul className="list">
            {lines.map((l, i) => (
              <li key={`${l.productId}${l.unitId}${i}`} className="line">
                <div className="grow">
                  <strong>{l.name}</strong>
                  {l.option ? <span className="muted"> · {l.option}</span> : null}
                  <div className="muted">{rupees(l.price)} each</div>
                  <label className="note">
                    <span className="sr">Note for {l.name}</span>
                    <input
                      type="text"
                      maxLength={120}
                      placeholder="Note, e.g. less spicy"
                      value={l.note}
                      onChange={(e) => edit(setNote(lines, l, e.target.value))}
                    />
                  </label>
                </div>
                <div className="qty">
                  <button
                    className="round"
                    aria-label={`Remove one ${l.name}`}
                    onClick={() => edit(changeQuantity(lines, l, -1))}
                  >
                    −
                  </button>
                  <span aria-live="polite">{l.quantity}</span>
                  <button
                    className="round"
                    aria-label={`Add one ${l.name}`}
                    onClick={() => edit(changeQuantity(lines, l, 1))}
                  >
                    +
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
        <p className="total">
          Total <strong>{rupees(totalOf(lines))}</strong>
          <span className="muted"> (the shop confirms the final amount)</span>
        </p>
        <label className="field">
          <span>Your name (optional)</span>
          <input
            type="text"
            maxLength={60}
            autoComplete="given-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {message ? (
          <p className="error" role="alert">
            {message}
          </p>
        ) : null}
        {retry ? (
          <button className="btn" onClick={retry}>
            Try again
          </button>
        ) : null}
        {!menu.open ? (
          <p className="error" role="alert">
            The shop is not taking orders right now. Please ask at the counter.
          </p>
        ) : (
          <div className="actions">
            <button
              className="btn primary"
              disabled={busy || lines.length === 0}
              onClick={() => void place('COUNTER')}
            >
              {busy ? 'Placing…' : 'Pay at counter'}
            </button>
            {ONLINE_PAY ? (
              <button
                className="btn"
                disabled={busy || lines.length === 0}
                onClick={() => void place('ONLINE')}
              >
                Pay now (UPI)
              </button>
            ) : null}
          </div>
        )}
      </main>
    );
  }

  return (
    <main className={`wrap${count > 0 ? ' has-bar' : ''}`}>
      <header className="bar">
        <h1>
          {menu.shopName} <span className="muted">· {menu.table}</span>
        </h1>
      </header>
      {!menu.open ? (
        <p className="error" role="status">
          The shop is not taking orders right now. Please ask at the counter.
        </p>
      ) : null}
      {message ? (
        <p className="error" role="alert">
          {message}
        </p>
      ) : null}
      {menu.groups.map((g) => (
        <section key={g.name} aria-labelledby={`g-${g.name}`}>
          <h2 id={`g-${g.name}`}>{g.name}</h2>
          <ul className="list">
            {g.items.map((it) => (
              <Item
                key={it.id}
                item={it}
                disabled={!menu.open}
                onAdd={(o) =>
                  edit(
                    addLine(lines, {
                      productId: it.id,
                      unitId: o.unitId,
                      name: it.name,
                      option: o.label,
                      price: o.price,
                      note: '',
                    }),
                  )
                }
              />
            ))}
          </ul>
        </section>
      ))}
      {count > 0 ? (
        <button className="cartbar" onClick={() => setPage('order')}>
          <span>
            {count} {count === 1 ? 'item' : 'items'} · {rupees(totalOf(lines))}
          </span>
          <strong>View order</strong>
        </button>
      ) : null}
    </main>
  );
}

function Item({
  item,
  disabled,
  onAdd,
}: {
  item: MenuItem;
  disabled: boolean;
  onAdd: (o: MenuOption) => void;
}) {
  const out = !item.available;
  return (
    <li className={`item${out ? ' out' : ''}`}>
      <div className="grow">
        <Dot veg={item.veg} /> <strong>{item.name}</strong>
        {out ? <span className="tag">Sold out</span> : null}
        <div className="muted">
          {item.options.map((o) => `${o.label ? `${o.label} ` : ''}${rupees(o.price)}`).join(' / ')}
        </div>
      </div>
      <div className="adds">
        {item.options.map((o) => (
          <button
            key={o.unitId}
            className="btn add"
            disabled={out || disabled}
            aria-label={`Add ${item.name}${o.label ? `, ${o.label}` : ''}, ${rupees(o.price)}`}
            onClick={() => onAdd(o)}
          >
            {item.options.length > 1 ? `${o.label} ${rupees(o.price)}` : 'Add'}
          </button>
        ))}
      </div>
    </li>
  );
}

function StatusPage({ token }: { token: string }) {
  const [order, setOrder] = useState<OrderStatus | null>(null);
  const [gone, setGone] = useState(false);
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const tick = async () => {
      try {
        const o = await getStatus(token);
        if (stop) return;
        setOrder(o);
        setOffline(false);
        if (isFinal(o.state)) return; // nothing more will change
      } catch (e) {
        if (stop) return;
        if (e instanceof OfflineError) setOffline(true);
        else {
          setGone(true);
          return;
        }
      }
      timer = setTimeout(() => void tick(), 5000);
    };
    void tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [token]);

  if (gone) return <Notice text="This order is not available. Please ask at the counter." />;
  if (!order)
    return (
      <main className="wrap center" aria-busy="true">
        Loading your order…
      </main>
    );
  const paid = order.paymentState === 'PAID';
  return (
    <main className="wrap">
      <header className="bar">
        <h1>
          Order {order.orderNumber} <span className="muted">· {order.table}</span>
        </h1>
      </header>
      <p className={`state s-${order.state.toLowerCase()}`} role="status" aria-live="polite">
        {stateText(order.state)}
      </p>
      {offline ? <p className="muted">{OFFLINE} We will keep trying.</p> : null}
      <ul className="list">
        {order.items.map((i, n) => (
          <li key={n} className="line">
            <div className="grow">
              {i.quantity} × {i.name}
              {i.option ? <span className="muted"> · {i.option}</span> : null}
              {i.note ? <div className="muted">{i.note}</div> : null}
            </div>
            <span>{rupees(i.lineTotal)}</span>
          </li>
        ))}
      </ul>
      <p className="total">
        {paid ? 'Paid' : 'Pay at counter'}: <strong>{rupees(order.total)}</strong>
      </p>
    </main>
  );
}
