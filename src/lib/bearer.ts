// Reads the sign-in token from an Authorization header; null when it is missing or not shaped like one.
export function bearerToken(header: string | null | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(header.trim());
  const token = match?.[1];
  if (!token || token.split(".").length !== 3) return null;
  return token;
}
