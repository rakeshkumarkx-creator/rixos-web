import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CasinoIntegrationController } from './casino-integration.controller';
import { CasinoIntegrationService } from './casino-integration.service';

@Module({
  imports: [AuthModule],
  controllers: [CasinoIntegrationController],
  providers: [CasinoIntegrationService],
  exports: [CasinoIntegrationService],
})
export class CasinoIntegrationModule {}
