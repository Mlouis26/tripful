import { createServerFn } from "@tanstack/react-start";
import { bookingSaveSchema } from "./bookings";
import { saveBooking } from "./bookings.server";

export const saveGroupBooking = createServerFn({ method: "POST" })
  .inputValidator((d) => bookingSaveSchema.parse(d))
  .handler(({ data }) => saveBooking(data));
