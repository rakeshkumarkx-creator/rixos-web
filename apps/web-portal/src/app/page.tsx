import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';

export default function PortalHomePage() {
  const realMoneyEnabled = isRealMoneyOperationsEnabled();

  return (
    <main className="mx-auto flex min-h-screen max-w-3xl flex-col justify-center gap-6 p-8">
      <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
        Safety Gate: <code>REAL_MONEY_OPERATIONS_ENABLED={String(realMoneyEnabled)}</code>
      </div>
      <h1 className="text-3xl font-bold tracking-tight">
        RIXOS Global Digital Ecosystem — Portal
      </h1>
      <p className="text-slate-300">
        Phase 2A infrastructure shell for Member &amp; Admin panels. Business logic and financial
        operations remain disabled pending Phase 2B–2G implementation and compliance sign-off.
      </p>
    </main>
  );
}
