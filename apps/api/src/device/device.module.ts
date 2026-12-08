import { Module } from '@nestjs/common';
import { DeviceAuthGuard } from './device-auth.guard';
import { DeviceUpgradeService } from './device-upgrade.service';
import { DeviceSelfController } from './device-self.controller';
import { DeviceController } from './device.controller';
import { DeviceService } from './device.service';

@Module({
  controllers: [DeviceController, DeviceSelfController],
  providers: [DeviceService, DeviceUpgradeService, DeviceAuthGuard],
  // 导出升级服务，供管理端触发超时任务回收
  exports: [DeviceService, DeviceUpgradeService],
})
export class DeviceModule {}
