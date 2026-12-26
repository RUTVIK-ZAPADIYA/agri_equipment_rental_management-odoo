import { useState } from 'react';
import { BookingSheet } from '../components/BookingSheet';
import { api } from '../services/api';
import { useToasts } from '../store/toasts';
import { errorMessage } from '../utils/format';
/** Opens a booking from any short list; the sheet itself needs the whole record. */
export function useBookingSheet(onSaved) {
  const [booking, setBooking] = useState(null);
  const toast = useToasts((s) => s.add);
  const open = async ({ number }) => {
    try {
      const { data } = await api.get('/bookings', {
        params: { search: number, limit: 20 },
      });
      const found = data.data.items.find((b) => b.number === number);
      if (found) setBooking(found);
      else toast('This booking could not be found.', 'error');
    } catch (err) {
      toast(errorMessage(err), 'error');
    }
  };
  const sheet = booking && (
    <BookingSheet
      booking={booking}
      onClose={() => setBooking(null)}
      onSaved={onSaved}
    />
  );
  return [open, sheet];
}
