import { createRemoteJWKSet, jwtVerify } from "jose";

// Better Auth publishes the public keys it signs JWTs with at this address.
// jose downloads them once and caches them, so this is not a request per call.
let jwks;

function getJWKS() {
  if (!jwks) {
    if (!process.env.CLIENT_URL) {
      throw new Error("CLIENT_URL is missing in .env, so JWTs cannot be verified.");
    }

    jwks = createRemoteJWKSet(new URL(`${process.env.CLIENT_URL}/api/auth/jwks`));
  }

  return jwks;
}

const verifyToken = async (req, res, next) => {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({
      success: false,
      message: "Unauthorized. Please provide a valid token.",
    });
  }

  const token = authHeader.split(" ")[1];

  if (!token) {
    return res.status(401).json({
      success: false,
      message: "Token is missing.",
    });
  }

  try {
    // Checks the signature against Better Auth's public key and the expiry.
    // A token that is missing, edited, signed by someone else or out of date
    // throws here, which is answered with 401 below.
    const { payload } = await jwtVerify(token, getJWKS());

    // Better Auth puts the whole user in the payload and copies the user id
    // into "sub". Both are used, so "id" is filled from whichever is present.
    req.user = {
      ...payload,
      id: payload.id ?? payload.sub,
    };

    if (!req.user.id || !req.user.role) {
      console.error("JWT is missing id or role. Claims present:", Object.keys(payload));

      return res.status(401).json({
        success: false,
        message: "Token does not identify a user.",
      });
    }

    return next();
  } catch (error) {
    console.error("JWT verification failed:", error.message);

    return res.status(401).json({
      success: false,
      message: "Invalid or expired token.",
    });
  }
};

export default verifyToken;
