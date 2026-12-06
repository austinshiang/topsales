/**
 * 貸款試算（純計算，無 DOM、無網路，可直接用 node 測試）。
 * 所有利率、期數、手續費都由使用者輸入；本程式不內建、也不假設任何銀行或公司的貸款方案。
 * 金額一律整數新台幣：每期利息四捨五入，最後一期補足本金，所以「本金合計」一定等於貸款金額。
 */

const round = (x) => Math.round(x + 1e-9);

export function validate(o) {
  const errs = [];
  const int = (v) => typeof v === 'number' && Number.isFinite(v) && Math.floor(v) === v;
  if (!int(o.price) || o.price <= 0) errs.push('車價須為大於 0 的整數');
  if (!int(o.down) || o.down < 0) errs.push('頭期款須為 0 以上的整數');
  else if (int(o.price) && o.down >= o.price) errs.push('頭期款必須小於車價');
  if (typeof o.rate !== 'number' || !Number.isFinite(o.rate) || o.rate < 0 || o.rate > 100) errs.push('年利率須在 0–100 之間');
  if (!int(o.months) || o.months < 1 || o.months > 120) errs.push('期數須為 1–120 個月');
  const grace = o.grace || 0, balloon = o.balloon || 0, fee = o.fee || 0;
  if (!int(grace) || grace < 0 || (int(o.months) && grace >= o.months)) errs.push('只付利息的月數須小於總期數');
  if (!int(balloon) || balloon < 0) errs.push('尾款須為 0 以上的整數');
  else if (int(o.price) && int(o.down) && balloon >= o.price - o.down) errs.push('尾款必須小於貸款金額');
  if (!int(fee) || fee < 0) errs.push('手續費須為 0 以上的整數');
  if (o.method && ['ANNUITY', 'PRINCIPAL'].indexOf(o.method) < 0) errs.push('還款方式不正確');
  return errs;
}

/** 以每月利率 r 解出每期固定還款額：貸款 P、期數 n、期末尾款 B */
export function annuityPayment(P, r, n, B) {
  if (r === 0) return (P - B) / n;
  return (P - B / Math.pow(1 + r, n)) * r / (1 - Math.pow(1 + r, -n));
}

/**
 * 試算。o = { price, down, rate(年利率 %), months, method: 'ANNUITY'|'PRINCIPAL', grace(只付利息月數), balloon(期末尾款), fee(開辦費) }
 * 回傳 { loan, rows, first_payment, last_payment, total_interest, total_paid, fee, apr, effective_apr } 或 { errors }
 */
export function calc(o) {
  const errors = validate(o);
  if (errors.length) return { errors };
  const method = o.method || 'ANNUITY', grace = o.grace || 0, balloon = o.balloon || 0, fee = o.fee || 0;
  const loan = o.price - o.down, r = o.rate / 100 / 12, n = o.months, amortN = n - grace;
  const rows = []; let bal = loan;
  const fixed = method === 'ANNUITY' ? round(annuityPayment(loan, r, amortN, balloon)) : null;
  const prinEach = method === 'PRINCIPAL' ? (loan - balloon) / amortN : null;
  let paidPrincipalTarget = 0;
  for (let k = 1; k <= n; k++) {
    const interest = round(bal * r);
    let principal = 0, payment;
    if (k <= grace) { payment = interest; }
    else if (k === n) { principal = bal - balloon; payment = interest + principal; }
    else if (method === 'ANNUITY') { principal = Math.max(0, Math.min(bal - balloon, fixed - interest)); payment = interest + principal; }
    else { paidPrincipalTarget = round(prinEach * (k - grace)); principal = Math.max(0, paidPrincipalTarget - (loan - bal)); payment = interest + principal; }
    bal -= principal;
    let balloonPaid = 0;
    if (k === n) { balloonPaid = bal; payment += balloonPaid; bal = 0; }
    rows.push({ n: k, payment, interest, principal: principal + balloonPaid, balance: bal, balloon: balloonPaid });
  }
  const total_paid = rows.reduce((s, x) => s + x.payment, 0), total_interest = rows.reduce((s, x) => s + x.interest, 0);
  // 年化成本：把開辦費視為貸款當下就付出，用每月現金流解內部報酬率
  const flows = [loan - fee].concat(rows.map((x) => -x.payment));
  let lo = 0, hi = 1;
  const npv = (i) => flows.reduce((s, c, t) => s + c / Math.pow(1 + i, t), 0);
  let apr = null, effective = null;
  if (npv(0) >= 0) { apr = 0; effective = 0; }
  else {
    while (npv(hi) < 0 && hi < 10) hi *= 2;
    for (let it = 0; it < 80; it++) { const mid = (lo + hi) / 2; if (npv(mid) < 0) lo = mid; else hi = mid; }
    const i = (lo + hi) / 2; apr = Math.round(i * 12 * 100000) / 1000; effective = Math.round((Math.pow(1 + i, 12) - 1) * 100000) / 1000;
  }
  return { loan, rows, first_payment: rows[0].payment, last_payment: rows[rows.length - 1].payment, regular_payment: method === 'ANNUITY' ? fixed : null,
    total_interest, total_paid, fee, apr, effective_apr: effective, balloon, grace };
}

/** 年度摘要：每 12 期的本金與利息合計，供圖表使用 */
export function yearly(result) {
  if (!result || !result.rows) return [];
  const out = [];
  result.rows.forEach((x) => { const y = Math.ceil(x.n / 12) - 1; out[y] = out[y] || { year: y + 1, interest: 0, principal: 0 }; out[y].interest += x.interest; out[y].principal += x.principal; });
  return out;
}
