import express from "express";
import { connectDB } from "./lib/db.js";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";
import cors from "cors";
import jwt from "jsonwebtoken";
import authRoutes from "./routes/auth.route.js";
import courseRoutes from "./routes/course.route.js";
import lessonRoutes from "./routes/lesson.route.js";
import studentRoutes from "./routes/student.route.js";
import instructorRoutes from "./routes/instructor.route.js";
import aiRoutes from "./routes/ai.route.js";
import liveRoutes from "./routes/live.route.js";
import paymentRoutes from "./routes/payment.route.js";
import adminRoutes from "./routes/admin.route.js";
import certificateRoutes from "./routes/certificate.route.js";
import notificationRoutes from "./routes/notification.route.js";
import assignmentRoutes from "./routes/assignment.route.js";
import analyticsRoutes from "./routes/analytics.route.js";
import uploadRoutes from "./routes/upload.route.js";
import http from "http";
import { Server } from "socket.io";
import LiveSession from "./models/LiveSession.model.js";
import Enrollment from "./models/Enrollment.model.js";
import User from "./models/User.model.js";
import { getAllowedOrigins, isValidObjectId } from "./lib/validators.js";

dotenv.config();

const app = express();
const allowedOrigins = getAllowedOrigins();

app.use(express.json({
  verify: (req, res, buf) => {
    if (req.originalUrl && req.originalUrl.startsWith("/api/payments/webhook")) {
      req.rawBody = Buffer.from(buf);
    }
  }
}));
app.use(cookieParser());

app.use(cors({
  origin: (origin, cb) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return cb(null, true);
    }
    return cb(new Error("Not allowed by CORS"));
  },
  credentials: true,
}));

const PORT = process.env.PORT || 3000;

app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok" });
});

app.use("/api/auth", authRoutes);
app.use("/api/courses", courseRoutes);
app.use("/api/lessons", lessonRoutes);
app.use("/api/student", studentRoutes);
app.use("/api/instructor", instructorRoutes);
app.use("/api/ai", aiRoutes);
app.use("/api/live", liveRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/certificates", certificateRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/assignments", assignmentRoutes);
app.use("/api/analytics", analyticsRoutes);
app.use("/api/upload", uploadRoutes);

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: allowedOrigins,
    methods: ["GET", "POST"],
    credentials: true
  }
});

function parseSocketCookieToken(cookieHeader = "") {
  const match = cookieHeader.split(";").map((c) => c.trim()).find((c) => c.startsWith("jwt="));
  return match ? decodeURIComponent(match.slice(4)) : null;
}

io.use(async (socket, next) => {
  try {
    const authToken = socket.handshake.auth?.token;
    const headerAuth = socket.handshake.headers?.authorization;
    const bearerToken = headerAuth?.startsWith("Bearer ") ? headerAuth.slice(7) : null;
    const cookieToken = parseSocketCookieToken(socket.handshake.headers?.cookie);
    const token = authToken || bearerToken || cookieToken;

    if (!token) {
      return next(new Error("Authentication required"));
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.userId).select("-password");
    if (!user || user.isSuspended) {
      return next(new Error("Unauthorized"));
    }

    socket.userId = user._id.toString();
    socket.userName = user.name;
    socket.userRole = user.role;
    return next();
  } catch (err) {
    return next(new Error("Invalid token"));
  }
});

// sessionId -> Map<userId, { name, role, sockets: Set<socketId> }>
const roomParticipants = new Map();

function leaveSocketFromSession(socket, sessionId) {
  socket.leave(sessionId);
  const roomMap = roomParticipants.get(sessionId);
  if (!roomMap) return;
  const entry = roomMap.get(socket.userId);
  if (!entry) return;
  entry.sockets.delete(socket.id);
  if (entry.sockets.size === 0) {
    roomMap.delete(socket.userId);
    socket.to(sessionId).emit("participant-left", socket.userId);
  }
  if (roomMap.size === 0) {
    roomParticipants.delete(sessionId);
  }
}

io.on("connection", (socket) => {
  socket.on("join-session", async ({ sessionId } = {}) => {
    try {
      if (!isValidObjectId(sessionId)) return;

      const session = await LiveSession.findById(sessionId);
      if (!session || !["scheduled", "active"].includes(session.status)) return;

      const isSessionInstructor = session.instructor.toString() === socket.userId;
      if (!isSessionInstructor) {
        const enrolled = await Enrollment.findOne({ student: socket.userId, course: session.course });
        if (!enrolled) return;
      }

      socket.join(sessionId);
      if (!roomParticipants.has(sessionId)) {
        roomParticipants.set(sessionId, new Map());
      }
      const roomMap = roomParticipants.get(sessionId);
      const role = isSessionInstructor ? "instructor" : "student";

      if (!roomMap.has(socket.userId)) {
        roomMap.set(socket.userId, { name: socket.userName, role, sockets: new Set() });
      }
      roomMap.get(socket.userId).sockets.add(socket.id);

      await LiveSession.updateOne(
        { _id: sessionId, "participants.userId": { $ne: socket.userId } },
        { $push: { participants: { userId: socket.userId, joinedAt: new Date(), role } } }
      );

      const activeList = Array.from(roomMap.entries()).map(([id, info]) => ({
        _id: id,
        name: info.name,
        role: info.role
      }));
      socket.emit("room-participants", activeList);
      socket.to(sessionId).emit("participant-joined", { _id: socket.userId, name: socket.userName, role });
    } catch (e) {
      console.error("Error joining session:", e.message);
    }
  });

  socket.on("webrtc-signal", ({ sessionId, to, signal } = {}) => {
    if (!to || !signal) return;
    const targetSessionId = sessionId && socket.rooms.has(sessionId)
      ? sessionId
      : Array.from(socket.rooms).find((r) => r !== socket.id);
    if (!targetSessionId) return;

    const roomMap = roomParticipants.get(targetSessionId);
    const targetEntry = roomMap?.get(to.toString());
    if (!targetEntry) return;

    targetEntry.sockets.forEach((targetSocketId) => {
      io.to(targetSocketId).emit("webrtc-signal", {
        from: socket.userId,
        signal,
        sessionId: targetSessionId
      });
    });
  });

  socket.on("send-message", async ({ sessionId, content, timestamp } = {}) => {
    try {
      if (!isValidObjectId(sessionId) || !socket.rooms.has(sessionId)) return;
      if (typeof content !== "string" || !content.trim()) return;

      const trimmed = content.trim();
      const msgTimestamp = timestamp ? new Date(timestamp) : new Date();

      const updated = await LiveSession.updateOne(
        { _id: sessionId },
        { $push: { messages: { userId: socket.userId, message: trimmed, timestamp: msgTimestamp } } }
      );
      if (updated.matchedCount === 0) return;

      io.to(sessionId).emit("message", {
        sender: socket.userId,
        senderName: socket.userName,
        content: trimmed,
        timestamp: msgTimestamp
      });
    } catch (e) {
      console.error("Failed to save message:", e.message);
    }
  });

  socket.on("leave-session", ({ sessionId } = {}) => {
    if (sessionId && socket.rooms.has(sessionId)) {
      leaveSocketFromSession(socket, sessionId);
    }
  });

  socket.on("disconnecting", () => {
    for (const roomId of socket.rooms) {
      if (roomId !== socket.id) {
        leaveSocketFromSession(socket, roomId);
      }
    }
  });
});

connectDB()
  .then(() => {
    server.listen(PORT, () => {
      console.log(`Server listening on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error("Failed to start server due to DB connection error:", err.message);
    process.exit(1);
  });

