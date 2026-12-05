import { Controller, Get, Param, Res } from '@nestjs/common';
import type { VenueDetailDto } from '@sango/shared';
import type { Response } from 'express';
import { Public } from '../../common/decorators/auth.decorators';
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

  @Get(':id')
  async getImage(@Param('id') id: string, @Res() response: Response): Promise<void> {
    const { content, mimeType } = await this.venuesService.getImage(id);
    response
      .set('Cross-Origin-Resource-Policy', 'cross-origin')
      .type(mimeType)
      .send(Buffer.from(content));
  }
}
