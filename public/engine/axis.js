export function niceAxis(rawMin, rawMax, ticks = 4) {
  let lo = Number.isFinite(rawMin) ? rawMin : 0;
  let hi = Number.isFinite(rawMax) ? rawMax : 100;
  if (hi <= lo) {
    const pad = Math.max(10, Math.abs(lo) * 0.1 || 10);
    lo -= pad;
    hi += pad;
  }
  const span = hi - lo;
  const roughStep = span / Math.max(2, ticks);
  const pow10 = Math.pow(10, Math.floor(Math.log10(roughStep)));
  const frac = roughStep / pow10;
  const niceFrac = frac <= 1 ? 1 : frac <= 2 ? 2 : frac <= 2.5 ? 2.5 : frac <= 5 ? 5 : 10;
  const step = niceFrac * pow10;
  const min = Math.floor(lo / step) * step;
  const max = Math.ceil(hi / step) * step;

  const values = [];
  for (let v = min; v <= max + step * 1e-6; v += step) {
    values.push(Math.abs(v) < 1e-9 ? 0 : Number(v.toFixed(6)));
  }
  return { min, max, step, values };
}

export function formatMoney(amount, currency = "USD") {
  const n = Number.isFinite(amount) ? amount : 0;
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (currency === "HUF") {
    return `${sign}${Math.round(abs).toLocaleString("en-US")} Ft`;
  }
  const num = abs.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  if (currency === "EUR") return `${sign}€${num}`;
  if (currency === "GBP") return `${sign}£${num}`;
  if (currency === "CHF") return `${sign}CHF ${num}`;
  return `${sign}$${num}`;
}

export function formatCompact(amount, currency = "USD") {
  const n = Number.isFinite(amount) ? amount : 0;
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  let numStr;
  if (abs >= 1_000_000) {
    const m = abs / 1_000_000;
    numStr = `${Number.isInteger(m) ? m.toFixed(0) : Number(m.toFixed(1))}M`;
  } else if (abs >= 1_000) {
    const k = abs / 1_000;
    numStr = `${Number.isInteger(k) ? k.toFixed(0) : Number(k.toFixed(1))}k`;
  } else {
    numStr = currency === "HUF" ? String(Math.round(abs)) : abs.toFixed(0);
  }
  if (currency === "HUF") return `${sign}${numStr} Ft`;
  if (currency === "EUR") return `${sign}€${numStr}`;
  if (currency === "GBP") return `${sign}£${numStr}`;
  if (currency === "CHF") return `${sign}CHF ${numStr}`;
  return `${sign}$${numStr}`;
}
