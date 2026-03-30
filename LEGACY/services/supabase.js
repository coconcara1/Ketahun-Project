const { createClient } = require("@supabase/supabase-js");
const { env, hasSupabaseConfig } = require("../config/env");

let supabase = null;

if (hasSupabaseConfig()) {
  supabase = createClient(env.supabaseUrl, env.supabaseAnonKey, {
    auth: {
      persistSession: false
    }
  });
}

module.exports = {
  supabase
};
