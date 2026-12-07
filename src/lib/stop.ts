// What a driver records per delivery and at the end of the day, and the money logic.
// Shared by the phone and the server (ported from prototype/js/app.js calc / eodData / calcEod).
import { r2 } from "@/lib/format";
import type { Invoice } from "@/lib/types";

export const METHODS = ["cash", "paynow", "transfer", "cheque"] as const;
export type Method = (typeof METHODS)[number];
export const NEEDS_PHOTO: Partial<Record<Method, true>> = { paynow: true, transfer: true };
export const REASONS = ["damaged", "expired", "wrong", "refused", "other"] as const;
export type Reason = (typeof REASONS)[number];
export const DENOMS = [
  { k: "c5", v: 0.05, label: "5¢" },
  { k: "c10", v: 0.1, label: "10¢" },
  { k: "c20", v: 0.2, label: "20¢" },
  { k: "c50", v: 0.5, label: "50¢" },
  { k: "c100", v: 1, label: "$1" },
  { k: "n2", v: 2, label: "$2" },
  { k: "n5", v: 5, label: "$5" },
  { k: "n10", v: 10, label: "$10" },
  { k: "n50", v: 50, label: "$50" },
  { k: "n100", v: 100, label: "$100" },
  { k: "n1000", v: 1000, label: "$1000" },
] as const;

/** Photo reference: "ph:<uuid>" (stored in the photos table). */
export type PhotoRef = string;

export type Rejection = { qty: number; reason: Reason; note: string; photo: PhotoRef | null; at?: string };
export type Payment = { method: Method; amount: number; ref: string; photo: PhotoRef | null; at?: string };
export type StopData = {
  status: "open" | "done";
  rejections: Record<string, Rejection>; // by invoice line id
  cn: { no: string; amount: number }[];
  payments: Payment[];
  signature: PhotoRef | null;
  completedAt?: string;
  updatedAt?: string;
  amended?: boolean; // changed by admin
};
export const blankStop = (): StopData => ({ status: "open", rejections: {}, cn: [], payments: [], signature: null });

export type Expense = { desc: string; amount: number; photo: PhotoRef | null };
/** What the driver fills in at closing. */
export type EodInput = { denoms: Record<string, number>; expenses: Expense[]; reason: string };
export const blankEod = (): EodInput => ({ denoms: {}, expenses: [], reason: "" });

export type Calc = {
  total: number;
  returns: number;
  cn: number;
  due: number;
  paid: number;
  owe: number;
  by: Record<Method, number>;
};

export function calc(inv: Invoice, st: StopData): Calc {
  const sumSub = inv.lines.reduce((a, l) => a + l.sub, 0) || 1;
  // Converts line subtotals to the invoice-total basis (works for GST-inclusive or exclusive pricing).
  const factor = inv.total / sumSub;
  let returns = 0;
  for (const [lid, r] of Object.entries(st.rejections || {})) {
    const l = inv.lines.find((x) => x.id === lid);
    if (l && l.qty) returns += (l.sub / l.qty) * r.qty * factor;
  }
  returns = r2(returns);
  const gross = r2(inv.total - returns);
  const cn = r2(Math.min(gross, (st.cn || []).reduce((a, c) => a + c.amount, 0)));
  const due = r2(gross - cn);
  const by: Record<Method, number> = { cash: 0, paynow: 0, transfer: 0, cheque: 0 };
  (st.payments || []).forEach((p) => {
    by[p.method] = r2(by[p.method] + p.amount);
  });
  const paid = r2(by.cash + by.paynow + by.transfer + by.cheque);
  const owe = r2(Math.max(0, due - paid));
  return { total: inv.total, returns, cn, due, paid, owe, by };
}

export type StopStatus = "pending" | "paid" | "partial" | "owe";
export function statusOf(inv: Invoice, st: StopData | undefined): StopStatus {
  if (!st || st.status !== "done") return "pending";
  const c = calc(inv, st);
  if (c.owe <= 0) return "paid";
  return c.paid > 0 ? "partial" : "owe";
}

// ----- day summary -----
export type ReportRow = {
  no: string;
  customer: string;
  total: number;
  returns: number;
  cn: number;
  cnNos: string;
  due: number;
  cash: number;
  paynow: number;
  transfer: number;
  cheque: number;
  owe: number;
  refs: string;
  amended?: boolean;
};
export type Totals = {
  total: number;
  returns: number;
  cn: number;
  due: number;
  cash: number;
  paynow: number;
  transfer: number;
  cheque: number;
  owe: number;
};
export type ReturnRow = {
  key: string;
  invoice: string;
  customer: string;
  code: string;
  d1: string;
  d2: string;
  uom: string;
  qty: number;
  reason: Reason;
  note: string;
  photo: PhotoRef | null;
};
export type Pending = { no: string; customer: string; total: number };
export type DaySummary = { rows: ReportRow[]; pending: Pending[]; tot: Totals; returns: ReturnRow[] };

const zeroTotals = (): Totals => ({ total: 0, returns: 0, cn: 0, due: 0, cash: 0, paynow: 0, transfer: 0, cheque: 0, owe: 0 });

export function summarizeDay(invoices: Invoice[], stops: Record<string, StopData | undefined>): DaySummary {
  const rows: ReportRow[] = [];
  const pending: Pending[] = [];
  const returns: ReturnRow[] = [];
  const tot = zeroTotals();
  for (const i of invoices) {
    const st = stops[i.no];
    for (const [lid, r] of Object.entries(st?.rejections ?? {})) {
      const l = i.lines.find((x) => x.id === lid);
      if (!l) continue;
      returns.push({
        key: `${i.no}:${lid}`,
        invoice: i.no,
        customer: i.customerName,
        code: l.code,
        d1: l.d1,
        d2: l.d2,
        uom: l.uom,
        qty: r.qty,
        reason: r.reason,
        note: r.note,
        photo: r.photo,
      });
    }
    if (!st || st.status !== "done") {
      pending.push({ no: i.no, customer: i.customerName, total: i.total });
      continue;
    }
    const c = calc(i, st);
    const row: ReportRow = {
      no: i.no,
      customer: i.customerName,
      total: c.total,
      returns: c.returns,
      cn: c.cn,
      cnNos: st.cn.map((x) => x.no).join(", "),
      due: c.due,
      ...c.by,
      owe: c.owe,
      refs: st.payments
        .filter((p) => p.method !== "cash" && p.ref)
        .map((p) => p.ref)
        .join(", "),
      amended: st.amended || undefined,
    };
    rows.push(row);
    (Object.keys(tot) as (keyof Totals)[]).forEach((k) => {
      tot[k] = r2(tot[k] + row[k]);
    });
  }
  return { rows, pending, tot, returns };
}

export type CashCheck = { counted: number; net: number; exp: number; expected: number; diff: number };
export function cashCheck(input: EodInput, cashCollected: number, float: number): CashCheck {
  const counted = r2(DENOMS.reduce((a, d) => a + (input.denoms[d.k] || 0) * d.v, 0));
  const net = r2(counted - float);
  const exp = r2(input.expenses.reduce((a, e) => a + e.amount, 0));
  const expected = r2(cashCollected - exp);
  return { counted, net, exp, expected, diff: r2(net - expected) };
}

/** One driver's day: the locked closing, or live figures before closing. */
export type DayReport = DaySummary &
  Partial<CashCheck> & {
    driver: string;
    code: string | null;
    date: string;
    locked: boolean;
    float: number;
    input: EodInput | null;
    submittedAt: string | null;
    amended: boolean;
  };
