import { createServerFn } from "@tanstack/react-start";
import { noteConfirmSchema, noteIdSchema, noteSendSchema } from "./payment-notes";
import { cancelNote, resolveNote, sendNote } from "./payment-notes.server";

export const sendPaymentNote = createServerFn({ method: "POST" })
  .inputValidator((d) => noteSendSchema.parse(d))
  .handler(({ data }) => sendNote(data));

export const cancelPaymentNote = createServerFn({ method: "POST" })
  .inputValidator((d) => noteIdSchema.parse(d))
  .handler(({ data }) => cancelNote(data));

export const confirmPaymentNote = createServerFn({ method: "POST" })
  .inputValidator((d) => noteConfirmSchema.parse(d))
  .handler(({ data }) => resolveNote(data, true));

export const declinePaymentNote = createServerFn({ method: "POST" })
  .inputValidator((d) => noteIdSchema.parse(d))
  .handler(({ data }) => resolveNote(data, false));
