import { INestApplication, Logger } from '@nestjs/common';
import { ReconciliationService } from './reconciliation/reconciliation.service.js';
import { SettlementService } from './wallet/settlement.service.js';

// Runs the scheduled jobs that were missed while the app was asleep or off.
// Running them again is safe, because both skip work that is already done.
export async function catchUp(app: INestApplication): Promise<void> {
  try {
    await app.get(SettlementService).settleDuePayments();
    await app.get(ReconciliationService).reconcileRecentDays();
  } catch (error) {
    // The app can still serve requests, and the jobs run again on schedule.
    new Logger('CatchUp').error(
      'Could not run the missed jobs',
      error instanceof Error ? error.stack : String(error),
    );
  }
}
