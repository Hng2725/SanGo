import { baseApi } from '@/common/api/baseApi';
import type {
  BookingDto,
  CreateBookingInput,
  CreateWalkInBookingInput,
} from '@sango/shared';

export const bookingApi = baseApi.injectEndpoints({
  endpoints: (build) => ({
    createBooking: build.mutation<BookingDto, CreateBookingInput>({
      query: (body) => ({
        url: '/bookings',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Booking', 'Availability'],
    }),
    createWalkInBooking: build.mutation<BookingDto, CreateWalkInBookingInput>({
      query: (body) => ({
        url: '/owner/bookings/walk-in',
        method: 'POST',
        body,
      }),
      invalidatesTags: ['Booking', 'Availability'],
    }),
  }),
});

export const { useCreateBookingMutation, useCreateWalkInBookingMutation } = bookingApi;
