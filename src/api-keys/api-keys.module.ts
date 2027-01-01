import { Module } from '@nestjs/common';
import { ApiKeyAuthProvider } from './api-key-auth.provider.js';
import { ApiKeyPolicy } from './api-key.policy.js';
import { ApiKeysController } from './api-keys.controller.js';
import { ApiKeysService } from './api-keys.service.js';

@Module({
  controllers: [ApiKeysController],
  providers: [ApiKeysService, ApiKeyPolicy, ApiKeyAuthProvider],
})
export class ApiKeysModule {}
