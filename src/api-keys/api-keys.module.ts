import { Module } from '@nestjs/common';
import { ApiKeyPolicy } from './api-key.policy.js';
import { ApiKeysController } from './api-keys.controller.js';
import { ApiKeysService } from './api-keys.service.js';

@Module({
  controllers: [ApiKeysController],
  providers: [ApiKeysService, ApiKeyPolicy],
})
export class ApiKeysModule {}
