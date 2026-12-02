// Rooms booked per night for the partner Inventory calendar. Pure and
// client-safe. Counts rooms the same way as findStayConflict
// (manual-booking-guard.server.ts): no recorded room count = 1 room, a
// "blocked" row takes every room, a backup hold takes none.
import { eachNight } from "@/lib/rates";
import type { PortalBooking } from "@/lib/portal-bookings-client";

export type NightOccupancy = { booked_rooms: number; status: "partial" | "booked" };
/** Sparse: only nights with at least one room booked. */
export type OccupancyByDate = Record<string, NightOccupancy>;

type Stay = Pick<PortalBooking, "check_in" | "check_out" | "rooms_count" | "status" | "is_backup_booking" | "payment_status">;

export function occupancyByDate(bookings: Stay[], totalRooms: number): OccupancyByDate {
  const result: OccupancyByDate = {};
  for (const b of bookings) {
    if (b.is_backup_booking || b.payment_status === "pending") continue;
    const rooms = b.status === "blocked" ? totalRooms : Math.max(1, b.rooms_count ?? 1);
    for (const night of eachNight(b.check_in, b.check_out)) {
      const booked = (result[night]?.booked_rooms ?? 0) + rooms;
      result[night] = { booked_rooms: booked, status: booked >= totalRooms ? "booked" : "partial" };
    }
  }
  return result;
}
