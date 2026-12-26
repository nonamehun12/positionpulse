export function calculatePosition(input) {
  const side = input.side === "SHORT" ? "SHORT" : "LONG";
  const homeCurrency = input.homeCurrency || "HUF";
  const fxRate = Number(input.fxRate);
  const accountEquityHome = Number(input.accountEquityHome);
  const riskPct = Number(input.riskPct);
  const entryUsd = Number(input.entryUsd);
  const stopUsd = Number(input.stopUsd);
  const targetUsd = Number(input.targetUsd);
  const winRatePct = Math.min(95, Math.max(5, Number(input.winRatePct ?? 50)));
  const commissionUsd = Math.max(0, Number(input.commissionUsd ?? 2.0));
  const fxSpreadBps = Math.max(0, Number(input.fxSpreadBps ?? 20));
  const beta = Math.max(0.2, Number(input.beta ?? 1.2));
  const atrPct = Math.max(0.4, Number(input.atrPct ?? 2.5));
  const daysToEarnings = Number(input.daysToEarnings ?? 30);

  const invalid = (error) => ({
    valid: false,
    error,
    side,
    homeCurrency,
    shares: 0,
    positionUsd: 0,
    positionHome: 0,
    riskUsd: 0,
    riskHome: 0,
    rewardUsd: 0,
    rewardHome: 0,
    rrRatio: 0,
    feeDragUsd: 0,
    trueBreakevenUsd: entryUsd > 0 ? entryUsd : 0,
    kellyFullPct: 0,
    kellyHalfPct: 0,
    kellyShares: 0,
    stopDistPct: 0,
    expectedDailyNoisePct: atrPct,
    stopTooTight: false,
    earningsTrap: daysToEarnings >= 0 && daysToEarnings <= 7,
  });

  if (!Number.isFinite(fxRate) || fxRate <= 0) return invalid("FX rate must be greater than 0.");
  if (!Number.isFinite(accountEquityHome) || accountEquityHome <= 0) return invalid("Account equity must be positive.");
  if (!Number.isFinite(riskPct) || riskPct <= 0 || riskPct > 25) return invalid("Risk % must be between 0.1% and 25%.");
  if (!Number.isFinite(entryUsd) || entryUsd <= 0) return invalid("Entry price must be positive.");
  if (!Number.isFinite(stopUsd) || stopUsd <= 0) return invalid("Stop-loss price must be positive.");
  if (!Number.isFinite(targetUsd) || targetUsd <= 0) return invalid("Take-profit target must be positive.");

  if (side === "LONG") {
    if (stopUsd >= entryUsd) return invalid("For a LONG setup, Stop-Loss must be strictly below Entry.");
    if (targetUsd <= entryUsd) return invalid("For a LONG setup, Take-Profit must be strictly above Entry.");
  } else {
    if (stopUsd <= entryUsd) return invalid("For a SHORT setup, Stop-Loss must be strictly above Entry.");
    if (targetUsd >= entryUsd) return invalid("For a SHORT setup, Take-Profit must be strictly below Entry.");
  }

  const riskPerShareUsd = Math.abs(entryUsd - stopUsd);
  const rewardPerShareUsd = Math.abs(targetUsd - entryUsd);
  const rrRatio = rewardPerShareUsd / riskPerShareUsd;

  const accountEquityUsd = accountEquityHome / fxRate;
  const maxRiskUsd = accountEquityUsd * (riskPct / 100);

  // Account for round-trip FX spread + fixed IBKR round-trip commission when sizing shares
  const fxCostPerShareUsd = entryUsd * (fxSpreadBps / 10000) * 2;
  const effectiveRiskPerShare = riskPerShareUsd + fxCostPerShareUsd;
  const usableRiskBudgetUsd = Math.max(0, maxRiskUsd - commissionUsd);

  const rawShares = Math.floor(usableRiskBudgetUsd / effectiveRiskPerShare);
  // Also cap by 100% buying power (no forced margin)
  const maxAffordableShares = Math.floor((accountEquityUsd - commissionUsd) / (entryUsd * (1 + fxSpreadBps / 10000)));
  const shares = Math.max(0, Math.min(rawShares, maxAffordableShares));

  const positionUsd = shares * entryUsd;
  const positionHome = positionUsd * fxRate;
  const feeDragUsd = commissionUsd + positionUsd * (fxSpreadBps / 10000) * 2;
  const riskUsd = shares * riskPerShareUsd + feeDragUsd;
  const riskHome = riskUsd * fxRate;
  const rewardUsd = Math.max(0, shares * rewardPerShareUsd - feeDragUsd);
  const rewardHome = rewardUsd * fxRate;

  const feePerShare = shares > 0 ? feeDragUsd / shares : feeDragUsd;
  const trueBreakevenUsd = side === "LONG" ? entryUsd + feePerShare : Math.max(0.01, entryUsd - feePerShare);

  // Kelly Criterion: f* = p - (1 - p) / b, capped at 25% max single-position concentration
  const p = winRatePct / 100;
  const kellyFullPct = Math.max(0, (p - (1 - p) / Math.max(0.01, rrRatio)) * 100);
  const kellyHalfPct = kellyFullPct / 2;
  const kellyRiskUsd = accountEquityUsd * (Math.min(5, kellyHalfPct) / 100);
  const maxKellyPosShares = Math.floor((accountEquityUsd * 0.25) / (entryUsd * (1 + fxSpreadBps / 10000)));
  const kellyShares = Math.max(0, Math.min(maxAffordableShares, maxKellyPosShares, Math.floor(kellyRiskUsd / effectiveRiskPerShare)));

  const stopDistPct = (riskPerShareUsd / entryUsd) * 100;
  const expectedDailyNoisePct = Math.max(atrPct, beta * 1.35);
  const stopTooTight = stopDistPct < expectedDailyNoisePct * 0.85;
  const earningsTrap = Number.isFinite(daysToEarnings) && daysToEarnings >= 0 && daysToEarnings <= 7;

  return {
    valid: true,
    side,
    homeCurrency,
    shares,
    positionUsd,
    positionHome,
    riskUsd,
    riskHome,
    rewardUsd,
    rewardHome,
    rrRatio,
    feeDragUsd,
    trueBreakevenUsd,
    kellyFullPct,
    kellyHalfPct,
    kellyShares,
    stopDistPct,
    expectedDailyNoisePct,
    stopTooTight,
    earningsTrap,
  };
}
