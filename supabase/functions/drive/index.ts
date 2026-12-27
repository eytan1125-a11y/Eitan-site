// @ts-nocheck
import { makeHandler } from "./core.js";
const pick = (dict: string, legacy: string) => {
  try { const v = JSON.parse(Deno.env.get(dict) || "{}").default; if (v) return v; } catch { /* המפתח הישן */ }
  return Deno.env.get(legacy);
};
Deno.serve(makeHandler({
  url: Deno.env.get("SUPABASE_URL"),
  secretKey: pick("SUPABASE_SECRET_KEYS", "SUPABASE_SERVICE_ROLE_KEY"),
  publicKey: pick("SUPABASE_PUBLISHABLE_KEYS", "SUPABASE_ANON_KEY"),
  // מזהה ציבורי, לא סוד (מופיע בכל כניסה עם Google)
  clientId: Deno.env.get("GOOGLE_DRIVE_CLIENT_ID") || "735642996176-0ghbfv17qc7sfgm5op106uet5ojdan84.apps.googleusercontent.com",
  clientSecret: Deno.env.get("GOOGLE_DRIVE_CLIENT_SECRET"),
  siteUrl: "https://mitzpe-shai-archive.vercel.app",
}));
