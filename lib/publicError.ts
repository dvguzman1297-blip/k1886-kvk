export const GENERIC_ERROR = "Something went wrong. Try again, or tell your admin if it keeps happening.";

/**
 * What a visitor may see of a database error. The rules in schema.sql raise plain messages
 * (code P0001) meant to be read; anything else can name tables and constraints, so it is
 * only logged on the server.
 */
export function publicError(error: { message: string; code?: string }): string {
  if (error.code === "P0001") return error.message;
  console.error("Database error:", error.code ?? "", error.message);
  return GENERIC_ERROR;
}
