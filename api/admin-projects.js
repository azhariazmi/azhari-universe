
const crypto = require("crypto");

const COOKIE = "azhari_admin_session";
const REPO = "azhariazmi/azhari-universe";
const FILE = "data/projects.json";

function authenticated(req) {
  const secret = process.env.SESSION_SECRET;

  if (!secret) return false;

  const cookies = (req.headers.cookie || "").split(";");

  const item = cookies
    .map(v => v.trim())
    .find(v => v.startsWith(COOKIE + "="));

  if (!item) return false;

  try {
    const token = item.substring(COOKIE.length + 1);
    const [data, signature] = token.split(".");

    if (!data || !signature) return false;

    const expected = crypto
      .createHmac("sha256", secret)
      .update(data)
      .digest();

    const actual = Buffer.from(signature, "base64url");

    if (
      actual.length !== expected.length ||
      !crypto.timingSafeEqual(actual, expected)
    ) return false;

    const session = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8")
    );

    return session.admin === true &&
      typeof session.exp === "number" &&
      session.exp > Date.now();

  } catch {
    return false;
  }
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");

    return res.status(405).json({
      success: false,
      message: "Method not allowed."
    });
  }

  if (!authenticated(req)) {
    return res.status(401).json({
      success: false,
      message: "Administrator login required."
    });
  }

  try {
    const response = await fetch(
      `https://api.github.com/repos/${REPO}/contents/${FILE}`,
      {
        headers: {
          Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28"
        }
      }
    );

    if (!response.ok) {
      throw new Error("GitHub API error: " + response.status);
    }

    const file = await response.json();

    const projects = JSON.parse(
      Buffer.from(file.content, "base64").toString("utf8")
    );

    if (!Array.isArray(projects)) {
      throw new Error("Invalid project database.");
    }

    return res.status(200).json({
      success: true,
      total: projects.length,
      published: projects.filter(p => p.published).length,
      unpublished: projects.filter(p => !p.published).length,
      projects
    });

  } catch (error) {
    console.error("Admin projects error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve admin projects."
    });
  }
};
