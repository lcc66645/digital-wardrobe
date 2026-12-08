import { Module } from '@nestjs/common';
import { DeviceUpgradeService } from './device-upgrade.service';
import { DeviceController } from './device.controller';
import { DeviceService } from './device.service';

@Module({
  controllers: [DeviceController],
  providers: [DeviceService, DeviceUpgradeService],
})
export class DeviceModule {}
