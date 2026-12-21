"use client";

import { RequireAuth } from "@/components/auth/auth-guard";
import { useEffect, useState } from "react";
import { paymentsApi } from "@/lib/api";
import type { SplitRule } from "@/lib/api/types";
import { ApiError } from "@/lib/api/error";

export default function SplitRulesPage() {
  const [rules, setRules] = useState<SplitRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [type, setType] = useState<"PERCENTAGE" | "FIXED">("PERCENTAGE");
  const [destination, setDestination] = useState<"SAVINGS" | "BENEFICIARY">("SAVINGS");
  const [percentage, setPercentage] = useState(10);
  const [amount, setAmount] = useState("");

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await paymentsApi.listSplitRules();
      setRules(res.rules);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to load split rules.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);

  const create = async () => {
    try {
      await paymentsApi.createSplitRule({
        name: name || "Rule",
        type,
        destination,
        percentageBasisPoints: type === "PERCENTAGE" ? Math.round(percentage * 100) : null,
        amountKobo: type === "FIXED" ? String(Math.round(Number(amount) * 100)) : null,
      });
      setName("");
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Failed to create rule.");
    }
  };

  const toggle = async (r: SplitRule) => {
    await paymentsApi.updateSplitRule(r.id, { isActive: !r.isActive });
    await load();
  };

  const remove = async (r: SplitRule) => {
    await paymentsApi.deleteSplitRule(r.id);
    await load();
  };

  return (
    <RequireAuth requireVerified>
      <div className="p-6 space-y-4">
        <h1 className="text-2xl font-semibold">Split Rules</h1>
        {error && <p className="text-red-600">{error}</p>}
        <div className="border rounded p-4 space-y-2">
          <input className="border p-2 w-full" placeholder="Rule name" value={name} onChange={(e) => setName(e.target.value)} />
          <select className="border p-2" value={type} onChange={(e) => setType(e.target.value as any)}>
            <option value="PERCENTAGE">Percentage</option>
            <option value="FIXED">Fixed</option>
          </select>
          <select className="border p-2" value={destination} onChange={(e) => setDestination(e.target.value as any)}>
            <option value="SAVINGS">Savings (wallet)</option>
            <option value="BENEFICIARY">Beneficiary</option>
          </select>
          {type === "PERCENTAGE" ? (
            <input className="border p-2" type="number" value={percentage} onChange={(e) => setPercentage(Number(e.target.value))} />
          ) : (
            <input className="border p-2" type="number" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="Amount (NGN)" />
          )}
          <button className="bg-blue-600 text-white px-4 py-2 rounded" onClick={create}>Create</button>
        </div>
        {loading && <p>Loading…</p>}
        <ul className="space-y-2">
          {rules.map((r) => (
            <li key={r.id} className="border rounded p-3 flex justify-between items-center">
              <div>
                <div className="font-medium">{r.name} {r.isActive ? "" : "(disabled)"}</div>
                <div className="text-sm text-gray-500">
                  {r.type === "PERCENTAGE" ? `${(r.percentageBasisPoints ?? 0) / 100}%` : `₦${(Number(r.amountKobo ?? 0) / 100).toFixed(2)}`} → {r.destination}
                </div>
              </div>
              <div className="space-x-2">
                <button className="text-sm underline" onClick={() => toggle(r)}>{r.isActive ? "Disable" : "Enable"}</button>
                <button className="text-sm text-red-600 underline" onClick={() => remove(r)}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      </div>
    </RequireAuth>
  );
}