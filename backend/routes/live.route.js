import express from "express";
import { protectRoute, isInstructor } from "../middleware/auth.middleware.js";
import {
  scheduleClass,
  startClass,
  joinClass,
  getActiveSessions,
  getAllVisibleSessions,
  getSessionDetails,
  addMessage,
  endClass,
  getSessionHistory,
  getUpcomingClasses,
  recordSession,
  cancelSession
} from "../controllers/live.controller.js";

const router = express.Router();

// Get all active/upcoming sessions visible to current user (student or instructor)
router.get("/active", protectRoute, getAllVisibleSessions);

// Get instructor's upcoming classes
router.get("/instructor/upcoming", protectRoute, isInstructor, getUpcomingClasses);

// Schedule a new class (instructor only)
router.post("/:courseId/schedule", protectRoute, isInstructor, scheduleClass);

// Start a class (instructor only)
router.put("/:sessionId/start", protectRoute, isInstructor, startClass);

// Join a class (authenticated users)
router.post("/:sessionId/join", protectRoute, joinClass);

// Get active sessions for a course
router.get("/:courseId/active", protectRoute, getActiveSessions);

// Get session details
router.get("/:sessionId/details", protectRoute, getSessionDetails);

// Add message to session chat
router.post("/:sessionId/message", protectRoute, addMessage);

// End a class (instructor only)
router.put("/:sessionId/end", protectRoute, isInstructor, endClass);

// Get session history for a course
router.get("/:courseId/history", protectRoute, getSessionHistory);

// Save recording (optional)
router.post("/:sessionId/recording", protectRoute, isInstructor, recordSession);

// Cancel a class (instructor only)
router.put("/:sessionId/cancel", protectRoute, isInstructor, cancelSession);
router.delete("/:sessionId", protectRoute, isInstructor, cancelSession);

export default router;
