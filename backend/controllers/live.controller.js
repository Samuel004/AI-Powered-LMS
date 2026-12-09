import LiveSession from "../models/LiveSession.model.js";
import Course from "../models/Course.model.js";
import Enrollment from "../models/Enrollment.model.js";
import { isValidObjectId, parsePagination } from "../lib/validators.js";

// Schedule a live class
export const scheduleClass = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid course ID" });
    }
    const { title, description, scheduledAt, duration } = req.body || {};
    const instructorId = req.user.userId;

    const course = await Course.findById(courseId);
    if (!course || course.instructor.toString() !== instructorId.toString()) {
      return res.status(403).json({ message: "Not authorized to schedule classes for this course" });
    }

    const liveSession = new LiveSession({
      course: courseId,
      instructor: instructorId,
      title,
      description,
      scheduledAt: scheduledAt ? new Date(scheduledAt) : new Date(),
      duration,
      status: "scheduled",
      participants: [],
      messages: []
    });

    await liveSession.save();

    return res.status(201).json({
      message: "Class scheduled successfully",
      sessionId: liveSession._id,
      session: liveSession
    });
  } catch (error) {
    return res.status(500).json({ message: "Error scheduling class", error: error.message });
  }
};

// Get all active/scheduled sessions visible to current user
export const getAllVisibleSessions = async (req, res) => {
  try {
    const userId = req.user.userId;
    let courseFilter = {};

    if (req.user.role === "instructor") {
      const courses = await Course.find({ instructor: userId }).select("_id");
      courseFilter = { course: { $in: courses.map((c) => c._id) } };
    } else if (req.user.role === "student") {
      const enrollments = await Enrollment.find({ student: userId }).select("course");
      courseFilter = { course: { $in: enrollments.map((e) => e.course) } };
    }

    const sessions = await LiveSession.find({
      ...courseFilter,
      status: { $in: ["active", "scheduled"] }
    })
      .populate("course", "title")
      .populate("instructor", "name email")
      .sort({ scheduledAt: 1 });

    return res.status(200).json({ sessions, count: sessions.length });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching sessions", error: error.message });
  }
};

// Start a live class (instructor only)
export const startClass = async (req, res) => {
  try {
    const { sessionId } = req.params;
    if (!isValidObjectId(sessionId)) {
      return res.status(400).json({ message: "Invalid session ID" });
    }
    const instructorId = req.user.userId;

    const session = await LiveSession.findById(sessionId).populate("course");
    if (!session) {
      return res.status(404).json({ message: "Session not found" });
    }

    if (session.instructor.toString() !== instructorId.toString()) {
      return res.status(403).json({ message: "Not authorized" });
    }
    if (["completed", "cancelled"].includes(session.status)) {
      return res.status(400).json({ message: `Cannot start a ${session.status} session` });
    }

    session.status = "active";
    if (!session.startedAt) session.startedAt = new Date();
    await session.save();

    return res.status(200).json({
      message: "Class started",
      session
    });
  } catch (error) {
    return res.status(500).json({ message: "Error starting class", error: error.message });
  }
};

// Join a live class
export const joinClass = async (req, res) => {
  try {
    const { sessionId } = req.params;
    if (!isValidObjectId(sessionId)) {
      return res.status(400).json({ message: "Invalid session ID" });
    }
    const userId = req.user.userId;

    const session = await LiveSession.findById(sessionId).populate("course");
    if (!session || !session.course) {
      return res.status(404).json({ message: "Session not found" });
    }

    if (session.status !== "active" && session.status !== "scheduled") {
      return res.status(400).json({ message: "Class is not available to join" });
    }

    const isInstructorOwner = session.instructor.toString() === userId.toString();
    if (!isInstructorOwner) {
      const enrolled = await Enrollment.findOne({
        student: userId,
        course: session.course._id
      });
      if (!enrolled) {
        return res.status(403).json({ message: "You must be enrolled to join" });
      }
    }

    const role = isInstructorOwner ? "instructor" : "student";
    const updated = await LiveSession.findOneAndUpdate(
      { _id: sessionId, "participants.userId": { $ne: userId } },
      { $push: { participants: { userId, joinedAt: new Date(), role } } },
      { new: true }
    );

    const currentSession = updated || session;
    return res.status(200).json({
      message: "Joined class successfully",
      sessionId: currentSession._id,
      roomId: currentSession._id.toString(),
      participants: currentSession.participants
    });
  } catch (error) {
    return res.status(500).json({ message: "Error joining class", error: error.message });
  }
};

// Get active sessions for a course
export const getActiveSessions = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid course ID" });
    }

    const sessions = await LiveSession.find({
      course: courseId,
      status: { $in: ["active", "scheduled"] }
    })
      .select("_id title description scheduledAt status startedAt participants")
      .sort({ scheduledAt: -1 });

    return res.status(200).json({
      message: "Active sessions retrieved",
      sessions,
      count: sessions.length
    });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching sessions", error: error.message });
  }
};

// Get session details
export const getSessionDetails = async (req, res) => {
  try {
    const { sessionId } = req.params;
    if (!isValidObjectId(sessionId)) {
      return res.status(400).json({ message: "Invalid session ID" });
    }
    const userId = req.user.userId;

    const session = await LiveSession.findById(sessionId)
      .populate("course", "title description")
      .populate("instructor", "name email")
      .populate("participants.userId", "name role")
      .populate("messages.userId", "name");

    if (!session || !session.course) {
      return res.status(404).json({ message: "Session not found" });
    }

    const isInstructorOwner = session.instructor?._id?.toString() === userId.toString();
    if (!isInstructorOwner && req.user.role !== "admin") {
      const enrolled = await Enrollment.findOne({ student: userId, course: session.course._id });
      if (!enrolled) {
        return res.status(403).json({ message: "You must be enrolled to view this session" });
      }
    }

    return res.status(200).json({
      session,
      participantCount: session.participants.length,
      messageCount: session.messages.length
    });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching session", error: error.message });
  }
};

// Add message to live session (for chat)
export const addMessage = async (req, res) => {
  try {
    const { sessionId } = req.params;
    if (!isValidObjectId(sessionId)) {
      return res.status(400).json({ message: "Invalid session ID" });
    }
    const text = req.body?.message ?? req.body?.content;
    const userId = req.user.userId;

    if (typeof text !== "string" || text.trim() === "") {
      return res.status(400).json({ message: "Message cannot be empty" });
    }

    const session = await LiveSession.findById(sessionId);
    if (!session) {
      return res.status(404).json({ message: "Session not found" });
    }

    const isInstructorOwner = session.instructor.toString() === userId.toString();
    const isParticipant = session.participants.some((p) => p.userId?.toString() === userId.toString());
    if (!isParticipant && !isInstructorOwner) {
      return res.status(403).json({ message: "Not a participant of this session" });
    }

    const updated = await LiveSession.findByIdAndUpdate(
      sessionId,
      { $push: { messages: { userId, message: text.trim(), timestamp: new Date() } } },
      { new: true }
    );

    return res.status(201).json({
      message: "Message sent",
      totalMessages: updated.messages.length
    });
  } catch (error) {
    return res.status(500).json({ message: "Error sending message", error: error.message });
  }
};

// End/close a live class
export const endClass = async (req, res) => {
  try {
    const { sessionId } = req.params;
    if (!isValidObjectId(sessionId)) {
      return res.status(400).json({ message: "Invalid session ID" });
    }
    const instructorId = req.user.userId;

    const session = await LiveSession.findById(sessionId);
    if (!session) {
      return res.status(404).json({ message: "Session not found" });
    }

    if (session.instructor.toString() !== instructorId.toString()) {
      return res.status(403).json({ message: "Not authorized" });
    }
    if (["completed", "cancelled"].includes(session.status)) {
      return res.status(400).json({ message: `Session is already ${session.status}` });
    }

    session.status = "completed";
    session.endedAt = new Date();
    session.recordingUrl = req.body?.recordingUrl || null;

    await session.save();

    return res.status(200).json({
      message: "Class ended successfully",
      session,
      summary: {
        duration: session.startedAt ? session.endedAt - session.startedAt : 0,
        participants: session.participants.length,
        messages: session.messages.length
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Error ending class", error: error.message });
  }
};

// Get live session history for a course
export const getSessionHistory = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid course ID" });
    }
    const { page, limit, skip } = parsePagination(req.query, 10, 100);

    const sessions = await LiveSession.find({
      course: courseId,
      status: "completed"
    })
      .select("_id title description scheduledAt startedAt endedAt participants")
      .sort({ endedAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await LiveSession.countDocuments({
      course: courseId,
      status: "completed"
    });

    return res.status(200).json({
      sessions,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching history", error: error.message });
  }
};

// Get instructor's upcoming classes
export const getUpcomingClasses = async (req, res) => {
  try {
    const instructorId = req.user.userId;
    const now = new Date();

    const sessions = await LiveSession.find({
      instructor: instructorId,
      scheduledAt: { $gte: now },
      status: { $in: ["scheduled", "active"] }
    })
      .populate("course", "title")
      .populate("instructor", "name email")
      .sort({ scheduledAt: 1 });

    return res.status(200).json({
      message: "Upcoming classes",
      sessions,
      count: sessions.length
    });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching classes", error: error.message });
  }
};

// Export session recording (optional - for recording service integration)
export const recordSession = async (req, res) => {
  try {
    const { sessionId } = req.params;
    if (!isValidObjectId(sessionId)) {
      return res.status(400).json({ message: "Invalid session ID" });
    }
    const { recordingUrl } = req.body || {};

    const session = await LiveSession.findById(sessionId);
    if (!session) {
      return res.status(404).json({ message: "Session not found" });
    }
    if (session.instructor.toString() !== req.user.userId.toString()) {
      return res.status(403).json({ message: "Not authorized" });
    }

    session.recordingUrl = recordingUrl;
    await session.save();

    return res.status(200).json({
      message: "Recording saved",
      recordingUrl
    });
  } catch (error) {
    return res.status(500).json({ message: "Error saving recording", error: error.message });
  }
};

// Cancel a live class (instructor only)
export const cancelSession = async (req, res) => {
  try {
    const { sessionId } = req.params;
    if (!isValidObjectId(sessionId)) {
      return res.status(400).json({ message: "Invalid session ID" });
    }
    const instructorId = req.user.userId;
    const session = await LiveSession.findById(sessionId);
    if (!session) return res.status(404).json({ message: "Session not found" });
    if (session.instructor.toString() !== instructorId.toString()) {
      return res.status(403).json({ message: "Not authorized" });
    }
    session.status = "cancelled";
    session.endedAt = new Date();
    await session.save();
    return res.status(200).json({ message: "Session cancelled", session });
  } catch (error) {
    return res.status(500).json({ message: "Error cancelling session", error: error.message });
  }
};
