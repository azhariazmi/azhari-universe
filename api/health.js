
module.exports = (req, res) => {
  res.status(200).json({
    success: true,
    message: "Azhari Universe Backend is running!",
    project: "Azhari Universe",
    version: "1.0.0",
    status: "online"
  });
};
