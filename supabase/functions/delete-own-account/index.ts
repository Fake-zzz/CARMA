import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (request.method !== "POST") {
    return Response.json({ error: "Method not allowed." }, { status: 405, headers: corsHeaders });
  }

  const match = (request.headers.get("Authorization") ?? "").match(/^Bearer\s+(.+)$/i);
  if (!match) {
    return Response.json({ error: "Sign in is required." }, { status: 401, headers: corsHeaders });
  }

  const projectUrl = Deno.env.get("SUPABASE_URL");
  const publishableKeys = JSON.parse(Deno.env.get("SUPABASE_PUBLISHABLE_KEYS") ?? "{}");
  const secretKeys = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") ?? "{}");
  const publishableKey = publishableKeys.default;
  const secretKey = secretKeys.default;
  if (!projectUrl || !publishableKey || !secretKey) {
    return Response.json({ error: "Account deletion is not configured." }, { status: 500, headers: corsHeaders });
  }

  const userClient = createClient(projectUrl, publishableKey);
  const { data: { user }, error: authError } = await userClient.auth.getUser(match[1]);
  if (authError || !user) {
    return Response.json({ error: "Your session is no longer valid. Sign in again." }, { status: 401, headers: corsHeaders });
  }

  const adminClient = createClient(projectUrl, secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { error: deleteError } = await adminClient.auth.admin.deleteUser(user.id);
  if (deleteError) {
    return Response.json({ error: "The account could not be deleted. Please try again." }, { status: 500, headers: corsHeaders });
  }
  return Response.json({ success: true }, { headers: corsHeaders });
});
