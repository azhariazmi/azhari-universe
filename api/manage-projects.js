
const crypto = require("crypto");

const REPO = "azhariazmi/azhari-universe";
const FILE = "data/projects.json";
const COOKIE = "azhari_admin_session";
const ORIGIN = "https://azhari-universe.vercel.app";

function getSession(req) {
  const cookies = (req.headers.cookie || "").split(";");

  const item = cookies
    .map(v => v.trim())
    .find(v => v.startsWith(COOKIE + "="));

  if (!item) return false;

  try {
    const token = item.substring(COOKIE.length + 1);
    const [data, signature] = token.split(".");
    const secret = process.env.SESSION_SECRET;

    if (!data || !signature || !secret) return false;

    const expected = crypto
      .createHmac("sha256", secret)
      .update(data)
      .digest();

    const actual = Buffer.from(signature, "base64url");

    if (
      actual.length !== expected.length ||
      !crypto.timingSafeEqual(actual, expected)
    ) return false;

    const payload = JSON.parse(
      Buffer.from(data, "base64url").toString("utf8")
    );

    return payload.admin === true &&
      typeof payload.exp === "number" &&
      payload.exp > Date.now();

  } catch {
    return false;
  }
}

function validText(value, max) {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= max;
}

function validUrl(value, optional = false) {
  if (optional && value === "") return true;

  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

function makeId(title) {
  return title
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
}

async function githubRequest(path, options = {}) {
  const response = await fetch(
    `https://api.github.com${path}`,
    {
      ...options,
      headers: {
        Authorization: `Bearer ${process.env.GITHUB_TOKEN}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json",
        ...options.headers
      }
    }
  );

  const data = await response.json();

  if (!response.ok) {
    throw new Error(
      `GitHub API error: ${response.status}`
    );
  }

  return data;
}

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    res.setHeader("Allow", "POST");
    return res.status(405).json({
      success: false,
      message: "Method not allowed."
    });
  }

  if (
    req.headers.origin !== ORIGIN ||
    req.headers.host !== "azhari-universe.vercel.app"
  ) {
    return res.status(403).json({
      success: false,
      message: "Invalid request origin."
    });
  }

  if (!getSession(req)) {
    return res.status(401).json({
      success: false,
      message: "Administrator login required."
    });
  }

  if (!process.env.GITHUB_TOKEN) {
    return res.status(500).json({
      success: false,
      message: "GitHub token is missing."
    });
  }

  try {
    const { action, project, id } = req.body || {};

    if (!["create", "update", "delete"].includes(action)) {
      return res.status(400).json({
        success: false,
        message: "Invalid action."
      });
    }

    const filePath =
      `/repos/${REPO}/contents/${FILE}`;

    const file = await githubRequest(filePath);

    const projects = JSON.parse(
      Buffer.from(file.content, "base64").toString("utf8")
    );

    if (!Array.isArray(projects)) {
      throw new Error("Invalid project database.");
    }

    if (action === "create" || action === "update") {
      if (!project || typeof project !== "object" ||
          Array.isArray(project)) {
        return res.status(400).json({
          success: false,
          message: "Invalid project data."
        });
      }

      const title = project.title;
      const url = project.url;
      const favicon = project.favicon || "";
      const category = project.category;
      const hosting = project.hosting;
      const description = project.description || "";

      if (
        !validText(title, 100) ||
        !validUrl(url) ||
        !validUrl(favicon, true) ||
        !validText(category, 60) ||
        !validText(hosting, 60) ||
        typeof description !== "string" ||
        description.length > 500 ||
        typeof project.featured !== "boolean" ||
        typeof project.published !== "boolean"
      ) {
        return res.status(400).json({
          success: false,
          message: "Please check all project fields."
        });
      }

      if (action === "create") {
        if (projects.length >= 500) {
          return res.status(400).json({
            success: false,
            message: "Project limit reached."
          });
        }

        const newId = makeId(title);

        if (!newId || projects.some(p => p.id === newId)) {
          return res.status(409).json({
            success: false,
            message: "Project ID already exists."
          });
        }

        projects.push({
          id: newId,
          title: title.trim(),
          url: url.trim(),
          favicon: favicon.trim(),
          category: category.trim(),
          hosting: hosting.trim(),
          description: description.trim(),
          featured: project.featured,
          published: project.published
        });
      }

      if (action === "update") {
        const index = projects.findIndex(p => p.id === id);

        if (index === -1) {
          return res.status(404).json({
            success: false,
            message: "Project not found."
          });
        }

        projects[index] = {
          id: projects[index].id,
          title: title.trim(),
          url: url.trim(),
          favicon: favicon.trim(),
          category: category.trim(),
          hosting: hosting.trim(),
          description: description.trim(),
          featured: project.featured,
          published: project.published
        };
      }
    }

    if (action === "delete") {
      const index = projects.findIndex(p => p.id === id);

      if (index === -1) {
        return res.status(404).json({
          success: false,
          message: "Project not found."
        });
      }

      projects.splice(index, 1);
    }

    const updated = await githubRequest(filePath, {
      method: "PUT",
      body: JSON.stringify({
        message: `Manage projects: ${action}`,
        sha: file.sha,
        content: Buffer.from(
          JSON.stringify(projects, null, 2)
        ).toString("base64")
      })
    });

    return res.status(200).json({
      success: true,
      message: `Project ${action} successful.`,
      total: projects.length,
      commit: updated.commit.sha
    });

  } catch (error) {
    console.error("Project management error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to update GitHub project database."
    });
  }
};
