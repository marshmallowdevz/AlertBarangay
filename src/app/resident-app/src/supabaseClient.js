   import { createBrowserClient } from "@supabase/ssr";

   const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
   const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

   const problem = !url || !key
     ? `Missing ${[!url && "NEXT_PUBLIC_SUPABASE_URL", !key && "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY"].filter(Boolean).join(" and ")} in .env.local`
     : "";

   export const supabase = problem ? null : createBrowserClient(url, key);
   export const isConfigured = Boolean(supabase);
export const configError = problem;
