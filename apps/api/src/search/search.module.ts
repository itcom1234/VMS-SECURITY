import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { SseTokenGuard } from '../auth/sse-token.guard';
import { RecorderService } from '../recordings/recorder.service';
import { SearchController } from './search.controller';
import { SearchService } from './search.service';

@Module({
  imports: [AuthModule],
  controllers: [SearchController],
  providers: [SearchService, RecorderService, SseTokenGuard],
})
export class SearchModule {}
