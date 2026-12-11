/**
 * Decorative landing-page artwork: a MacBook mockup (composed with CSS, not
 * a flattened screenshot) and a payment-card graphic.
 *
 * The Figma scene graph was not retrievable in this environment, so this
 * content is a structural reconstruction from the audit notes. Dashboard
 * values, names and card numbers are deliberately neutral because real
 * dashboard data and linked cards are blocked until their stages.
 */

/** Small dashboard preview shown on the MacBook screen. */
function MacBookScreenContent() {
  return (
    <div className="space-y-4 p-4 text-white">
      {/* Window chrome */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-full bg-red-400" />
          <span className="size-2.5 rounded-full bg-yellow-400" />
          <span className="size-2.5 rounded-full bg-green-400" />
        </div>
        <span className="text-xs text-gray-400">PaySplit dashboard</span>
      </div>

      {/* Nav row */}
      <div className="flex flex-wrap items-center gap-4 text-xs text-gray-300">
        <span className="font-medium text-white">Dashboard</span>
        <span>Transactions</span>
        <span>My Wallet</span>
        <span>Split Rules</span>
      </div>

      {/* Greeting */}
      <div>
        <p className="text-sm font-semibold">Good afternoon!</p>
        <p className="text-xs text-gray-400">Today</p>
      </div>

      {/* Notification card */}
      <div className="rounded-lg bg-gray-800 p-3">
        <div className="flex items-center justify-between text-xs font-medium">
          <span className="flex items-center gap-2">Notifications</span>
          <span className="text-gray-500">Close</span>
        </div>
        <p className="mt-1 text-[11px] leading-4 text-gray-400">
          No new notifications.
        </p>
      </div>

      {/* Metric cards (labels only; real values come from the API later) */}
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-lg bg-gray-800 p-3">
          <p className="text-[11px] text-gray-400">Wallet/card Balance</p>
          <p className="mt-1 text-xs text-gray-500">Awaiting setup</p>
        </div>
        <div className="rounded-lg bg-gray-800 p-3">
          <p className="text-[11px] text-gray-400">Split Allocated</p>
          <p className="mt-1 text-xs text-gray-500">Awaiting setup</p>
        </div>
        <div className="rounded-lg bg-gray-800 p-3">
          <p className="text-[11px] text-gray-400">Total in Wallets</p>
          <p className="mt-1 text-xs text-gray-500">Awaiting setup</p>
        </div>
        <div className="rounded-lg bg-gray-800 p-3">
          <p className="text-[11px] text-gray-400">Total Split Run</p>
          <p className="mt-1 text-xs text-gray-500">Awaiting setup</p>
        </div>
      </div>
    </div>
  );
}

/** MacBook mockup composed from CSS layers (body, screen, base). */
export function MacBookMockup() {
  return (
    <div className="w-full max-w-[520px]">
      {/* Keyboard base */}
      <div className="mx-auto h-1.5 w-2/3 rounded-full bg-gray-700" />
      {/* Laptop body and screen */}
      <div className="overflow-hidden rounded-t-2xl border border-border bg-surface shadow-lg">
        <div className="bg-gray-900">
          <MacBookScreenContent />
        </div>
      </div>
    </div>
  );
}

/**
 * Payment-card artwork. The card is masked, so it does not imply a real
 * linked payment method.
 */
export function PaymentCard() {
  return (
    <svg
      viewBox="0 0 360 200"
      className="w-full max-w-[280px]"
      role="img"
      aria-label="PaySplit payment card artwork"
    >
      <defs>
        <linearGradient id="paysplit-card-gradient" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#1f6493" />
          <stop offset="100%" stopColor="#33a7f5" />
        </linearGradient>
      </defs>
      <rect width="360" height="200" rx="16" fill="url(#paysplit-card-gradient)" />
      <rect x="24" y="40" width="56" height="40" rx="8" fill="#e8f4fd" opacity="0.9" />
      <text x="24" y="124" fill="#ffffff" fontSize="14" fontFamily="Inter, sans-serif">
        PaySplit
      </text>
      <text x="24" y="154" fill="#ffffff" fontSize="16" fontFamily="Inter, sans-serif">
        •••• •••• ••••
      </text>
      <text x="24" y="184" fill="#ffffff" fontSize="14" fontFamily="Inter, sans-serif">
        PAYSPLIT
      </text>
    </svg>
  );
}
