import { Controller, Get, HttpStatus, Param, Req, Res } from '@nestjs/common';
import type { VenueDetailDto } from '@sango/shared';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/auth.decorators';
import { RateLimit } from '../../common/guards/rate-limit.guard';
import { VenuesService } from './venues.service';

@Public()
@Controller('venues')
export class VenuesPublicController {
  constructor(private readonly venuesService: VenuesService) {}

  @Get(':slug')
  async getBySlug(@Param('slug') slug: string): Promise<VenueDetailDto> {
    return this.venuesService.getPublicBySlug(slug);
  }
}

@Public()
@Controller('venue-images')
export class VenueImagesController {
  constructor(private readonly venuesService: VenuesService) {}

  private matchesEtag(header: string | undefined, etag: string): boolean {
    if (!header) return false;
    return header
      .split(',')
      .map((part) => part.trim())
      .some((candidate) => candidate === '*' || candidate === etag || candidate === `W/${etag}`);
  }

  @Get(':id')
  @RateLimit(120, 60)
  async getImage(
    @Param('id') id: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    const etag = `"venue-img-${id}"`;
    const { content, mimeType } = await this.venuesService.getImage(id);

    response
      .set('Cross-Origin-Resource-Policy', 'cross-origin')
      .set('Cache-Control', 'public, max-age=31536000, immutable')
      .set('ETag', etag)
      .set('X-Content-Type-Options', 'nosniff');

    if (this.matchesEtag(request.headers['if-none-match'], etag)) {
      response.status(HttpStatus.NOT_MODIFIED).end();
      return;
    }

    response.type(mimeType).send(Buffer.from(content));
  }
}
