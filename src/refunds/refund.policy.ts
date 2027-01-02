import { Policy } from '@nestjs/authorization';
import type {
  ApiKeyCaller,
  CurrentUserDto,
} from '../auth/dto/current-user.dto.js';
import { UserRole } from '../generated/prisma/client.js';

const REFUND_ROLES: UserRole[] = [UserRole.OWNER, UserRole.ADMIN];

@Policy()
export class RefundPolicy {
  create(user: CurrentUserDto | ApiKeyCaller | null): boolean {
    if (user === null) return false;
    return 'apiKeyId' in user || REFUND_ROLES.includes(user.role);
  }
}
