import { Module } from '@nestjs/common';
import { NotificationModule } from '../notification/notification.module';
import { InteractionController } from './interaction.controller';
import { InteractionService } from './interaction.service';

@Module({
  // 引入通知模块：点赞、收藏、关注后给目标作者发通知
  imports: [NotificationModule],
  controllers: [InteractionController],
  providers: [InteractionService],
})
export class InteractionModule {}
