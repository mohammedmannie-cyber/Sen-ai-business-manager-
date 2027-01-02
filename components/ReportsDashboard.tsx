"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type ReportOrder = {
  id: string;
  status: string;
  total_amount: number | string;
  currency_code: string;
  created_at: string;
};

export default function ReportsDashboard({ businessId }: { businessId: string }) {
  const db = createClient();
  const [orders, setOrders] = useState<ReportOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const since = new Date();
    since.setDate(since.getDate() - 30);
    const { data, error: queryError } = await db
      .from("business_orders")
      .select("id,status,total_amount,currency_code,created_at")
      .eq("business_id", businessId)
      .gte("created_at", since.toISOString())
      .order("created_at", { ascending: false })
      .limit(1000);

    if (queryError) {
      setError(queryError.message);
      setOrders([]);
    } else {
      setOrders((data ?? []) as ReportOrder[]);
    }
    setLoading(false);
  }, [db, businessId]);

  useEffect(() => {
    void load();
  }, [load]);

  const pending = orders.filter((order) => order.status === "pending").length;
  const active = orders.filter((order) => ["confirmed", "preparing", "ready"].includes(order.status)).length;
  const completed = orders.filter((order) => order.status === "completed");
  const cancelled = orders.filter((order) => order.status === "cancelled").length;
  const totals = completed.reduce<Record<string, number>>((result, order) => {
    const currency = (order.currency_code || "Unknown").toUpperCase();
    result[currency] = (result[currency] ?? 0) + Number(order.total_amount || 0);
    return result;
  }, {});

  return (
    <section style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
        <div>
          <h3 style={{ margin: 0 }}>Business performance</h3>
          <p style={{ margin: "4px 0 0", color: "#64748b" }}>Order activity for the last 30 days.</p>
        </div>
        <button type="button" onClick={() => void load()} disabled={loading}>{loading ? "Refreshing…" : "Refresh reports"}</button>
      </div>

      {error && <p role="alert" style={{ color: "#b91c1c" }}>Could not load reports: {error}</p>}

      <div className="sen-grid">
        <div className="sen-stat blue">📦 Total orders<strong>{loading ? "—" : orders.length}</strong></div>
        <div className="sen-stat orange">⏳ Pending<strong>{loading ? "—" : pending}</strong></div>
        <div className="sen-stat purple">🧾 In progress<strong>{loading ? "—" : active}</strong></div>
        <div className="sen-stat green">✓ Completed<strong>{loading ? "—" : completed.length}</strong></div>
      </div>

      <div className="sen-card" style={{ margin: 0 }}>
        <h3 style={{ marginTop: 0 }}>Completed order value</h3>
        <p style={{ color: "#64748b" }}>Based on orders marked completed. This is order value, not confirmed payment settlement.</p>
        {loading ? <p>Loading totals…</p> : Object.keys(totals).length ? (
          <div style={{ display: "grid", gap: 8 }}>
            {Object.entries(totals).sort(([a], [b]) => a.localeCompare(b)).map(([currency, amount]) => (
              <div key={currency} style={{ display: "flex", justifyContent: "space-between", gap: 12, padding: "10px 0", borderBottom: "1px solid #e2e8f0" }}>
                <strong>{currency}</strong>
                <strong>{amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}</strong>
              </div>
            ))}
          </div>
        ) : <p>No completed orders in this period yet.</p>}
      </div>

      <div className="sen-card" style={{ margin: 0 }}>
        <h3 style={{ marginTop: 0 }}>Order status</h3>
        {loading ? <p>Loading order status…</p> : (
          <div style={{ display: "grid", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>Pending</span><strong>{pending}</strong></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>Confirmed / preparing / ready</span><strong>{active}</strong></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>Completed</span><strong>{completed.length}</strong></div>
            <div style={{ display: "flex", justifyContent: "space-between" }}><span>Cancelled</span><strong>{cancelled}</strong></div>
          </div>
        )}
      </div>
    </section>
  );
}
