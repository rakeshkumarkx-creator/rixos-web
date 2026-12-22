'use client';

import React, { Suspense, useEffect } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { IncomeReportsContent, INCOME_STREAM_SLUGS } from '../IncomeReportView';

/**
 * Standalone per-income report page, e.g. /dashboard/income/roi or
 * /dashboard/income/direct. Shows only that income stream's list.
 */
export default function IncomeStreamPage() {
  const params = useParams();
  const router = useRouter();
  const slug = String(params?.stream ?? '');
  const type = INCOME_STREAM_SLUGS[slug];

  useEffect(() => {
    if (!type) router.replace('/dashboard/income');
  }, [type, router]);

  if (!type) {
    return (
      <div className="flex min-h-screen items-center justify-center text-sm text-slate-300">
        Loading Income Report…
      </div>
    );
  }

  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-slate-300">
          Loading Income Report…
        </div>
      }
    >
      <IncomeReportsContent fixedType={type} />
    </Suspense>
  );
}
