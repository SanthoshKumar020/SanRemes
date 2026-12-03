export interface BookingStore {
  seatsLeft(eventId: string): Promise<number>;
  reserveSeat(eventId: string): Promise<void>;
}

export async function bookSeat(store: BookingStore, eventId: string): Promise<boolean> {
  const left = await store.seatsLeft(eventId);
  if (left <= 0) {
    return false;
  }
  await store.reserveSeat(eventId);
  return true;
}
