import { useCallback, useEffect, useMemo, useState } from 'react'
import type { FormEvent } from 'react'

type Product = { productId: string; name: string; availableQuantity: number }
type Stock = { productId: string; onHand: number; reserved: number; available: number }
type OrderItem = { productId: string; quantity: number }
type Order = { id: string; customerId: string; status: string; rejectionCode?: string | null; createdAt: string; items: OrderItem[] }

const orderApi = import.meta.env.VITE_ORDER_API_URL ?? 'http://localhost:8081'
const inventoryApi = import.meta.env.VITE_INVENTORY_API_URL ?? 'http://localhost:8082'

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json', ...init?.headers } })
  if (!response.ok) {
    const body = await response.json().catch(() => null)
    throw new Error(body?.detail ?? body?.message ?? `Request failed (${response.status})`)
  }
  return response.json() as Promise<T>
}

function App() {
  const [products, setProducts] = useState<Product[]>([])
  const [stock, setStock] = useState<Stock[]>([])
  const [orders, setOrders] = useState<Order[]>([])
  const [customer, setCustomer] = useState('CUST-1001')
  const [selected, setSelected] = useState<Record<string, number>>({})
  const [adjustProduct, setAdjustProduct] = useState('')
  const [adjustQuantity, setAdjustQuantity] = useState(10)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')

  const refresh = useCallback(async () => {
    const results = await Promise.all([
      request<Product[]>(`${inventoryApi}/api/v1/products`),
      request<Stock[]>(`${inventoryApi}/api/v1/inventory`),
      request<Order[]>(`${orderApi}/api/v1/orders`),
    ])
    setProducts(results[0]); setStock(results[1]); setOrders(results[2])
    setAdjustProduct(current => current || results[0][0]?.productId || '')
  }, [])

  useEffect(() => {
    refresh().catch(e => setError(e.message))
    const timer = window.setInterval(() => refresh().catch(() => undefined), 5000)
    return () => window.clearInterval(timer)
  }, [refresh])

  const metrics = useMemo(() => ({
    pending: orders.filter(o => o.status === 'PENDING_INVENTORY').length,
    confirmed: orders.filter(o => o.status === 'CONFIRMED').length,
    rejected: orders.filter(o => o.status === 'REJECTED').length,
    units: stock.reduce((sum, item) => sum + item.available, 0),
  }), [orders, stock])

  async function placeOrder(event: FormEvent) {
    event.preventDefault(); setError(''); setNotice('')
    const items = Object.entries(selected).filter(([, quantity]) => quantity > 0).map(([productId, quantity]) => ({ productId, quantity }))
    if (items.length === 0) { setError('Choose at least one item for the order.'); return }
    setBusy(true)
    try {
      const created = await request<Order>(`${orderApi}/api/v1/orders`, {
        method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() },
        body: JSON.stringify({ customerId: customer.trim(), items }),
      })
      setNotice(`Order ${created.id.slice(0, 8)} accepted and awaiting inventory.`)
      setSelected({}); await refresh()
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not place order.') }
    finally { setBusy(false) }
  }

  async function replenish(event: FormEvent) {
    event.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      await request<Stock>(`${inventoryApi}/api/v1/inventory/${encodeURIComponent(adjustProduct)}/adjustments`, {
        method: 'POST', body: JSON.stringify({ quantity: Number(adjustQuantity) }),
      })
      setNotice(`Added ${adjustQuantity} units to ${adjustProduct}.`); await refresh()
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not adjust stock.') }
    finally { setBusy(false) }
  }

  return <div className="shell">
    <aside className="rail"><div className="brand-mark">O</div><div className="rail-rule"/><div className="rail-active">▦</div><div className="rail-icon">↗</div><div className="rail-bottom">RF</div></aside>
    <main className="main">
      <header className="topbar"><div className="crumb">OPERATIONS <span>/</span> OVERVIEW</div><div className="live"><i/> Local environment <span className="avatar">R</span></div></header>
      <section className="intro"><div><p className="eyebrow">ORDERFLOW CONTROL ROOM <span>·</span> MVP</p><h1>Good morning, Rahul<span>.</span></h1><p className="subhead">A live view of orders moving through your inventory pipeline.</p></div><button className="refresh" onClick={() => refresh().catch(e => setError(e.message))}>↻ <span>Refresh data</span></button></section>
      {notice && <div className="notice">✓ {notice}<button onClick={() => setNotice('')}>×</button></div>}
      {error && <div className="error">{error}<button onClick={() => setError('')}>×</button></div>}
      <section className="metrics">
        <Metric label="Orders in motion" value={metrics.pending} detail="Awaiting inventory decision" icon="◷" tone="amber" />
        <Metric label="Confirmed today" value={metrics.confirmed} detail="Inventory successfully reserved" icon="✓" tone="green" />
        <Metric label="Needs attention" value={metrics.rejected} detail="Could not reserve requested stock" icon="!" tone="rose" />
        <Metric label="Units available" value={metrics.units.toLocaleString()} detail={`${products.length} active catalog products`} icon="▤" tone="blue" />
      </section>
      <div className="content-grid">
        <section className="panel inventory-panel">
          <div className="panel-head"><div><p className="eyebrow">SUPPLY</p><h2>Inventory health</h2></div><span className="tag">{stock.length} products</span></div>
          <div className="table-scroll"><table><thead><tr><th>PRODUCT</th><th>ON HAND</th><th>RESERVED</th><th>AVAILABLE</th></tr></thead><tbody>
            {stock.map(item => { const product = products.find(p => p.productId === item.productId); const percent = item.onHand ? Math.min(100, item.available / item.onHand * 100) : 0; return <tr key={item.productId}><td><div className="product-name"><span className="product-icon">{item.productId.slice(-1)}</span><span>{product?.name ?? item.productId}<small>{item.productId}</small></span></div></td><td>{item.onHand}</td><td>{item.reserved}</td><td><div className="availability"><b>{item.available}</b><span className="bar"><i style={{ width: `${percent}%` }}/></span></div></td></tr> })}
            {stock.length === 0 && <tr><td colSpan={4} className="empty">Waiting for inventory service…</td></tr>}
          </tbody></table></div>
          <form className="replenish" onSubmit={replenish}><div><strong>Quick replenishment</strong><span>Add demo stock to a product</span></div><select value={adjustProduct} onChange={e => setAdjustProduct(e.target.value)}>{products.map(p => <option key={p.productId} value={p.productId}>{p.name}</option>)}</select><input aria-label="Quantity to add" type="number" min="1" value={adjustQuantity} onChange={e => setAdjustQuantity(Number(e.target.value))}/><button disabled={busy || !adjustProduct}>Add stock <span>＋</span></button></form>
        </section>
        <section className="panel order-panel">
          <div className="panel-head"><div><p className="eyebrow">NEW WORKFLOW</p><h2>Create an order</h2></div><span className="step">01 <span>/ 02</span></span></div>
          <form onSubmit={placeOrder} className="order-form"><label>Customer reference<input value={customer} onChange={e => setCustomer(e.target.value)} required placeholder="e.g. CUST-1001"/></label><div className="form-label">Add products <span>Select quantities</span></div>
            <div className="pick-list">{products.map(product => <div className="pick-row" key={product.productId}><div className="product-icon">{product.productId.slice(-1)}</div><div className="pick-info"><strong>{product.name}</strong><small>{product.availableQuantity} available</small></div><input aria-label={`${product.name} quantity`} type="number" min="0" max={product.availableQuantity} value={selected[product.productId] ?? 0} onChange={e => setSelected({ ...selected, [product.productId]: Number(e.target.value) })}/></div>)}{products.length === 0 && <p className="empty">Waiting for catalog…</p>}</div>
            <button className="submit-order" disabled={busy || products.length === 0}>{busy ? 'Processing…' : 'Submit order'} <span>→</span></button><p className="form-note"><i/> Stock is confirmed asynchronously. Order status updates automatically.</p>
          </form>
        </section>
      </div>
      <section className="panel orders-panel"><div className="panel-head"><div><p className="eyebrow">LIVE ACTIVITY</p><h2>Recent orders</h2></div><span className="auto-refresh"><i/> Auto-refresh · 5 sec</span></div><div className="table-scroll"><table><thead><tr><th>ORDER</th><th>CUSTOMER</th><th>ITEMS</th><th>PLACED</th><th>STATUS</th></tr></thead><tbody>
        {orders.slice(0, 6).map(order => <tr key={order.id}><td><code>#{order.id.slice(0, 8).toUpperCase()}</code></td><td>{order.customerId}</td><td>{order.items.map(i => `${i.productId} × ${i.quantity}`).join(', ')}</td><td>{new Date(order.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td><td><span className={`status ${order.status.toLowerCase()}`}><i/>{order.status.replaceAll('_', ' ')}</span>{order.rejectionCode && <small className="reason">{order.rejectionCode}</small>}</td></tr>)}
        {orders.length === 0 && <tr><td colSpan={5} className="empty">No orders yet. Create one to start the event flow.</td></tr>}
      </tbody></table></div></section>
      <footer><span>ORDERFLOW <b>·</b> EVENT-DRIVEN ORDER & INVENTORY</span><span>LOCAL DEVELOPMENT · NOT FOR PRODUCTION</span></footer>
    </main>
  </div>
}

function Metric({ label, value, detail, icon, tone }: { label: string; value: number | string; detail: string; icon: string; tone: string }) {
  return <article className="metric"><div className={`metric-icon ${tone}`}>{icon}</div><div className="metric-copy"><span>{label}</span><strong>{value}</strong><small>{detail}</small></div><span className="metric-arrow">↗</span></article>
}

export default App
