import { Module } from '@nestjs/common';
import { AcceptInvitationController } from './accept-invitation.controller.js';
import { InvitationPolicy } from './invitation.policy.js';
import { InvitationsController } from './invitations.controller.js';
import { InvitationsService } from './invitations.service.js';

@Module({
  controllers: [InvitationsController, AcceptInvitationController],
  providers: [InvitationsService, InvitationPolicy],
})
export class InvitationsModule {}
