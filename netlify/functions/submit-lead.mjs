// Netlify Function: receives website lead forms, saves them to Supabase and
// forwards them to the Pabbly webhook. All keys come from environment
// variables (Netlify > Site configuration > Environment variables, or a local
// .env file for `netlify dev`) — never from the browser.

const TIME_ZONE = "Asia/Kolkata";
const DEFAULT_SERVICE = "General Inquiry / Consultation";

const clean = (value, max = 1000) => {
  if (value === undefined || value === null) return null;
  const text = String(value).trim().slice(0, max);
  return text === "" ? null : text;
};

// "2026-12-10" -> "10/12/2026"; anything else is passed through unchanged.
const toIndianDate = (value) => {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value || "");
  return match ? `${match[3]}/${match[2]}/${match[1]}` : value;
};

const nowInIndia = () => {
  const now = new Date();
  const date = new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric",
  }).format(now);
  const time = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit", hour12: true,
  }).format(now).toLowerCase();
  return { date, time };
};

const GOOGLE_ADS_PATTERN = /google|adwords|gads/i;

// "Google" when the visit carries any Google Ads marker, otherwise "Website".
export const detectSource = (attribution = {}) => {
  if (attribution.gclid || attribution.gbraid || attribution.wbraid) return "Google";
  if (attribution.has_google_ads_cookie) return "Google";
  const utm = [attribution.utm_source, attribution.utm_medium, attribution.utm_campaign]
    .filter(Boolean).join(" ");
  return GOOGLE_ADS_PATTERN.test(utm) ? "Google" : "Website";
};

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

export default async (req) => {
  if (req.method !== "POST") return json(405, { ok: false, error: "Method not allowed" });

  const { SUPABASE_URL, SUPABASE_SECRET_KEY, PABBLY_WEBHOOK_URL } = process.env;
  if (!SUPABASE_URL || !SUPABASE_SECRET_KEY || !PABBLY_WEBHOOK_URL) {
    console.error("Missing SUPABASE_URL, SUPABASE_SECRET_KEY or PABBLY_WEBHOOK_URL");
    return json(500, { ok: false, error: "Server not configured" });
  }

  let body;
  try {
    body = await req.json();
  } catch {
    return json(400, { ok: false, error: "Invalid JSON" });
  }

  const form = body.form || {};
  const name = clean(form.name, 200);
  const phone = clean(form.contact_number, 30);
  if (!name || !phone) return json(400, { ok: false, error: "Name and phone are required" });

  // Spam honeypot: real visitors never fill this hidden field.
  if (clean(form.website)) return json(200, { ok: true });

  const id = crypto.randomUUID();
  const sourcePage = clean(body.source_page, 300);
  const source = detectSource(body.attribution);
  const email = clean(form.email, 200);
  const preferredDate = toIndianDate(clean(form.visit_date, 30));
  const preferredTime = clean(form.best_time_to_call, 50);
  const message = clean(form.issue, 2000);
  const service = clean(form.service, 200) || DEFAULT_SERVICE;
  const { date: leadDate, time: leadTime } = nowInIndia();
  const ip =
    req.headers.get("x-nf-client-connection-ip") ||
    (req.headers.get("x-forwarded-for") || "").split(",")[0].trim() ||
    null;

  // 1. Pabbly webhook (same shape as the configured Pabbly listener).
  const pabblyPayload = {
    id,
    name,
    phone,
    email,
    service_or_doctor: service,
    preferred_date: preferredDate,
    best_time_to_call: preferredTime,
    how_can_we_help_you: message,
    pincode: clean(form.pincode, 20),
    address: clean(form.address, 500),
    source,
    source_page: sourcePage,
    lead_date: leadDate,
    lead_time: leadTime,
  };

  let pabblySent = false;
  try {
    const res = await fetch(PABBLY_WEBHOOK_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(pabblyPayload),
    });
    pabblySent = res.ok;
    if (!res.ok) console.error("Pabbly webhook failed:", res.status, await res.text());
  } catch (err) {
    console.error("Pabbly webhook error:", err);
  }

  // 2. Supabase (public.form_submissions).
  const row = {
    id,
    fullname: name,
    emailaddress: email,
    phonenumber: phone,
    serviceordoctor: service,
    preferreddate: preferredDate,
    preferredtimeslot: preferredTime,
    additionalnotes: message,
    source_page: sourcePage,
    ip_address: ip,
    make_sent: pabblySent,
    supabase_saved: true,
  };

  let supabaseSaved = false;
  try {
    const res = await fetch(`${SUPABASE_URL.replace(/\/$/, "")}/rest/v1/form_submissions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: SUPABASE_SECRET_KEY,
        Prefer: "return=minimal",
      },
      body: JSON.stringify(row),
    });
    supabaseSaved = res.ok;
    if (!res.ok) console.error("Supabase insert failed:", res.status, await res.text());
  } catch (err) {
    console.error("Supabase insert error:", err);
  }

  if (!pabblySent && !supabaseSaved) {
    return json(502, { ok: false, error: "Could not save lead" });
  }
  return json(200, { ok: true, id, source });
};
