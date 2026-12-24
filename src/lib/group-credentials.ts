import { z } from "zod";

/** Browser-held group membership credentials. Only the token hash is stored by the server. */
export const groupCredentials = z.object({
  groupId: z.string().uuid(),
  memberId: z.string().uuid(),
  token: z.string().min(10).max(100),
});
export type GroupCredentials = z.infer<typeof groupCredentials>;
