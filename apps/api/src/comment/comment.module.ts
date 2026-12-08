import { Module } from '@nestjs/common';
import { NotificationModule } from '../notification/notification.module';
import { CommentController } from './comment.controller';
import { CommentService } from './comment.service';

@Module({
  // 引入通知模块：发表评论后给穿搭作者与父评论作者发通知
  imports: [NotificationModule],
  controllers: [CommentController],
  providers: [CommentService],
  exports: [CommentService],
})
export class CommentModule {}
