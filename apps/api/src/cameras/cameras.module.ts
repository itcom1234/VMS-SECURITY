import { Module } from '@nestjs/common';
import { CamerasService } from './cameras.service';
import { CamerasController } from './cameras.controller';
import { MediaMtxModule } from '../mediamtx/mediamtx.module';
import { OnvifDiscoveryService } from './onvif-discovery.service';
import { StreamMonitor } from './stream-monitor.service';
import { IncidentsController } from './incidents.controller';

@Module({
  imports: [MediaMtxModule],
  providers: [CamerasService, OnvifDiscoveryService, StreamMonitor],
  controllers: [CamerasController, IncidentsController],
  exports: [CamerasService],
})
export class CamerasModule {}