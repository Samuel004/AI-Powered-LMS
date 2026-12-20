import jwt from "jsonwebtoken";

export function getCookieOptions() {
  const isHttpsClient = (process.env.CLIENT_URL || "")
    .split(",")
    .some((url) => url.trim().startsWith("https://"));
  const secure = process.env.COOKIE_SECURE === "true" ||
    (process.env.NODE_ENV === "production" && isHttpsClient);

  return {
    httpOnly: true,
    sameSite: secure ? "none" : "lax",
    secure
  };
}

export const generateToken = (user, res) => {
  const token = jwt.sign(
    { userId: user._id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "7d" }
  );

  res.cookie("jwt", token, {
    maxAge: 7 * 24 * 60 * 60 * 1000,
    ...getCookieOptions()
  });

  return token;
};