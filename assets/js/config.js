/**
 * School Connect Demonstration College — School Connect Configuration
 * School Management Platform Configuration
 * ============================================================
 * SETUP: Replace YOUR_SUPABASE_URL and YOUR_SUPABASE_ANON_KEY with this
 * school's own project credentials. Then run database/complete-schema.sql once
 * in the Supabase SQL editor — it is the self-contained fresh-install schema.
 * ============================================================
 */
window.SC = window.SC || {};
window.SCHOOL = {
  name: "School Connect Demonstration College",
  shortName: "SCD",
  motto: "A fully simulated school \u2014 explore every feature",
  address: "HMG Demo Campus, Lagos, Nigeria",
  phone: "+234 810 086 6322",
  email: "buildingmyictcareer@gmail.com",
  siteUrl: "https://schoolconnectdemo.pages.dev/",
  campuses: [],
  hmgLink: 'https://hmgconcepts.pages.dev/',
  socials: {},
  logoExt: "svg",
  primary: "#0506ae",
  accent: "#964eec",
  currency: '\u20a6',
  admissionAcronym: "SCD",
  license: { model: 'lifetime', plan: '', cycle: '', startedOn: '', expiresOn: '', graceDays: 14 },
  licenseRegistryUrl: '',
  licenseSalt: '',
  demo: { enabled: true, note: "Interactive demo \u2014 sample data only." }
};
window.SC.THEMES = window.SC.THEMES || [];
window.SC.MODULES = window.SC.MODULES || [];
window.SC.esc = function (s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
};
window.SC.jsStr = function (s) { return JSON.stringify(String(s == null ? '' : s)); };
window.SC.slugify = function (s) {
  return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
};

// Supabase client initialization
/* This deployment's own project. Replace both values with the school's real
   Supabase URL and anon key before going live; the anon key is public by design
   and is protected by RLS, never by secrecy. */
const SUPABASE_URL = "https://qbjoyytchrgfhacjauts.supabase.co";
const SUPABASE_ANON_KEY = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InFiam95eXRjaHJnZmhhY2phdXRzIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ3OTI3NDMsImV4cCI6MjEwMDM2ODc0M30.Kvf34SHb05JP7MRhXcvF1PathTSCvHQA-8Gst5OFwio";

// Always expose a safe global so offline/demo pages never throw ReferenceError.
window.sb = null;
var sb = null;

// ROUND 95 — build the client when the library ARRIVES, not only when it is already here.
// A page whose script order puts config.js before the Supabase library (or a slow
// connection) used to leave window.sb === null on a correctly keyed site, and the login
// page then claimed the database was not configured. Retried at DOMContentLoaded, at load,
// and 1.5 s later; window.SCDB can retrigger it via window.SC__initSupabase().
var SC__libTries = 0;
function SC__ensureLib() {
  // ROUND 96 — IF THE LIBRARY FILE IS MISSING, FETCH IT. A deployment whose
  // assets/vendor/supabase-js-*.js was never copied up answers 404, window.supabase
  // stays undefined, and every page then looks "not configured" even with correct keys.
  // One attempt at the local file, one at the public CDN, then give up quietly — the
  // connection panel still explains it in words.
  if (window.supabase && window.supabase.createClient) return true;
  if (SC__libTries > 1 || typeof document === 'undefined') return false;
  var sources = [
    'assets/vendor/supabase-js-2.58.0.js',
    'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.58.0/dist/umd/supabase.js'
  ];
  var src = sources[SC__libTries++];
  var el = document.createElement('script');
  el.src = src; el.async = false;
  el.onload = function () { SC__initSupabase(); };
  el.onerror = function () { SC__ensureLib(); };
  document.head.appendChild(el);
  return false;
}
function SC__initSupabase() {
  if (window.sb) return true;
  var configured = SUPABASE_URL && SUPABASE_URL !== 'YOUR_SUPABASE_URL'
    && SUPABASE_URL.indexOf('YOUR_') === -1
    && SUPABASE_ANON_KEY && SUPABASE_ANON_KEY.indexOf('YOUR_') === -1;
  if (!configured) return false;
  if (!window.supabase || !window.supabase.createClient) { SC__ensureLib(); return false; }
  window.sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY,
    { auth: { persistSession: true, autoRefreshToken: true } });
  sb = window.sb;
  try { if (window.SCNet && SCNet.attach) SCNet.attach(sb); } catch (_) {}
  console.log('[School Connect] Connected to Supabase at', SUPABASE_URL);
  return true;
}
window.SC__initSupabase = SC__initSupabase;
if (!SC__initSupabase()) {
  window.addEventListener('DOMContentLoaded', SC__initSupabase);
  window.addEventListener('load', SC__initSupabase);
  setTimeout(SC__initSupabase, 1500);
  setTimeout(function () {
    if (!window.sb) console.warn('[School Connect] Not connected yet — use the Connect this site to its database button, or check assets/js/config.js.');
  }, 1600);
}

console.log('[School Platform] Config loaded — School Connect Demonstration College');
