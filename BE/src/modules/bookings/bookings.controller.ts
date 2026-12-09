import { Controller, HttpCode, HttpStatus, Patch, Post } from '@nestjs/common';
import {
  createBookingSchema,
  createWalkInBookingSchema,
  idSchema,
  rescheduleBookingSchema,
  type AuthUser,
  type CreateBookingInput,
  type CreateWalkInBookingInput,
  type RescheduleBookingInput,
} from '@sango/shared';
import { Roles, CurrentUser } from '../../common/decorators/auth.decorators';
import { ZodBody, ZodParam } from '../../common/decorators/zod.decorators';
import { BookingsService } from './bookings.service';

@Controller('bookings')
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @Roles('CUSTOMER')
  @HttpCode(HttpStatus.CREATED)
  async create(
    @CurrentUser() user: AuthUser,
    @ZodBody(createBookingSchema) input: CreateBookingInput,
  ) {
    return this.bookingsService.createBooking(user.id, input);
  }

  @Patch(':id/reschedule')
  @Roles('CUSTOMER', 'OWNER', 'ADMIN')
  async reschedule(
    @ZodParam('id', idSchema) id: string,
    @CurrentUser() user: AuthUser,
    @ZodBody(rescheduleBookingSchema) input: RescheduleBookingInput,
  ) {
    return this.bookingsService.rescheduleBooking(id, user, input);
  }
}

@Controller('owner/bookings')
@Roles('OWNER')
export class OwnerWalkInBookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post('walk-in')
  @HttpCode(HttpStatus.CREATED)
  async createWalkIn(
    @CurrentUser() user: AuthUser,
    @ZodBody(createWalkInBookingSchema) input: CreateWalkInBookingInput,
  ) {
    return this.bookingsService.createWalkInBooking(user.id, input);
  }
}
