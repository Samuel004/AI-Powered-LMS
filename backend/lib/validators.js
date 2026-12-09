import mongoose from "mongoose";

/**
 * Check whether a value is a valid non-empty MongoDB ObjectId string.
 */
export function isValidObjectId(id) {
  return typeof id === "string" && mongoose.Types.ObjectId.isValid(id);
}

/**
 * Convert a validated ObjectId string to a Mongoose ObjectId instance.
 */
export function toObjectId(id) {
  return new mongoose.Types.ObjectId(id);
}

/**
 * Escape special RegExp characters in user-supplied search strings to prevent ReDoS.
 */
export function escapeRegex(value) {
  if (typeof value !== "string") return "";
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Parse and clamp pagination parameters safely.
 */
export function parsePagination(query = {}, defaultLimit = 10, maxLimit = 100) {
  const page = Math.max(1, parseInt(query.page, 10) || 1);
  const rawLimit = parseInt(query.limit, 10);
  const limit = Number.isFinite(rawLimit) && rawLimit > 0
    ? Math.min(maxLimit, rawLimit)
    : defaultLimit;
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

/**
 * Build the CORS origin allowlist from CLIENT_URL plus local dev origins when not in production.
 */
export function getAllowedOrigins() {
  const configured = (process.env.CLIENT_URL || "")
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);

  if (process.env.NODE_ENV !== "production") {
    return Array.from(new Set([
      ...configured,
      "http://localhost:5173",
      "http://127.0.0.1:5173",
      "http://localhost:4173",
      "http://127.0.0.1:4173",
    ]));
  }

  return configured;
}
