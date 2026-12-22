'use client';

import React, { Suspense } from 'react';
import { IncomeReportsContent } from './IncomeReportView';

export default function MemberIncomeReportsPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-slate-300">
          Loading Income Reports…
        </div>
      }
    >
      <IncomeReportsContent />
    </Suspense>
  );
}
