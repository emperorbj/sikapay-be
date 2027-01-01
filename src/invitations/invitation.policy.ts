import { Policy } from '@nestjs/authorization';
import type { CurrentUserDto } from '../auth/dto/current-user.dto.js';
import { UserRole } from '../generated/prisma/client.js';

const MANAGER_ROLES: UserRole[] = [UserRole.OWNER, UserRole.ADMIN];

@Policy()
export class InvitationPolicy {
  manage(user: CurrentUserDto | null): boolean {
    return user !== null && MANAGER_ROLES.includes(user.role);
  }
}
