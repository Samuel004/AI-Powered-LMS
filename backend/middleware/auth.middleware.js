import jwt from "jsonwebtoken";
import User from "../models/User.model.js";

export const protectRoute = async (req, res, next) => {
    const authHeader = req.headers?.authorization || req.headers?.Authorization;
    let token = null;

    if (authHeader && authHeader.startsWith("Bearer ")) {
        token = authHeader.split(" ")[1];
    } else if (req.cookies?.jwt) {
        token = req.cookies.jwt;
    }

    if (!token) {
        return res.status(401).json({ message: "No token!" });
    }

    try {
        const decoded = jwt.verify(token, process.env.JWT_SECRET);
        const user = await User.findById(decoded.userId).select("-password");
        if (!user) {
            return res.status(401).json({ message: "User no longer exists!" });
        }
        if (user.isSuspended) {
            return res.status(403).json({ message: "Account is suspended!" });
        }

        req.user = {
            userId: user._id.toString(),
            _id: user._id,
            name: user.name,
            email: user.email,
            role: user.role
        };
        next();
    } catch (err) {
        console.log("JWT Error:", err.message);
        return res.status(401).json({ message: "Invalid token!" });
    }
};

export const isInstructor = (req, res, next) => {
    if (req.user && req.user.role === "instructor") {
        return next();
    }
    return res.status(403).json({ message: "Access denied. Instructor role required." });
};

export const isAdmin = (req, res, next) => {
    if (req.user && req.user.role === "admin") {
        return next();
    }
    return res.status(403).json({ message: "Access denied. Admin role required." });
};
