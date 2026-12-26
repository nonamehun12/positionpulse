const clamp = (v, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, Math.round(v)));

export function scoreSetup(ticker, position) {
  const isShort = position?.side === "SHORT";
  const price = Math.max(0.01, Number(ticker.price || 100));
  const ath = Math.max(price, Number(ticker.ath || price));
  const analystTarget = Math.max(0.01, Number(ticker.analystTarget || price));
  const analystBuyPct = Number(ticker.analystBuyPct ?? 65);
  const beta = Math.max(0.2, Number(ticker.beta ?? 1.2));
  const stockRet1m = Number(ticker.stockRet1m ?? 0);
  const sectorRet1m = Number(ticker.sectorRet1m ?? 0);
  const stockRet3m = Number(ticker.stockRet3m ?? 0);
  const sectorRet3m = Number(ticker.sectorRet3m ?? 0);
  const newsSentiment = Number(ticker.newsSentiment ?? 60);
  const daysToEarnings = Number(ticker.daysToEarnings ?? 30);

  // 1. Analyst Consensus & Upside/Downside (20%)
  const analystUpsidePct = ((analystTarget - price) / price) * 100;
  const directionalTargetEdge = isShort ? -analystUpsidePct : analystUpsidePct;
  const directionalConsensus = isShort ? 100 - clamp(analystBuyPct) : clamp(analystBuyPct);
  const upsideComponent = clamp(50 + directionalTargetEdge * 2.0);
  const analystScore = clamp(upsideComponent * 0.6 + directionalConsensus * 0.4);

  // 2. Distance from All-Time High (15%)
  const distFromAthPct = ((price - ath) / ath) * 100; // <= 0
  let athScore;
  if (isShort) {
    // Shorts favor extended near-ATH fade or early breakdown (-2% to -20%), less favorable after -45% washout
    if (distFromAthPct >= -5) athScore = 82;
    else if (distFromAthPct >= -22) athScore = 76;
    else if (distFromAthPct >= -35) athScore = 58;
    else athScore = 40;
  } else {
    if (distFromAthPct >= -2) athScore = 68;
    else if (distFromAthPct >= -18) athScore = 88;
    else if (distFromAthPct >= -30) athScore = 70;
    else athScore = 44;
  }

  // 3. Sector Relative Strength vs. Sector ETF (20%)
  const relativeStrength1m = stockRet1m - sectorRet1m;
  const relativeStrength3m = stockRet3m - sectorRet3m;
  const blendedRs = relativeStrength1m * 0.6 + relativeStrength3m * 0.4;
  const sectorScore = clamp(55 + (isShort ? -blendedRs : blendedRs) * 3.2);
  let sectorStatus = "IN LINE";
  if (relativeStrength1m > 2.0) sectorStatus = "LEADING SECTOR";
  else if (relativeStrength1m < -2.0) sectorStatus = "LAGGING SECTOR";

  // 4. Risk-Reward vs. Beta & Earnings Proximity (25%)
  const rr = position?.valid ? Number(position.rrRatio || 0) : 0;
  let riskScore = rr >= 3 ? 92 : rr >= 2 ? 78 : rr >= 1.5 ? 64 : rr >= 1 ? 45 : 15;
  if (beta > 2.0) riskScore -= 8;
  else if (beta < 1.3) riskScore += 5;

  const warnings = [];
  if (position?.stopTooTight) {
    riskScore -= 28;
    warnings.push(
      `Tight Stop Trap: ${position.stopDistPct.toFixed(1)}% stop is tighter than ${ticker.symbol}'s daily Beta/ATR noise (${position.expectedDailyNoisePct.toFixed(1)}%).`
    );
  }
  if (position?.earningsTrap || (daysToEarnings >= 0 && daysToEarnings <= 7)) {
    riskScore -= 26;
    warnings.push(
      `Earnings Gap Risk: Earnings in ${daysToEarnings} day(s) — overnight gap can bypass your stop-loss.`
    );
  }
  if (position?.valid && rr < 1.0) {
    warnings.push(`Poor Risk/Reward: ${rr.toFixed(2)}R is below the 1.0R minimum threshold.`);
  }
  if (!isShort && analystUpsidePct < 0) {
    warnings.push(`Above Street Mean Target: Spot trades ${Math.abs(analystUpsidePct).toFixed(1)}% above consensus target ($${analystTarget.toFixed(2)}).`);
  } else if (isShort && analystUpsidePct > 15) {
    warnings.push(`Fighting Street Consensus: Spot trades ${analystUpsidePct.toFixed(1)}% below consensus target ($${analystTarget.toFixed(2)}) on a SHORT.`);
  }
  riskScore = clamp(riskScore);

  // 5. News & Earnings Catalyst Sentiment (20%)
  const sentimentScore = isShort ? clamp(100 - newsSentiment) : clamp(newsSentiment);

  const pillars = [
    {
      key: "analyst",
      label: isShort ? "Analyst Downside & Consensus" : "Analyst Target & Consensus",
      weight: 20,
      score: analystScore,
      summary: `${analystUpsidePct >= 0 ? "+" : ""}${analystUpsidePct.toFixed(1)}% to $${analystTarget.toFixed(0)} target (${analystBuyPct}% Buy)`,
    },
    {
      key: "ath",
      label: isShort ? "ATH Extension / Breakdown" : "ATH Pullback Structure",
      weight: 15,
      score: athScore,
      summary: `${distFromAthPct.toFixed(1)}% from $${ath.toFixed(2)} ATH`,
    },
    {
      key: "sector",
      label: `Sector Rel. Strength vs. ${ticker.sectorEtf || "SPY"}`,
      weight: 20,
      score: sectorScore,
      summary: `1M: ${relativeStrength1m >= 0 ? "+" : ""}${relativeStrength1m.toFixed(1)}% · 3M: ${relativeStrength3m >= 0 ? "+" : ""}${relativeStrength3m.toFixed(1)}%`,
    },
    {
      key: "risk",
      label: "R:R vs. Beta & Earnings Gate",
      weight: 25,
      score: riskScore,
      summary: `${rr.toFixed(2)}R · β=${beta.toFixed(2)} · Earnings in ${daysToEarnings}d`,
    },
    {
      key: "sentiment",
      label: isShort ? "Bearish Catalyst & Flow" : "News & Catalyst Sentiment",
      weight: 20,
      score: sentimentScore,
      summary: `${sentimentScore}/100 ${isShort ? "short-aligned" : "institutional"} flow & headline tone`,
    },
  ];

  let totalScore = clamp(
    pillars.reduce((acc, p) => acc + p.score * (p.weight / 100), 0)
  );
  if (position?.stopTooTight) totalScore = clamp(totalScore - 6);
  if (position?.earningsTrap) totalScore = clamp(totalScore - 6);

  let rating;
  if (!position?.valid || rr < 1.0 || totalScore < 45) {
    rating = "PASS / POOR R:R";
  } else if (totalScore >= 75 && warnings.length === 0) {
    rating = isShort ? "STRONG SHORT SETUP" : "STRONG BUY SETUP";
  } else if (totalScore >= 60) {
    rating = isShort ? "CONSTRUCTIVE SHORT" : "CONSTRUCTIVE";
  } else {
    rating = "NEUTRAL / SELECTIVE";
  }

  return {
    totalScore,
    rating,
    sectorStatus,
    relativeStrength1m,
    relativeStrength3m,
    distFromAthPct,
    analystUpsidePct,
    pillars,
    warnings,
  };
}
