// Live exchange rates for the News page (£, € and $ to ₹, plus £ to € and $).
// The site's own server asks the free, keyless ExchangeRate-API, so readers'
// browsers never contact an outside service and no consent is needed.
// Rates update once a day at the source; we cache them for an hour.
const SRC = "https://open.er-api.com/v6/latest/GBP";

function json(body, status, maxAge) {
  return new Response(JSON.stringify(body), {
    status: status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "public, max-age=" + maxAge,
      "access-control-allow-origin": "*"
    }
  });
}

export async function onRequestGet() {
  try {
    const res = await fetch(SRC, { cf: { cacheTtl: 3600, cacheEverything: true } });
    if (!res.ok) throw new Error("source " + res.status);
    const d = await res.json();
    const r = d && d.rates;
    if (!r || !r.INR || !r.EUR || !r.USD) throw new Error("no rates");
    const round = (n, p) => Math.round(n * Math.pow(10, p)) / Math.pow(10, p);
    return json({
      updated: d.time_last_update_unix ? new Date(d.time_last_update_unix * 1000).toISOString() : null,
      gbp_inr: round(r.INR, 2),
      eur_inr: round(r.INR / r.EUR, 2),
      usd_inr: round(r.INR / r.USD, 2),
      gbp_eur: round(r.EUR, 4),
      gbp_usd: round(r.USD, 4),
      aed_inr: r.AED ? round(r.INR / r.AED, 2) : null,
      source: "ExchangeRate-API (open.er-api.com)"
    }, 200, 1800);
  } catch (e) {
    return json({ error: "Rates unavailable" }, 502, 60);
  }
}
