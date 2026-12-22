"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth/auth-provider";
import { AppShell } from "@/components/layout/app-shell";
import { paymentsApi } from "@/lib/api";
import type { WalletSummary, WalletTransaction } from "@/lib/api/types";
import { ApiError } from "@/lib/api/error";
import { Card, CardHeader, CardTitle, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { ButtonLink } from "@/components/ui/button-link";

function money(kobo: string) {
  return (Number(kobo) / 100).toLocaleString("en-NG", {
    style: "currency",
    currency: "NGN",
  });
}

export default function WalletsPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [txs, setTxs] = useState<WalletTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const s = await paymentsApi.getWallet();
      setSummary(s);
      const t = await paymentsApi.getWalletTransactions();
      setTxs(t.transactions);
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : "Failed to load wallet."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const rename = async () => {
    if (!name.trim()) return;
    try {
      await paymentsApi.updateWallet(name.trim());
      setName("");
      await load();
    } catch (e) {
      setError(
        e instanceof ApiError ? e.message : "Failed to rename wallet."
      );
    }
  };

  return (
    <AppShell
      pageTitle="Wallets"
      showBreadcrumbs={true}
    >
      <div className="p-6 space-y-4">
        <h1 className="text-2xl font-semibold">Wallet</h1>
        {error && <p className="text-red-600">{error}</p>}
        {loading && <p>Loading…</p>}
        {summary && (
          <Card>
            <CardHeader>
              <CardTitle className="font-medium">{summary.wallet.walletName}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl">{money(summary.balanceKobo)}</div>
              <div className="mt-2 flex gap-2">
                <input
                  className="border p-2"
                  placeholder="New name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
                <button
                  className="bg-action text-white px-4 py-2 rounded"
                  onClick={rename}
                >
                  Rename
                </button>
              </div>
            </CardContent>
          </Card>
        )}
        <h2 className="text-xl font-semibold mt-6">Wallet transactions</h2>
        <ul className="space-y-2">
          {txs.map((t) => (
            <li
              key={t.id}
              className="border rounded p-3"
            >
              <div className="flex justify-between">
                <span>{t.type} · {t.status}</span>
                <span>
                  {t.direction === "CREDIT" ? "+" : "-"}
                  {money(t.amountKobo)}
                </span>
              </div>
              <div className="text-sm text-ink-muted">
                {t.reference} · {new Date(t.createdAt).toLocaleString()}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </AppShell>
  );
}