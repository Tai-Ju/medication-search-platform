const jwt = require("jsonwebtoken");

function readToken(req) {
  const header = String(req.headers.authorization || "");
  if (!header.startsWith("Bearer ")) return "";
  return header.slice("Bearer ".length).trim();
}

function jwtSecret() {
  const secret = String(process.env.JWT_SECRET || "");
  if (!secret || secret === "change-this-secret" || secret === "local-search-system-secret") {
    throw new Error("請在 backend\\.env 設定一組自己的 JWT_SECRET");
  }
  return secret;
}

function verifyToken(token) {
  return jwt.verify(token, jwtSecret());
}

function optionalAuth(req, _res, next) {
  const token = readToken(req);
  if (!token) return next();

  try {
    req.user = verifyToken(token);
  } catch (_error) {
    req.user = null;
  }
  next();
}

function requireAuth(req, res, next) {
  const token = readToken(req);
  if (!token) {
    return res.status(401).json({ message: "請先登入" });
  }

  try {
    req.user = verifyToken(token);
    return next();
  } catch (_error) {
    return res.status(401).json({ message: "登入已過期，請重新登入" });
  }
}

function signUser(user) {
  return jwt.sign(
    {
      id: String(user._id),
      username: user.username,
      role: user.role,
    },
    jwtSecret(),
    { expiresIn: process.env.JWT_EXPIRES_IN || "7d" }
  );
}

module.exports = {
  optionalAuth,
  requireAuth,
  signUser,
};
