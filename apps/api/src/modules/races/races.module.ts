import { Module } from '@nestjs/common';

import { AuditService } from '../admin/audit.service';
import { CoachingModule } from '../coaching/coaching.module';
import { DomainEventsModule } from '../domain-events/domain-events.module';
import { JobsModule } from '../jobs/jobs.module';
import { PublishedMethodologyModule } from '../methodology/published-methodology.module';
import { StudentStateModule } from '../student-state/student-state.module';
import { RaceFuelingService } from './race-fueling.service';
import { RacesController } from './races.controller';
import { RaceScheduler } from './race.scheduler';
import { RaceService } from './race.service';

/**
 * Provas: cadastro pelo WhatsApp, viabilidade da meta, protocolo de suplementação (fila do
 * nutricionista) e testes nos treinos, com reavaliação contínua.
 */
@Module({
  imports: [
    CoachingModule,
    DomainEventsModule,
    JobsModule,
    PublishedMethodologyModule,
    StudentStateModule,
  ],
  controllers: [RacesController],
  providers: [RaceService, RaceFuelingService, RaceScheduler, AuditService],
})
export class RacesModule {}
