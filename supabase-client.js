
(() => {
  if (!window.supabase ||
      !window.VALORLY_SUPABASE_URL ||
      !window.VALORLY_SUPABASE_KEY) {
    console.error("Valorly: Supabase configuration is missing.");
    return;
  }

  try {
    window.valorlySupabase = window.supabase.createClient(
      window.VALORLY_SUPABASE_URL,
      window.VALORLY_SUPABASE_KEY
    );

    console.log("Valorly: Supabase client initialized.");
  } catch (error) {
    console.error("Valorly: Supabase initialization failed.", error);
  }
})();
