"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Banknote, Landmark, Plus, Smartphone, UserRound } from "lucide-react";
import { Input } from "@/components/ui/input";
import { quickAddCustomer, searchCustomers } from "@/lib/actions/customers";
import { cn, formatCurrency, formatWholeCurrency } from "@/lib/utils";
import type { Customer, PaymentMethod } from "@/types";
import { useT } from "@/i18n/client";

export interface PaymentChoice {
  method: PaymentMethod;
  amountTendered?: number;
  bkashTrxId?: string;
  bankName?: string;
  customer?: Customer;
  /** Due only: part of the bill settled at the counter. */
  paidNow?: number;
  paidNowMethod?: "cash" | "bkash";
}

/**
 * The three ways to pay. Cash shows change; bKash takes the TrxID; Due needs
 * a customer, found by phone/name or added on the spot. The parent reads the
 * choice and decides whether the sale can be submitted.
 */
export function PaymentPanel({
  total,
  value,
  onChange,
  bankNames,
}: {
  total: number;
  value: PaymentChoice;
  onChange: (next: PaymentChoice) => void;
  bankNames: string[];
}) {
  const [tendered, setTendered] = useState("");
  const [trx, setTrx] = useState("");
  const [now, setNow] = useState("");
  const t = useT();

  function pick(method: PaymentMethod) {
    onChange({ method, customer: method === "due" ? value.customer : undefined });
  }

  useEffect(() => {
    if (value.method !== "cash") return;
    const n = Number(tendered);
    onChange({ ...value, amountTendered: tendered && !Number.isNaN(n) ? Math.round(n) : undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tendered]);

  useEffect(() => {
    if (value.method !== "bkash") return;
    onChange({ ...value, bkashTrxId: trx.trim() || undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trx]);

  useEffect(() => {
    if (value.method !== "due") return;
    const n = Number(now);
    onChange({ ...value, paidNow: now && !Number.isNaN(n) && n > 0 ? Math.round(n) : undefined });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [now]);

  const tenderedNum = Number(tendered);
  const change = tendered && !Number.isNaN(tenderedNum)
    ? Math.round(tenderedNum) - Math.round(total)
    : null;
  const quick = suggestNotes(total);

  return (
    <div className="space-y-3">
      <p className="text-sm font-medium">{t("payment.how")}</p>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup" aria-label={t("payment.method")}>
        <MethodButton active={value.method === "cash"} onClick={() => pick("cash")} icon={Banknote} label={t("payment.cash")} />
        <MethodButton active={value.method === "bkash"} onClick={() => pick("bkash")} icon={Smartphone} label="bKash" />
        <MethodButton
          active={value.method === "bank"}
          onClick={() => pick("bank")}
          icon={Landmark}
          label={t("payment.bank")}
          disabled={bankNames.length === 0}
          title={bankNames.length === 0 ? t("payment.addBankFirst") : undefined}
        />
        <MethodButton active={value.method === "due"} onClick={() => pick("due")} icon={UserRound} label={t("payment.due")} />
      </div>

      {value.method === "cash" && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <label htmlFor="tendered" className="w-24 shrink-0 text-xs text-muted">
              {t("payment.cashGiven")}
            </label>
            <Input
              id="tendered"
              inputMode="numeric"
              value={tendered}
              onChange={(e) => setTendered(e.target.value)}
              placeholder={formatWholeCurrency(total)}
              className="text-right tabular-nums"
            />
          </div>
          <div className="flex flex-wrap gap-1.5">
            {quick.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => setTendered(String(n))}
                className="rounded-full border border-border bg-surface px-2.5 py-1 text-xs tabular-nums hover:border-primary"
              >
                {n}
              </button>
            ))}
          </div>
          {change !== null && (
            change < 0 ? (
              <p className={cn("text-right text-sm", "text-danger")}>
                {t("payment.shortBy", { amount: formatWholeCurrency(-change) })}
              </p>
            ) : (
              <div className="flex items-center justify-between gap-2 text-sm text-success">
                <span>{t("payment.changeBackLabel")}</span>
                <span className="text-right tabular-nums">{formatWholeCurrency(change)}</span>
              </div>
            )
          )}
        </div>
      )}

      {value.method === "bkash" && (
        <div className="flex items-center gap-2">
          <label htmlFor="trx" className="w-24 shrink-0 text-xs text-muted">
            TrxID
          </label>
          <Input id="trx" value={trx} onChange={(e) => setTrx(e.target.value.toUpperCase())} placeholder={t("common.optional")} maxLength={30} className="font-mono uppercase" />
        </div>
      )}

      {value.method === "bank" && (
        <div className="flex items-center gap-2">
          <label htmlFor="bank-name" className="w-24 shrink-0 text-xs text-muted">
            {t("payment.bank")}
          </label>
          <select
            id="bank-name"
            value={value.bankName ?? ""}
            onChange={(event) => onChange({ ...value, bankName: event.target.value || undefined })}
            className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-surface px-3 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
          >
            <option value="">{t("payment.chooseBank")}</option>
            {bankNames.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
      )}

      {value.method === "due" && (
        <CustomerPicker value={value.customer ?? null} onChange={(customer) => onChange({ ...value, customer })} />
      )}

      {/* Part of the bill, handed over as it is rung up. Most of a shop's
          credit is settled this way — something now, the rest next week —
          and doing it here saves walking to the customer's page for a second
          transaction with people still at the counter. */}
      {value.method === "due" && value.customer && (
        <PartPayment
          total={total}
          amount={now}
          onAmount={setNow}
          method={value.paidNowMethod ?? "cash"}
          onMethod={(m) => onChange({ ...value, paidNowMethod: m })}
        />
      )}
    </div>
  );
}

function PartPayment({
  total,
  amount,
  onAmount,
  method,
  onMethod,
}: {
  total: number;
  amount: string;
  onAmount: (value: string) => void;
  method: "cash" | "bkash";
  onMethod: (method: "cash" | "bkash") => void;
}) {
  const t = useT();
  const typed = Number(amount);
  const entered = amount.trim() !== "" && Number.isFinite(typed) && typed > 0;
  const left = Math.round(total) - Math.round(typed);

  return (
    <div className="space-y-2 rounded-lg border border-border bg-background p-3">
      <label htmlFor="paid-now" className="block text-xs font-medium">
        {t("payment.payingNow")}
      </label>
      <div className="grid grid-cols-[1fr_auto] gap-2">
        <Input
          id="paid-now"
          inputMode="numeric"
          value={amount}
          onChange={(e) => onAmount(e.target.value)}
          placeholder="0"
          className="tabular-nums"
        />
        <div className="flex gap-1">
          {(["cash", "bkash"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={method === option}
              onClick={() => onMethod(option)}
              className={cn(
                "h-10 rounded-lg border px-3 text-xs font-medium whitespace-nowrap transition-colors",
                method === option
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border bg-surface text-muted hover:text-foreground",
              )}
            >
              {option === "cash" ? t("payment.cash") : "bKash"}
            </button>
          ))}
        </div>
      </div>
      {!entered ? (
        <p className="text-xs text-muted">{t("payment.payingNowHint")}</p>
      ) : typed >= total ? (
        <p className="text-xs text-warning">{t("payment.payingNowIsAll")}</p>
      ) : (
        <p className="text-xs text-muted">{t("payment.stillOwed", { amount: formatWholeCurrency(left) })}</p>
      )}
    </div>
  );
}

function MethodButton({
  active,
  onClick,
  icon: Icon,
  label,
  disabled = false,
  title,
}: {
  active: boolean;
  onClick: () => void;
  icon: typeof Banknote;
  label: string;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      disabled={disabled}
      title={title}
      onClick={onClick}
      className={cn(
        "flex h-14 flex-col items-center justify-center gap-1 rounded-lg border text-xs font-medium transition-colors",
        active ? "border-primary bg-primary/10 text-primary" : "border-border bg-surface text-muted hover:text-foreground",
        disabled && "cursor-not-allowed opacity-50 hover:text-muted",
      )}
    >
      <Icon className="h-4 w-4" aria-hidden />
      {label}
    </button>
  );
}

/** Nearest sensible banknotes above the total, for one-tap "cash given". */
function suggestNotes(total: number): number[] {
  const notes = [50, 100, 200, 500, 1000];
  const out = new Set<number>([500, 1000]);
  const nextHundred = Math.ceil(total / 100) * 100;
  const candidates = [
    ...(total > 0 ? [Math.ceil(total)] : []),
    ...notes.filter((note) => note >= total),
    ...(nextHundred > total ? [nextHundred] : []),
  ];
  for (const candidate of candidates) {
    if (out.size >= 6) break;
    out.add(candidate);
  }
  return [...out].sort((a, b) => a - b).slice(0, 6);
}

/** Find a customer by name or phone, or add one on the spot. */
export function CustomerPicker({ value, onChange }: { value: Customer | null; onChange: (c: Customer | undefined) => void }) {
  const [term, setTerm] = useState("");
  const [options, setOptions] = useState<Customer[]>([]);
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPhone, setNewPhone] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [pending, start] = useTransition();
  const requestId = useRef(0);
  const t = useT();

  useEffect(() => {
    const id = ++requestId.current;
    const timer = setTimeout(async () => {
      const found = await searchCustomers(term);
      if (id === requestId.current) setOptions(found);
    }, 250);
    return () => clearTimeout(timer);
  }, [term]);

  if (value) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2 text-sm">
        <span>
          <span className="font-medium">{value.name}</span>
          {value.phone && <span className="ml-2 text-muted">{value.phone}</span>}
          {value.dueBalance > 0 && (
            <span className="ml-2 text-xs text-warning">{t("payment.alreadyOwes", { amount: formatCurrency(value.dueBalance) })}</span>
          )}
        </span>
        <button type="button" onClick={() => onChange(undefined)} className="text-xs text-primary hover:underline">
          {t("payment.change")}
        </button>
      </div>
    );
  }

  if (adding) {
    return (
      <div className="space-y-2 rounded-lg border border-border p-3">
        <p className="text-xs font-medium">{t("payment.newCustomer")}</p>
        <Input placeholder={t("th.name")} value={newName} onChange={(e) => setNewName(e.target.value)} maxLength={100} autoFocus />
        <Input
          placeholder={`${t("th.phone")} (${t("common.required")})`}
          inputMode="tel"
          value={newPhone}
          onChange={(e) => setNewPhone(e.target.value)}
          maxLength={20}
          required
        />
        {error && <p className="text-xs text-danger">{error}</p>}
        <div className="flex gap-2">
          <button
            type="button"
            disabled={pending || !newName.trim() || !newPhone.trim()}
            onClick={() =>
              start(async () => {
                const r = await quickAddCustomer(newName, newPhone);
                if (r.customer) {
                  onChange(r.customer);
                  setAdding(false);
                  setError(undefined);
                } else setError(r.error);
              })
            }
            className="h-9 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground disabled:opacity-50"
          >
            {pending ? t("payment.adding") : t("payment.add")}
          </button>
          <button type="button" onClick={() => setAdding(false)} className="h-9 px-3 text-xs text-muted hover:text-foreground">
            {t("common.cancel")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="relative">
      <Input
        placeholder={t("payment.customerSearch")}
        value={term}
        onChange={(e) => {
          setTerm(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        autoFocus
      />
      {open && (
        <ul className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-border bg-surface shadow-md">
          {options.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(c);
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-background"
              >
                <span>
                  {c.name}
                  {c.phone && <span className="ml-2 text-xs text-muted">{c.phone}</span>}
                </span>
                {c.dueBalance > 0 && <span className="text-xs text-warning">{formatCurrency(c.dueBalance)} {t("payment.dueSuffix")}</span>}
              </button>
            </li>
          ))}
          <li>
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                const digits = term.replace(/\D/g, "");
                setNewName(digits.length >= 6 ? "" : term);
                setNewPhone(digits.length >= 6 ? term : "");
                setAdding(true);
                setOpen(false);
              }}
              className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-sm font-medium text-primary hover:bg-background"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden />
              {term.trim() ? t("payment.addNamed", { name: term.trim() }) : t("payment.addNew")}
            </button>
          </li>
        </ul>
      )}
    </div>
  );
}
