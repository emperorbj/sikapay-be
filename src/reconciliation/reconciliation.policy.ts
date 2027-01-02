import { Policy } from '@nestjs/authorization';
import type { CurrentUserDto } from '../auth/dto/current-user.dto.js';
import { UserRole } from '../generated/prisma/client.js';

const REPORT_ROLES: UserRole[] = [UserRole.OWNER, UserRole.ADMIN];

@Policy()
export class ReconciliationPolicy {
  view(user: CurrentUserDto | null): boolean {
    return user !== null && REPORT_ROLES.includes(user.role);
  }
}
