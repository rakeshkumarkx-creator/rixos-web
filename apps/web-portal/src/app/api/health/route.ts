import { NextResponse } from 'next/server';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import type { HealthStatusResponse } from '@rixos/shared-types';

export async function GET() {
  const payload: HealthStatusResponse = {
    status: 'ok',
    service: 'rixos-web-portal',
    realMoneyOperationsEnabled: isRealMoneyOperationsEnabled(),
    timestamp: new Date().toISOString(),
  };

  return NextResponse.json(payload);
}
