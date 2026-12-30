/**
 * The Supabase project the published site plays on. Both values are public by
 * design: they reach every visitor's browser, and Row Level Security guards the
 * data. Set the two VITE_ variables to use another project. A secret key never
 * belongs here.
 */
export const PROJECT_URL: string = import.meta.env.VITE_SUPABASE_URL || 'https://hjhiefdulsvovbglavtd.supabase.co';
export const PROJECT_KEY: string = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_3S9mUiyCJ_p5h82iSTfM4g_J6nHq0TG';
