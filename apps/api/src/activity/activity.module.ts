import { Global, Module } from '@nestjs/common';
import { ActivityService } from './activity.service.js';
import { GeoService } from './geo.service.js';

@Global()
@Module({
  providers: [GeoService, ActivityService],
  exports: [GeoService, ActivityService],
})
export class ActivityModule {}
