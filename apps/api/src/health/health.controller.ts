import { Controller, Get } from '@nestjs/common';
import { isRealMoneyOperationsEnabled } from '@rixos/shared-config';
import type { HealthStatusResponse } from '@rixos/shared-types';

@Controller('health')
export class HealthController {
  @Get()
  getHealth(): HealthStatusResponse {
    return {
      status: 'ok',
      service: 'rixos-api',
      realMoneyOperationsEnabled: isRealMoneyOperationsEnabled(),
      timestamp: new Date().toISOString(),
    };
  }
}
