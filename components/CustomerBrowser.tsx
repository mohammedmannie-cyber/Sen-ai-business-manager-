"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Shop = {
  business_id: string;
  business_name: string;
  business_type: string;
  city: string | null;
  country: string | null;
  profile_image_url: string | null;
};
type ShopProduct = {
  id: string;
  name: string;
  description: string;
  price: number | string;
  currency_code: string;
  image_url: string | null;
};
type ShopDetail = {
  business_id: string;
  business_name: string;
  business_type: string;
  store_description: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  phone: string | null;
  profile_image_url: string | null;
  currency_code: string;
  products: ShopProduct[];
};

export default function CustomerBrowser() {
  const db = createClient();
  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState("");
  const [shops, setShops] = useState<Shop[]>([]);
  const [selected, setSelected] = useState<ShopDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [searched, setSearched] = useState(false);
  const [cart, setCart] = useState<Record<string, number>>({});
  const [checkout, setCheckout] = useState(false);
  const [customer, setCustomer] = useState({ name: "", phone: "", address: "", note: "" });
  const [orderBusy, setOrderBusy] = useState(false);
  const [orderMessage, setOrderMessage] = useState("");


  async function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = term.trim();
    if (query.length < 2) {
      setError("Enter at least 2 letters of the shop name.");
      return;
    }
    setBusy(true);
    setError("");
    setSelected(null);
    setSearched(true);
    try {
      const { data, error: requestError } = await db.rpc("search_customer_shops", { search_term: query });
      if (requestError) throw requestError;
      setShops((data ?? []) as Shop[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Shop search is temporarily unavailable.");
      setShops([]);
    } finally {
      setBusy(false);
    }
  }

  async function openShop(shop: Shop) {
    setBusy(true);
    setError("");
    try {
      const { data, error: requestError } = await db.rpc("get_customer_shop", { business_id_input: shop.business_id });
      if (requestError) throw requestError;
      const row = Array.isArray(data) ? data[0] : data;
      if (!row) throw new Error("This shop is not available right now.");
      const detail = row as ShopDetail;
      setSelected({ ...detail, products: Array.isArray(detail.products) ? detail.products : [] });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open this shop.");
    } finally {
      setBusy(false);
    }
  }

  const cartProducts = selected?.products.filter(product => (cart[product.id] || 0) > 0) ?? [];
  const cartTotal = cartProducts.reduce((sum, product) => sum + Number(product.price) * (cart[product.id] || 0), 0);
  const changeQuantity = (productId: string, delta: number) => setCart(current => {
    const next = Math.max(0, Math.min(99, (current[productId] || 0) + delta));
    const updated = { ...current };
    if (next === 0) delete updated[productId]; else updated[productId] = next;
    return updated;
  });
  async function placeOrder(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !cartProducts.length) return;
    setOrderBusy(true); setOrderMessage(""); setError("");
    try {
      const { data, error: orderError } = await db.functions.invoke("customer-shop-order", {
        body: { business_id: selected.business_id, customer_name: customer.name.trim(), customer_phone: customer.phone.trim(), delivery_address: customer.address.trim(), customer_note: customer.note.trim(), items: cartProducts.map(product => ({ product_id: product.id, quantity: cart[product.id] })) }
      });
      if (orderError) {
        let detail: any = null; try { detail = await orderError.context?.json?.(); } catch {}
        throw new Error(detail?.error || orderError.message || "Order could not be submitted.");
      }
      setOrderMessage("Order placed successfully! Order reference: " + String(data?.order_id || ""));
      setCart({}); setCheckout(false); setCustomer({ name: "", phone: "", address: "", note: "" });
    } catch (err) { setError(err instanceof Error ? err.message : "Order could not be submitted."); }
    finally { setOrderBusy(false); }
  }

  const close = () => {
    setOpen(false);
    setSelected(null);
    setError("");
  };
  const money = (value: number | string, currency: string) =>
    new Intl.NumberFormat(undefined, { maximumFractionDigits: 0 }).format(Number(value)) + " " + currency;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(value => !value)}
        aria-label="Open customer shop browser"
        title="Browse shops"
        style={{ position: "fixed", right: 20, bottom: 92, zIndex: 1200, border: 0, borderRadius: 999, padding: "13px 17px", background: "#1457e8", color: "white", fontWeight: 700, boxShadow: "0 8px 28px rgba(20,87,232,.28)", cursor: "pointer" }}
      >
        🛍️ Browse shops
      </button>
      {open && (
        <div role="dialog" aria-modal="true" aria-label="Customer shop browser" style={{ position: "fixed", inset: 0, zIndex: 1300, background: "rgba(10,18,40,.42)", display: "flex", justifyContent: "flex-end", alignItems: "flex-end", padding: 14 }}>
          <section style={{ width: "min(440px, 100%)", maxHeight: "min(82vh, 760px)", overflow: "auto", background: "#fff", color: "#101828", borderRadius: 20, boxShadow: "0 18px 60px rgba(0,0,0,.24)", padding: 18 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 14 }}>
              <div><small style={{ color: "#526079", fontWeight: 700, letterSpacing: ".06em" }}>SEN AI CUSTOMER BROWSER</small><h2 style={{ margin: "4px 0 0", fontSize: 22 }}>{selected ? selected.business_name : "Find a shop"}</h2></div>
              <button type="button" onClick={close} aria-label="Close shop browser" style={{ border: "1px solid #dbe2ef", background: "#f8fafc", borderRadius: 10, padding: "8px 12px", cursor: "pointer" }}>✕</button>
            </div>
            {selected ? (
              <>
                <button type="button" onClick={() => setSelected(null)} style={{ border: 0, background: "transparent", color: "#1457e8", padding: "4px 0 12px", cursor: "pointer" }}>← Back to search</button>
                {selected.profile_image_url && <img src={selected.profile_image_url} alt={selected.business_name} style={{ width: "100%", height: 150, objectFit: "cover", borderRadius: 14, marginBottom: 12 }} />}
                <p style={{ color: "#526079" }}>{selected.store_description || selected.business_type}{selected.city ? " · " + selected.city : ""}{selected.country ? " · " + selected.country : ""}</p>
                {selected.address && <p style={{ margin: "6px 0", fontSize: 14 }}>📍 {selected.address}</p>}
                {selected.phone && <p style={{ margin: "6px 0", fontSize: 14 }}>☎ {selected.phone}</p>}
                <h3 style={{ margin: "18px 0 10px" }}>Products</h3>
                {orderMessage && <p role="status" style={{ padding: 12, borderRadius: 12, background: "#ecfdf3", color: "#027a48" }}>{orderMessage}</p>}
                {error && <p role="alert" style={{ color: "#b42318", fontSize: 13 }}>{error}</p>}
                {selected.products.length === 0 ? <p style={{ color: "#667085" }}>This shop has not added available products yet.</p> : <div style={{ display: "grid", gridTemplateColumns: "repeat(2,minmax(0,1fr))", gap: 10 }}>
                  {selected.products.map(product => <article key={product.id} style={{ border: "1px solid #e5eaf2", borderRadius: 12, overflow: "hidden" }}>
                    {product.image_url ? <img src={product.image_url} alt={product.name} style={{ width: "100%", height: 112, objectFit: "cover" }} /> : <div style={{ height: 70, background: "#f1f5f9", display: "grid", placeItems: "center", fontSize: 26 }}>🛍️</div>}
                    <div style={{ padding: 10 }}><b style={{ display: "block" }}>{product.name}</b><small style={{ color: "#667085" }}>{product.description}</small><strong style={{ display: "block", marginTop: 7, color: "#1457e8" }}>{money(product.price, product.currency_code || selected.currency_code)}</strong><div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginTop: 9 }}><button type="button" aria-label={"Remove one " + product.name} onClick={() => changeQuantity(product.id, -1)} style={{ border: "1px solid #dbe2ef", borderRadius: 8, padding: "4px 10px", background: "#fff" }}>−</button><b>{cart[product.id] || 0}</b><button type="button" aria-label={"Add one " + product.name} onClick={() => changeQuantity(product.id, 1)} style={{ border: 0, borderRadius: 8, padding: "4px 10px", background: "#1457e8", color: "#fff" }}>+</button></div></div>
                  </article>)}
                </div>}
                {cartProducts.length > 0 && <section style={{ marginTop: 16, padding: 14, border: "1px solid #dbe2ef", borderRadius: 14 }}>
                  <h3 style={{ margin: "0 0 8px" }}>🛒 Your cart ({cartProducts.reduce((n, p) => n + (cart[p.id] || 0), 0)})</h3>
                  {cartProducts.map(product => <p key={product.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, margin: "6px 0" }}><span>{product.name} × {cart[product.id]}</span><b>{money(Number(product.price) * cart[product.id], product.currency_code || selected.currency_code)}</b></p>)}
                  <p style={{ display: "flex", justifyContent: "space-between", borderTop: "1px solid #e5eaf2", paddingTop: 10 }}><b>Total</b><strong>{money(cartTotal, selected.currency_code)}</strong></p>
                  {!checkout ? <button type="button" onClick={() => setCheckout(true)} style={{ width: "100%", border: 0, borderRadius: 11, background: "#1457e8", color: "white", padding: 12, fontWeight: 700 }}>Place order</button> : <form onSubmit={placeOrder} style={{ display: "grid", gap: 9 }}>
                    <input required maxLength={100} value={customer.name} onChange={e => setCustomer({ ...customer, name: e.target.value })} placeholder="Your full name" aria-label="Your full name" style={{ border: "1px solid #cfd8e6", borderRadius: 10, padding: 11 }} />
                    <input required maxLength={30} value={customer.phone} onChange={e => setCustomer({ ...customer, phone: e.target.value })} placeholder="Phone number" aria-label="Phone number" style={{ border: "1px solid #cfd8e6", borderRadius: 10, padding: 11 }} />
                    <input maxLength={300} value={customer.address} onChange={e => setCustomer({ ...customer, address: e.target.value })} placeholder="Delivery address (optional)" aria-label="Delivery address" style={{ border: "1px solid #cfd8e6", borderRadius: 10, padding: 11 }} />
                    <textarea maxLength={500} value={customer.note} onChange={e => setCustomer({ ...customer, note: e.target.value })} placeholder="Order note (optional)" aria-label="Order note" style={{ border: "1px solid #cfd8e6", borderRadius: 10, padding: 11 }} />
                    <button disabled={orderBusy} type="submit" style={{ border: 0, borderRadius: 11, background: "#1457e8", color: "white", padding: 12, fontWeight: 700 }}>{orderBusy ? "Submitting…" : "Confirm order"}</button>
                    <button type="button" onClick={() => setCheckout(false)} style={{ border: "1px solid #dbe2ef", borderRadius: 11, background: "#fff", padding: 10 }}>Back to cart</button>
                  </form>}
                </section>}
              </>
            ) : (
              <>
                <p style={{ color: "#526079", marginTop: 0 }}>Search by the exact shop name. Shops appear only when you look for them.</p>
                <form onSubmit={search} style={{ display: "flex", gap: 8 }}>
                  <input value={term} onChange={event => setTerm(event.target.value)} placeholder="Enter shop name…" aria-label="Shop name" style={{ flex: 1, minWidth: 0, border: "1px solid #cfd8e6", borderRadius: 11, padding: "12px 13px", fontSize: 15 }} />
                  <button type="submit" disabled={busy} style={{ border: 0, borderRadius: 11, background: "#1457e8", color: "white", padding: "0 15px", fontWeight: 700 }}>{busy ? "…" : "Search"}</button>
                </form>
                {error && <p role="alert" style={{ color: "#b42318", fontSize: 13 }}>{error}</p>}
                {searched && !busy && !error && shops.length === 0 && <p style={{ color: "#667085", padding: 12, background: "#f8fafc", borderRadius: 12 }}>No matching shop with available products was found. Check the shop name and try again.</p>}
                <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
                  {shops.map(shop => <button key={shop.business_id} type="button" onClick={() => void openShop(shop)} style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", textAlign: "left", border: "1px solid #e5eaf2", borderRadius: 12, background: "#fff", padding: 10, cursor: "pointer" }}>
                    {shop.profile_image_url ? <img src={shop.profile_image_url} alt="" style={{ width: 48, height: 48, borderRadius: 10, objectFit: "cover" }} /> : <span style={{ width: 48, height: 48, display: "grid", placeItems: "center", borderRadius: 10, background: "#eef4ff", fontSize: 22 }}>🏪</span>}
                    <span style={{ flex: 1 }}><b style={{ display: "block" }}>{shop.business_name}</b><small style={{ color: "#667085" }}>{shop.business_type}{shop.city ? " · " + shop.city : ""}</small></span><span style={{ color: "#1457e8" }}>›</span>
                  </button>)}
                </div>
              </>
            )}
            {busy && selected && <p style={{ color: "#667085" }}>Loading shop…</p>}
          </section>
        </div>
      )}
    </>
  );
}
