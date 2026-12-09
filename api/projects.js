
module.exports = async (req, res) => {
  // Allow GET requests only for now
  if (req.method !== "GET") {
    return res.status(405).json({
      success: false,
      message: "Method not allowed"
    });
  }

  const token = process.env.GITHUB_TOKEN;

  if (!token) {
    return res.status(500).json({
      success: false,
      message: "GitHub token is not configured"
    });
  }

  try {
    const response = await fetch(
      "https://api.github.com/repos/azhariazmi/azhari-universe/contents/data/projects.json",
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28"
        }
      }
    );

    if (!response.ok) {
      throw new Error(`GitHub returned ${response.status}`);
    }

    const file = await response.json();

    const projects = JSON.parse(
      Buffer.from(file.content, "base64").toString("utf8")
    );

    const publishedProjects = projects.filter(
      project => project.published === true
    );

    res.setHeader(
      "Cache-Control",
      "public, s-maxage=60, stale-while-revalidate=300"
    );

    return res.status(200).json({
      success: true,
      total: publishedProjects.length,
      projects: publishedProjects
    });

  } catch (error) {
    console.error("Projects API error:", error.message);

    return res.status(500).json({
      success: false,
      message: "Unable to retrieve projects from GitHub"
    });
  }
};
