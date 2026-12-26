import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return reply({ error: "Method not allowed." }, 405);

  const authorization = request.headers.get("Authorization");
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const publishableKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY");
  if (!authorization || !supabaseUrl || !publishableKey) {
    return reply({ error: "Authentication is required." }, 401);
  }

  const supabase = createClient(supabaseUrl, publishableKey, {
    global: { headers: { Authorization: authorization } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return reply({ error: "Please sign in again." }, 401);

  const body = await request.json().catch(() => null);
  const action = body?.action;
  const businessId = typeof body?.businessId === "string" ? body.businessId : "";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(businessId)) {
    return reply({ error: "A valid business workspace is required." }, 400);
  }

  // This lookup is protected by the business-membership RLS policy.
  const { data: business, error: businessError } = await supabase
    .from("businesses").select("id").eq("id", businessId).maybeSingle();
  if (businessError || !business) return reply({ error: "Workspace not found or access denied." }, 404);

  const model = new Supabase.ai.Session("gte-small");

  if (action === "add") {
    const title = typeof body?.title === "string" ? body.title.trim() : "";
    const content = typeof body?.content === "string" ? body.content.trim() : "";
    const sourceType = ["owner_note", "product", "service", "policy", "faq"].includes(body?.sourceType)
      ? body.sourceType
      : "owner_note";
    if (title.length < 2 || title.length > 120 || content.length < 2 || content.length > 5000) {
      return reply({ error: "Enter a title (2–120 characters) and content (2–5,000 characters)." }, 400);
    }

    const embedding = await model.run(content, { mean_pool: true, normalize: true });
    const { data, error } = await supabase.from("business_knowledge").insert({
      business_id: businessId,
      title,
      content,
      source_type: sourceType,
      embedding: JSON.stringify(embedding),
      created_by: user.id,
    }).select("id, title, source_type, created_at").single();

    if (error) {
      console.error("Knowledge insert failed", error.code);
      return reply({ error: "Could not save this knowledge. Only the business owner can add verified information." }, 403);
    }
    return reply({ saved: true, item: data });
  }

  if (action === "search") {
    const query = typeof body?.query === "string" ? body.query.trim() : "";
    if (!query || query.length > 2000) return reply({ error: "Enter a search query of up to 2,000 characters." }, 400);
    const embedding = await model.run(query, { mean_pool: true, normalize: true });
    const { data, error } = await supabase.rpc("match_business_knowledge", {
      target_business_id: businessId,
      query_embedding: JSON.stringify(embedding),
      match_count: 5,
    });
    if (error) {
      console.error("Knowledge search failed", error.code);
      return reply({ error: "Could not search this business knowledge." }, 500);
    }
    return reply({ results: data ?? [] });
  }

  return reply({ error: "Choose a supported knowledge action." }, 400);
});
