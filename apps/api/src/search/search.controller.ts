import {
  Controller,
  Get,
  Header,
  Param,
  Query,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { SseTokenGuard } from '../auth/sse-token.guard';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { SearchService } from './search.service';

@Controller()
export class SearchController {
  constructor(private search: SearchService) {}

  @Get('search/vocabulary')
  @UseGuards(JwtAuthGuard)
  vocabulary() {
    return this.search.vocabulary();
  }

  @Get('search/recordings')
  @UseGuards(JwtAuthGuard)
  recordings(@Query() query: Record<string, string | undefined>) {
    return this.search.search(query);
  }

  @Get('recordings/clips/:id')
  @UseGuards(JwtAuthGuard)
  clip(@Param('id') id: string) {
    return this.search.clip(id);
  }

  @Get('recordings/clips/:id/media')
  @UseGuards(SseTokenGuard)
  @Header('Content-Type', 'video/mp4')
  async media(
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const { clip, stream } = await this.search.clipStream(id);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${clip.id}.mp4"`,
    );
    return new StreamableFile(stream);
  }

  @Get('recordings/hits/:id/thumbnail')
  @UseGuards(SseTokenGuard)
  @Header('Content-Type', 'image/jpeg')
  async thumbnail(@Param('id') id: string) {
    return new StreamableFile(await this.search.thumbnailStream(id));
  }
}
