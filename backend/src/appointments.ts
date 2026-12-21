/**
 * Appointment availability: working hours 09:00-12:00 and 14:00-17:00
 * (server local time), one-hour slots. Pure helpers, unit-tested.
 */

export const APPOINTMENT_TYPES = [
  "DIAGNOSTIC_PHYSIQUE",
  "REMPLACEMENT_PIECE",
  "VERIFICATION_POST_REPARATION",
] as const;

export type AppointmentType = (typeof APPOINTMENT_TYPES)[number];

export const WORKING_SLOT_HOURS = [9, 10, 11, 14, 15, 16] as const;

export interface AppointmentSlot {
  startsAt: Date;
  endsAt: Date;
  available: boolean;
}

/** Parse a strict YYYY-MM-DD date into local midnight, or null. */
export function parseDateOnly(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, year, month, day] = match.map(Number) as unknown as [string, number, number, number];
  const date = new Date(year, month - 1, day);
  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    return null;
  }
  return date;
}

export function overlaps(
  aStart: Date,
  aEnd: Date,
  bStart: Date,
  bEnd: Date,
): boolean {
  return aStart < bEnd && bStart < aEnd;
}

/** All working-hour slots for the day, flagged against booked ranges. */
export function slotsForDate(
  date: Date,
  booked: { startsAt: Date; endsAt: Date }[],
): AppointmentSlot[] {
  return WORKING_SLOT_HOURS.map((hour) => {
    const startsAt = new Date(date);
    startsAt.setHours(hour, 0, 0, 0);
    const endsAt = new Date(startsAt.getTime() + 60 * 60_000);
    return {
      startsAt,
      endsAt,
      available: !booked.some((b) => overlaps(startsAt, endsAt, b.startsAt, b.endsAt)),
    };
  });
}
