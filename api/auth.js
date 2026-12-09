
const crypto = require("crypto");

const COOKIE_NAME = "azhari_admin_session";
const SESSION_DURATION = 8 * 60 * 60;

function sign(payload, secret) {
  const data = Buffer.from(JSON.stringify(payload)).toString("base64url");

  const signature = crypto
    .createHmac("sha256", secret)
    .update(data)
    .digest("base64url");

  return `${data}.${signature}`;
}

function verify(token, secret) {
  try {
    const [data, signature] = token.split(".");

    if (!data || !signature) return null;

    const expected = crypto
      .createHmac("sha256", secret)
      .update(data)
      .digest();

    const actual = Buffer.from(signature, "base64url");

    if (
      actual.length !== expected.length ||
      !crypto.timingSafeEqual(actual, expected)
    ) {
      return null;
    }

    const payload = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8")
    );

    if (!payload.exp || payload.exp < Date.now()) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

function getCookie(req, name) {
  const cookies = req.headers.cookie || "";

  const item = cookies
    .split(";")
    .map(value => value.trim())
    .find(value => value.startsWith(name + "="));

  return item ? item.substring(name.length + 1) : null;
}

function setCookie(res, value, maxAge) {
  res.setHeader("Set-Cookie",
    `${COOKIE_NAME}=${value}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${maxAge}`
  );
}

module.exports = (req, res) => {
  const password = process.env.ADMIN_PASSWORD;
  const secret = process.env.SESSION_SECRET;

  if (!password || !secret) {
    return res.status(500).json({
      success: false,
      message: "Authentication configuration missing."
    });
  }

  if (req.method === "POST") {
    const suppliedPassword = req.body?.password;

    if (typeof suppliedPassword !== "string") {
      return res.status(400).json({
        success: false,
        message: "Password is required."
      });
    }

    const expected = Buffer.from(password);
    const supplied = Buffer.from(suppliedPassword);

    const valid =
      expected.length === supplied.length &&
      crypto.timingSafeEqual(expected, supplied);

    if (!valid) {
      return res.status(401).json({
        success: false,
        message: "Incorrect password."
      });
    }

    const token = sign({
      admin: true,
      exp: Date.now() + SESSION_DURATION * 1000
    }, secret);

    setCookie(res, token, SESSION_DURATION);

    return res.status(200).json({
      success: true,
      message: "Login successful."
    });
  }

  if (req.method === "GET") {
    const token = getCookie(req, COOKIE_NAME);
    const session = token ? verify(token, secret) : null;

    return res.status(200).json({
      success: true,
      authenticated: !!session?.admin
    });
  }

  if (req.method === "DELETE") {
    setCookie(res, "", 0);

    return res.status(200).json({
      success: true,
      message: "Logged out."
    });
  }

  res.setHeader("Allow", "GET, POST, DELETE");

  return res.status(405).json({
    success: false,
    message: "Method not allowed."
  });
};
