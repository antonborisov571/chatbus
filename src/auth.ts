import jwt from "jsonwebtoken";

export function issueToken(username: string, secret: string): string {
  return jwt.sign({}, secret, {
    subject: username,
    algorithm: "HS256",
    expiresIn: "12h",
  });
}

export function verifyToken(token: string, secret: string): string | null {
  try {
    const payload = jwt.verify(token, secret, { algorithms: ["HS256"] });
    if (typeof payload === "string") return null;
    if (typeof payload.sub !== "string" || payload.sub.length === 0) return null;
    return payload.sub;
  } catch {
    return null;
  }
}
