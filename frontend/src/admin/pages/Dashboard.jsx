import { hasSize } from "../../size.js";
import { useMemo, useState } from "react";
import { ROOT } from "../../api.js";
import { useAdmin, qs, setQs, rs, rs0, num, dd } from "../ctx.js";
import { Card, Change, Ico, L, RangePick, Skel, ErrorBox, Empty, Stage, NewBadge, Pay, Thumb, useLoad } from "../ui.jsx";

/* Dashboard: KPI cards, revenue & orders chart, order status, recent orders, low stock, best sellers,
   sales by category and the sales report. Every figure comes from /api/admin/dashboard (Asia/Kolkata days, INR). */
export function Dashboard() {
  const { me, can } = useAdmin();
  const q0 = qs();
  const [r, setR] = useState({ range: q0.range || "30d", from: q0.from || "", to: q0.to || "" });
  const query = r.range === "custom" ? (r.from && r.to ? `range=custom&from=${r.from}&to=${r.to}` : "range=30d") : `range=${r.range}`;
  const [d, reload, err] = useLoad("dashboard?" + query);
  const [rep] = useLoad(can("reports") ? "reports?" + query : null);
  const pick = v => { setR(v); setQs({ range: v.range === "30d" ? "" : v.range, from: v.range === "custom" ? v.from : "", to: v.range === "custom" ? v.to : "" }); };
  const first = (me.name || me.email.split("@")[0]).split(" ")[0];

  return <div className="ad-dash">
    <div className="ad-hero">
      <div>
        <h1>Welcome Back, <em>{first}</em></h1>
        <p className="ad-sub">Here’s what’s happening with your store{d ? ` · ${d.range.label}` : ""}.</p>
      </div>
      <div className="ad-hero-art" aria-hidden="true">
        <img className="a" src={ROOT + "assets/auth/round-gold-flat.webp"} alt="" />
        <img className="b" src={ROOT + "assets/auth/white-lid.webp"} alt="" />
      </div>
      <RangePick value={r.range} from={r.from} to={r.to} onChange={pick} />
    </div>
    {err && <ErrorBox e={err} retry={reload} />}

    <div className="ad-kpis">
      <Kpi to="/orders" icon="bag" label="Active Orders" v={d && num(d.kpi.activeOrders.value)}
        foot={d && <small>{d.kpi.activeOrders.awaitingDispatch} awaiting dispatch</small>} />
      <Kpi to="/orders?range=month" icon="orders" label="Orders This Month" v={d && num(d.kpi.ordersThisMonth.value)} foot={d && <Change v={d.kpi.ordersThisMonth.change} />} />
      <Kpi icon="rupee" label="Revenue This Month" v={d && rs0(d.kpi.revenueThisMonth.value)} foot={d && <Change v={d.kpi.revenueThisMonth.change} />} title="Payments received this month, minus refunds" />
      <Kpi to="/inventory/products" icon="box" label="Total Products" v={d && num(d.kpi.totalProducts.value)} foot={d && <small>{d.kpi.totalProducts.newThisMonth} added this month</small>} />
    </div>

    <div className="ad-dgrid">
      <Card title="Revenue & Orders *Overview*" actions={<div className="ad-legend"><span><i style={{ background: "var(--g)" }} />Revenue received</span><span><i style={{ background: "var(--gold)" }} />Orders</span></div>}>
        {d ? <TrendChart trend={d.trend} /> : <Skel rows={6} h={24} />}
        {d && <div className="ad-mini" style={{ marginTop: 14 }}>
          <div><small>Orders in range</small><b>{num(d.stats.rangeOrders)}</b></div>
          <div><small>Order value</small><b>{rs0(d.stats.rangeSales)}</b></div>
          <div><small>Received</small><b>{rs0(d.stats.rangeRevenue)}</b></div>
          <div><small>Lifetime revenue</small><b>{rs0(d.stats.lifetimeRevenue)}</b></div>
        </div>}
      </Card>
      <Card title="Order *Status*" actions={<L to="/orders" className="ad-btn ghost sm">View all</L>}>
        {d ? <Donut status={d.status} /> : <Skel rows={5} />}
      </Card>
    </div>

    <div style={{ marginTop: 16 }}>
      <Card title="Products & *Freight*" actions={d && <small className="ad-muted">{d.range.label} · orders placed, cancelled excluded</small>}>
        {!d ? <Skel rows={2} /> : <div className="ad-mini">
          <div><small>Product total</small><b>{rs(d.stats.rangeProducts)}</b></div>
          <div><small>Freight charges</small><b>{rs(d.stats.rangeFreight)}</b></div>
          <div><small>Products + freight</small><b>{rs(d.stats.rangeCombined)}</b></div>
          <div><small>Freight still to quote</small><b>{num(d.stats.rangeFreightPending)} order{d.stats.rangeFreightPending === 1 ? "" : "s"}</b></div>
        </div>}
      </Card>
    </div>

    <div className="ad-dgrid" style={{ marginTop: 16 }}>
      <Card title="Recent *Orders*" pad={false} actions={<L to="/orders" className="ad-btn ghost sm">View all orders</L>}>
        {!d ? <div style={{ padding: 18 }}><Skel rows={5} /></div> : !d.recent.length
          ? <Empty icon="orders" title="No orders yet">Orders placed on the website will appear here.</Empty>
          : <div className="ad-tblw"><table className="ad-tbl">
            <thead><tr><th>Order ID</th><th>Customer</th><th>Date</th><th className="num">Amount</th><th>Payment</th><th>Status</th></tr></thead>
            <tbody>{d.recent.map(o => <tr key={o.id}>
              <td><L to={`/orders?q=${o.number}&open=${o.id}`} className="ad-strong">{o.number}</L></td>
              <td>{o.customer}<small>{o.items} item{o.items > 1 ? "s" : ""}</small></td>
              <td className="nw">{dd(o.placedAt)}</td><td className="num">{rs(o.total)}</td><td><Pay m={o.paymentMethod} s={o.paymentStatus} /></td><td><span className="ad-stcell"><Stage s={o.stage} />{o.isNew && <NewBadge />}</span></td></tr>)}</tbody>
          </table></div>}
      </Card>
      <Card title="Low Stock *Products*" actions={<L to="/inventory?stock=low" className="ad-btn ghost sm">View inventory</L>}>
        {!d ? <Skel rows={5} /> : !d.trackedVariants ? <Empty icon="box" title="Stock isn’t tracked yet">Add stock to a product in Inventory to see low-stock alerts here.</Empty>
          : !d.lowStock.length ? <Empty icon="ok" title="All stocked up">No tracked variant is at or below its low-stock level.</Empty>
            : <ul className="ad-lowlist">{d.lowStock.map(v => <li key={v.id}>
              <Thumb src={v.image} size={46} /><div><b>{v.name}</b><small>{[hasSize(v.size) && v.size, v.colour, v.sku].filter(Boolean).join(" · ")}</small></div>
              <span className={`ad-pill ${v.available <= 0 ? "red" : "amber"}`}>{v.available <= 0 ? "Out of stock" : `${num(v.available)} pcs`}</span></li>)}</ul>}
      </Card>
    </div>

    <div className="ad-dgrid" style={{ marginTop: 16 }}>
      <Card title="At a *Glance*">
        {!d ? <Skel rows={3} /> : <div className="ad-mini">
          <L to="/orders?range=today"><small>Today’s orders</small><b>{num(d.stats.todayOrders)}</b></L>
          <L to="/orders?tab=IN_PROGRESS"><small>Awaiting dispatch</small><b>{num(d.stats.awaitingDispatch)}</b></L>
          <L to="/orders?tab=NEW"><small>New orders (24 hours)</small><b>{num(d.stats.pending)}</b></L>
          <L to="/orders?tab=DELIVERED"><small>Delivered</small><b>{num(d.stats.delivered)}</b></L>
          <L to="/inventory?stock=low"><small>Low-stock variants</small><b>{num(d.stats.lowStock)}</b></L>
          <L to="/inventory?stock=out"><small>Out-of-stock variants</small><b>{num(d.stats.outOfStock)}</b></L>
          <L to="/customers"><small>Customers</small><b>{num(d.stats.customers)}</b></L>
          <L to="/orders"><small>Freight to quote</small><b>{num(d.stats.freightPending)}</b></L>
        </div>}
        {d && (!d.config.smtp || !d.config.gstin) && <div className="ad-note warn" style={{ marginTop: 14, marginBottom: 0 }}><Ico n="info" s={18} />
          <span>{!d.config.smtp && <>Email isn’t set up, so customers get no order emails. <L to="/settings/email">Set up SMTP</L>. </>}
            {!d.config.gstin && <>No GSTIN is saved yet, so invoices show none. <L to="/settings/general">Add it in Settings</L>.</>}</span></div>}
      </Card>
      <Card title="Best *Sellers*">
        {!d ? <Skel rows={4} /> : !d.best.length ? <Empty icon="star" title="No sales in this range" />
          : <ul className="ad-lowlist">{d.best.map((b, i) => <li key={i}><Thumb src={b.image} size={42} /><div><b>{b.name}</b><small>{num(b.pieces)} pcs · {b.orders} order{b.orders > 1 ? "s" : ""}</small></div><b className="ad-qty">{rs0(b.sales)}</b></li>)}</ul>}
      </Card>
    </div>

    <div className="ad-dgrid" style={{ marginTop: 16 }}>
      <Card title="Sales by *Category*">
        {!d ? <Skel rows={4} /> : !d.categories.length ? <Empty icon="layers" title="No sales in this range" />
          : <div className="ad-bars">{d.categories.map(c => <div key={c.name}><span>{c.name} <small className="ad-muted">· {num(c.pieces)} pcs</small></span><b>{rs0(c.sales)}</b>
            <i style={{ "--w": `${Math.max(3, c.sales / Math.max(...d.categories.map(x => x.sales)) * 100)}%` }} /></div>)}</div>}
      </Card>
      {can("reports") && <Card title="Sales *Report*">
        {!rep ? <Skel rows={5} /> : <dl className="ad-dl">
          <dt>Orders (not cancelled)</dt><dd>{num(rep.orders)}</dd>
          <dt>Cancelled</dt><dd>{num(rep.cancelled)}</dd>
          <dt>Pieces ordered</dt><dd>{num(rep.pieces)}</dd>
          <dt>Order value</dt><dd>{rs(rep.sales)}</dd>
          <dt>Freight charged</dt><dd>{rs(rep.freight)}</dd>
          <dt>GST on orders</dt><dd>{rs(rep.tax)}</dd>
          <dt>Average order</dt><dd>{rs(rep.avgOrder)}</dd>
          <dt>New customers</dt><dd>{num(rep.newCustomers)}</dd>
          <dt className="tot">Payments received (net)</dt><dd className="tot">{rs(rep.received)}</dd>
        </dl>}
      </Card>}
    </div>
  </div>;
}

function Kpi({ to, icon, label, v, foot, title }) {
  const inner = <><span className="ad-kpi-i"><Ico n={icon} s={21} /></span><h3>{label}</h3>{v == null ? <span className="ad-sk" style={{ height: 34, width: "70%" }} /> : <strong>{v}</strong>}{foot}</>;
  return to ? <L to={to} className="ad-card ad-kpi" title={title}>{inner}</L> : <div className="ad-card ad-kpi" title={title}>{inner}</div>;
}

/* revenue bars + orders line; long ranges are grouped by week */
function TrendChart({ trend }) {
  const [hover, setHover] = useState(-1);
  const pts = useMemo(() => {
    if (trend.length <= 45) return trend.map(t => ({ ...t, label: t.day }));
    const out = []; for (let i = 0; i < trend.length; i += 7) { const w = trend.slice(i, i + 7); out.push({ day: w[0].day, label: `${w[0].day} – ${w[w.length - 1].day}`, revenue: w.reduce((s, x) => s + x.revenue, 0), orders: w.reduce((s, x) => s + x.orders, 0) }); }
    return out;
  }, [trend]);
  if (!pts.some(p => p.revenue || p.orders)) return <Empty icon="dash" title="No orders or payments in this range">Choose a longer date range to see the trend.</Empty>;
  const W = 720, H = 260, pl = 54, pr = 34, pt = 14, pb = 30, iw = W - pl - pr, ih = H - pt - pb;
  const maxR = niceMax(Math.max(...pts.map(p => p.revenue))), maxO = Math.max(1, ...pts.map(p => p.orders));
  const bw = iw / pts.length, x = i => pl + bw * i + bw / 2, yR = v => pt + ih - (v / maxR) * ih, yO = v => pt + ih - (v / maxO) * ih * .9;
  const every = Math.ceil(pts.length / 8);
  const fmt = d => new Date(d + "T12:00:00+05:30").toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
  const h = pts[hover];
  return <div className="ad-chart" onMouseLeave={() => setHover(-1)}>
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Revenue and orders, ${pts.length} ${trend.length > 45 ? "weeks" : "days"}`}>
      {[0, .25, .5, .75, 1].map(f => <g key={f}><line className="grid" x1={pl} x2={W - pr} y1={pt + ih * (1 - f)} y2={pt + ih * (1 - f)} /><text x={pl - 8} y={pt + ih * (1 - f) + 4} textAnchor="end">{short(maxR * f)}</text></g>)}
      {pts.map((p, i) => <rect key={i} className={`bar grow${i === hover ? " on" : ""}`} style={{ animationDelay: `${i * 12}ms` }} x={x(i) - Math.min(18, bw * .32)} width={Math.min(36, bw * .64)} y={yR(p.revenue)} height={Math.max(0, pt + ih - yR(p.revenue))} rx="4" />)}
      <polyline className="line" points={pts.map((p, i) => `${x(i)},${yO(p.orders)}`).join(" ")} />
      {pts.map((p, i) => (pts.length <= 31 || i === hover) && <circle key={i} className="pt" cx={x(i)} cy={yO(p.orders)} r={i === hover ? 5 : 3.2} />)}
      {pts.map((p, i) => i % every === 0 && <text key={i} x={x(i)} y={H - 8} textAnchor="middle">{fmt(p.day)}</text>)}
      <text x={W - pr + 8} y={pt + 4} textAnchor="start">{maxO}</text>
      {pts.map((p, i) => <rect key={i} x={pl + bw * i} y={pt} width={bw} height={ih} fill="transparent" onMouseEnter={() => setHover(i)} onClick={() => setHover(i)} />)}
    </svg>
    {h && <div className="ad-tip" style={{ left: `${x(hover) / W * 100}%`, top: `${Math.min(yR(h.revenue), yO(h.orders)) / H * 100}%` }}>
      <b>{trend.length > 45 ? `Week of ${fmt(h.day)}` : fmt(h.day)}</b>{rs0(h.revenue)} received · {h.orders} order{h.orders === 1 ? "" : "s"}</div>}
  </div>;
}
const niceMax = v => { if (v <= 0) return 1000; const p = 10 ** Math.floor(Math.log10(v)), n = v / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; };
const short = v => v >= 1e7 ? `₹${+(v / 1e7).toFixed(1)}Cr` : v >= 1e5 ? `₹${+(v / 1e5).toFixed(1)}L` : v >= 1e3 ? `₹${+(v / 1e3).toFixed(1)}k` : `₹${Math.round(v)}`;

const DONUT = [["IN_PROGRESS", "In Progress", "#d99a2b"], ["DISPATCHED", "Dispatched", "#3a73b8"], ["DELIVERED", "Delivered", "#2c7a4b"], ["CANCELLED", "Cancelled", "#c4554c"]];
function Donut({ status }) {
  const total = DONUT.reduce((s, [k]) => s + (status[k] || 0), 0);
  if (!total) return <Empty icon="orders" title="No orders in this range" />;
  const R = 70, C = 2 * Math.PI * R; let off = 0;
  return <div className="ad-donut">
    <svg viewBox="0 0 180 180" role="img" aria-label={DONUT.map(([k, l]) => `${l} ${status[k] || 0}`).join(", ")}>
      <circle cx="90" cy="90" r={R} fill="none" stroke="#f0eadd" strokeWidth="22" />
      {DONUT.map(([k, , c]) => { const v = status[k] || 0, len = v / total * C; const el = v ? <circle key={k} cx="90" cy="90" r={R} fill="none" stroke={c} strokeWidth="22" strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-off} transform="rotate(-90 90 90)" /> : null; off += len; return el; })}
      <text x="90" y="92" textAnchor="middle" className="ctr">{total}</text><text x="90" y="112" textAnchor="middle" className="ctr-s">Orders</text>
    </svg>
    <ul>{DONUT.map(([k, l, c]) => <li key={k}><i style={{ background: c }} /><span>{l}</span><b>{status[k] || 0}</b><small className="ad-muted">&nbsp;{Math.round((status[k] || 0) / total * 100)}%</small></li>)}</ul>
  </div>;
}
