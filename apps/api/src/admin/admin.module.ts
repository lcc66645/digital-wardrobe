import { Module } from '@nestjs/common';
import { DeviceModule } from '../device/device.module';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';

@Module({
  // 引入设备模块以复用升级服务的超时回收能力
  imports: [DeviceModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
