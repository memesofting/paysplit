"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { AppShell } from "@/components/layout/app-shell";
import { paymentsApi } from "@/lib/api";
import type { Transaction } from "@/lib/api/types";
import { ApiError } from "@/lib/api/error";

function money(kobo: string) {
  return (Number(kobo) / 100).toLocaleString("en-NG", {
    style: "currency",
    currency: "NGN",
  });
}

export default function TransactionsPage() {
  const { user } = useAuth();
  const [items, setItems] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await paymentsApi.getTransactions();
      setItems(res.transactions);
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : "Failed to load transactions."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  return (
    <AppShell
      pageTitle="Transactions"
      showBreadcrumbs={true}
    >
      <div className="p-6 space-y-4">
        <h1 className="text-2xl font-semibold">Transactions</h1>
        {loading && <p>Loading…</p>}
        {error && (
          <p className="text-red-600">
            {error} <button onClick={load}>Retry</button>
          </p>
        )}
        {!loading && !error && items.length === 0 && (
          <p>No transactions yet.</p>
        )}
        <ul className="space-y-2">
          {items.map((t) => (
            <li
              key={t.id}
              className="border rounded p-3"
            >
              <div className="flex justify-between">
                <span>{t.provider} · {t.status}</span>
                <span>{money(t.amountKobo)}</span>
              </div>
              <div className="text-sm text-ink-muted">
                {t.providerReference} · {new Date(t.createdAt).toLocaleString()}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </AppShell>
  );
}