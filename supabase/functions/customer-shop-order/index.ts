import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const cors = {
  "Access-Control-Allow-Origin": "https://sen-ai-business-manager.vercel.app",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: cors });
  try {
    const body = await req.json();
    const businessId = String(body.business_id ?? "");
    const name = String(body.customer_name ?? "").trim().slice(0, 100);
    const phone = String(body.customer_phone ?? "").trim().slice(0, 30);
    const address = String(body.delivery_address ?? "").trim().slice(0, 300);
    const note = String(body.customer_note ?? "").trim().slice(0, 500);
    const items = Array.isArray(body.items) ? body.items : [];
    if (!/^[0-9a-f-]{36}$/i.test(businessId) || !name || !phone || items.length < 1 || items.length > 40) {
      return new Response(JSON.stringify({ error: "Please provide a valid shop, customer name, phone and cart." }), { status: 400, headers: cors });
    }
    const normalized = items.map((item: any) => ({ product_id: String(item.product_id ?? ""), quantity: Number(item.quantity) }));
    if (normalized.some((item: any) => !/^[0-9a-f-]{36}$/i.test(item.product_id) || !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99) ||
        new Set(normalized.map((item: any) => item.product_id)).size !== normalized.length) {
      return new Response(JSON.stringify({ error: "Cart contains invalid product quantities." }), { status: 400, headers: cors });
    }

    const url = Deno.env.get("SUPABASE_URL");
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    if (!url || !serviceKey) throw new Error("Server configuration missing.");
    const admin = createClient(url, serviceKey, { auth: { persistSession: false } });
    const authorization = req.headers.get("Authorization") || "";
    const token = authorization.replace(/^Bearer\s+/i, "");
    if (!token) return new Response(JSON.stringify({ error: "Please sign in to place and track your order." }), { status: 401, headers: cors });
    const publicKey = Deno.env.get("SUPABASE_ANON_KEY") || Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
    if (!publicKey) throw new Error("Authentication configuration missing.");
    const userClient = createClient(url, publicKey, { global: { headers: { Authorization: `Bearer ${token}` } }, auth: { persistSession: false, autoRefreshToken: false } });
    const { data: authData, error: authError } = await userClient.auth.getUser();
    if (authError || !authData.user) {
      console.error("customer auth validation failed", authError?.message);
      return new Response(JSON.stringify({ error: "Your session is invalid. Please sign in again." }), { status: 401, headers: cors });
    }

    const { data: shop, error: shopError } = await admin.from("businesses").select("id,owner_id,identity_verification_status,shop_verification_status").eq("id", businessId).maybeSingle();
    if (shopError || !shop) return new Response(JSON.stringify({ error: "Shop not found." }), { status: 404, headers: cors });
    // Security gate: ordering is disabled until both owner identity and shop location have been approved.
    if (shop.identity_verification_status !== "verified" || shop.shop_verification_status !== "verified") {
      return new Response(JSON.stringify({ error: "Orders are disabled until the shop owner completes and passes SEN AI identity and shop verification.", code: "SHOP_VERIFICATION_REQUIRED", identity_status: shop.identity_verification_status, shop_status: shop.shop_verification_status }), { status: 403, headers: cors });
    }
    const { data: profile, error: profileError } = await admin.from("business_profiles").select("store_enabled,currency_code").eq("business_id", businessId).maybeSingle();
    if (profileError) throw profileError;
    if (profile && profile.store_enabled !== true) return new Response(JSON.stringify({ error: "This shop is not accepting orders." }), { status: 409, headers: cors });

    const ids = normalized.map((item: any) => item.product_id);
    const { data: products, error: productError } = await admin.from("business_products").select("id,business_id,name,description,price,currency_code,image_url,is_active").eq("business_id", businessId).in("id", ids).eq("is_active", true);
    if (productError) throw productError;
    if (!products || products.length !== ids.length) return new Response(JSON.stringify({ error: "Some products are no longer available. Please refresh the shop." }), { status: 409, headers: cors });

    const productMap = new Map(products.map((p: any) => [p.id, p]));
    const lineItems = normalized.map((item: any) => {
      const product: any = productMap.get(item.product_id);
      const price = Number(product.price);
      if (!Number.isFinite(price) || price < 0) throw new Error("Invalid product price.");
      return { product_id: product.id, product_name: product.name, unit_price: price, quantity: item.quantity, line_total: price * item.quantity, image_url: product.image_url };
    });
    const total = lineItems.reduce((sum: number, item: any) => sum + item.line_total, 0);
    const currency = String(products[0]?.currency_code || profile?.currency_code || "XOF").toUpperCase();
    if (products.some((p: any) => String(p.currency_code || currency).toUpperCase() !== currency)) {
      return new Response(JSON.stringify({ error: "This cart contains products in different currencies." }), { status: 409, headers: cors });
    }

    const { data: orderId, error: orderError } = await admin.rpc("create_customer_shop_order_with_inventory", {
      p_business_id: businessId,
      p_owner_id: shop.owner_id,
      p_customer_user_id: authData.user.id,
      p_customer_email: authData.user.email ?? null,
      p_customer_name: name,
      p_customer_phone: phone,
      p_delivery_address: address,
      p_customer_note: note,
      p_total_amount: total,
      p_currency_code: currency,
      p_items: normalized
    });
    if (orderError) {
      const message = orderError.message || "Order could not be submitted.";
      if (message.includes("INSUFFICIENT_STOCK")) {
        return new Response(JSON.stringify({ error: message.replace(/^.*INSUFFICIENT_STOCK:\s*/, "") }), { status: 409, headers: cors });
      }
      if (message.includes("no longer available")) {
        return new Response(JSON.stringify({ error: message }), { status: 409, headers: cors });
      }
      throw orderError;
    }
    return new Response(JSON.stringify({ success: true, order_id: orderId, total_amount: total, currency_code: currency }), { status: 201, headers: cors });
  } catch (error) {
    console.error("customer-shop-order failure", error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Order submission failed." }), { status: 500, headers: cors });
  }
});
