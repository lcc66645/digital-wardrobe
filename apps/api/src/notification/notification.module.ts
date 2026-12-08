import { Module } from '@nestjs/common';
import { NotificationController } from './notification.controller';
import { NotificationService } from './notification.service';

@Module({
  controllers: [NotificationController],
  providers: [NotificationService],
  // 导出给评论、互动、管理端模块复用以写入业务通知
  exports: [NotificationService],
})
export class NotificationModule {}
