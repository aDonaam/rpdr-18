import { authRequest, signIn, unavailable, writeSessionCookie } from "../../lib/server/auth";

export const config = { api: { bodyParser: { sizeLimit: "16kb" } } };

export default async function handler(req, res) {
  if (!authRequest(req, res, "POST")) return;
  const username = typeof req.body?.username === "string" ? req.body.username.trim() : "";
  const pin = typeof req.body?.pin === "string" ? req.body.pin.trim() : "";
  if (!username || !pin) {
    return res.status(400).json({ success: false, error: "Enter your username and PIN." });
  }

  try {
    const result = await signIn(req, username, pin);
    if (result?.retry) {
      res.setHeader("Retry-After", String(result.retry));
      return res.status(429).json({ success: false, error: "Please wait before trying again.", retryAfter: result.retry });
    }
    if (!result) return res.status(401).json({ success: false, error: "Unable to sign in with those credentials." });
    writeSessionCookie(res, result.token);
    return res.status(200).json({ success: true, ...result.user });
  } catch {
    return unavailable(res);
  }
}
