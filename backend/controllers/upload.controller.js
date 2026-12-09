import cloudinary from "cloudinary";
import Lesson from "../models/Lesson.model.js";
import Course from "../models/Course.model.js";
import Assignment from "../models/Assignment.model.js";
import Submission from "../models/Submission.model.js";
import { isValidObjectId } from "../lib/validators.js";

function extractFileUrl(file) {
  return file?.path || file?.secure_url || file?.url;
}

function extractFileName(file) {
  return file?.originalname || file?.original_name || file?.filename;
}

// Upload lesson video
export const uploadLessonVideo = async (req, res) => {
  try {
    const { lessonId } = req.params;
    if (!isValidObjectId(lessonId)) {
      return res.status(400).json({ message: "Invalid lesson ID" });
    }
    const instructorId = req.user.userId;

    if (!req.file) {
      return res.status(400).json({ message: "No file provided" });
    }

    const lesson = await Lesson.findById(lessonId).populate("course");
    if (!lesson || !lesson.course) {
      return res.status(404).json({ message: "Lesson not found" });
    }

    if (lesson.course.instructor.toString() !== instructorId.toString()) {
      return res.status(403).json({ message: "Not authorized" });
    }

    const videoUrl = extractFileUrl(req.file);
    if (!videoUrl) {
      return res.status(500).json({ message: "Upload succeeded but no URL returned" });
    }

    lesson.videoUrl = videoUrl;
    await lesson.save();

    return res.status(200).json({
      message: "Video uploaded successfully",
      videoUrl,
      lesson
    });
  } catch (error) {
    return res.status(500).json({ message: "Error uploading video", error: error.message });
  }
};

// Upload lesson resources (PDF, documents, etc.)
export const uploadLessonResource = async (req, res) => {
  try {
    const { lessonId } = req.params;
    if (!isValidObjectId(lessonId)) {
      return res.status(400).json({ message: "Invalid lesson ID" });
    }
    const instructorId = req.user.userId;

    if (!req.file) {
      return res.status(400).json({ message: "No file provided" });
    }

    const lesson = await Lesson.findById(lessonId).populate("course");
    if (!lesson || !lesson.course) {
      return res.status(404).json({ message: "Lesson not found" });
    }

    if (lesson.course.instructor.toString() !== instructorId.toString()) {
      return res.status(403).json({ message: "Not authorized" });
    }

    const resourceUrl = extractFileUrl(req.file);
    const fileName = extractFileName(req.file);

    lesson.resources.push({
      url: resourceUrl,
      fileName
    });

    await lesson.save();

    return res.status(200).json({
      message: "Resource uploaded successfully",
      resourceUrl,
      fileName,
      resources: lesson.resources
    });
  } catch (error) {
    return res.status(500).json({ message: "Error uploading resource", error: error.message });
  }
};

// Upload course thumbnail
export const uploadCourseThumbnail = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid course ID" });
    }
    const instructorId = req.user.userId;

    if (!req.file) {
      return res.status(400).json({ message: "No file provided" });
    }

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: "Course not found" });
    }

    if (course.instructor.toString() !== instructorId.toString()) {
      return res.status(403).json({ message: "Not authorized" });
    }

    const thumbnailUrl = extractFileUrl(req.file);

    course.thumbnail = thumbnailUrl;
    await course.save();

    return res.status(200).json({
      message: "Thumbnail uploaded successfully",
      thumbnailUrl,
      course
    });
  } catch (error) {
    return res.status(500).json({ message: "Error uploading thumbnail", error: error.message });
  }
};

// Upload assignment attachment (instructor)
export const uploadAssignmentAttachment = async (req, res) => {
  try {
    const { assignmentId } = req.params;
    if (!isValidObjectId(assignmentId)) {
      return res.status(400).json({ message: "Invalid assignment ID" });
    }
    const instructorId = req.user.userId;

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ message: "No files provided" });
    }

    const assignment = await Assignment.findById(assignmentId);
    if (!assignment) {
      return res.status(404).json({ message: "Assignment not found" });
    }
    if (assignment.instructor.toString() !== instructorId.toString()) {
      return res.status(403).json({ message: "Not authorized" });
    }

    const attachmentUrls = req.files.map((file) => ({
      url: extractFileUrl(file),
      fileName: extractFileName(file),
      uploadedAt: new Date()
    }));

    assignment.attachments.push(...attachmentUrls.map((a) => a.url).filter(Boolean));
    await assignment.save();

    return res.status(200).json({
      message: "Attachments uploaded successfully",
      attachments: attachmentUrls,
      count: attachmentUrls.length
    });
  } catch (error) {
    return res.status(500).json({ message: "Error uploading attachments", error: error.message });
  }
};

// Upload student submission files
export const uploadSubmissionFile = async (req, res) => {
  try {
    const { submissionId } = req.params;
    if (!isValidObjectId(submissionId)) {
      return res.status(400).json({ message: "Invalid submission ID" });
    }
    const studentId = req.user.userId;

    if (!req.files || req.files.length === 0) {
      return res.status(400).json({ message: "No files provided" });
    }

    const submission = await Submission.findById(submissionId);
    if (!submission) {
      return res.status(404).json({ message: "Submission not found" });
    }
    if (submission.student.toString() !== studentId.toString()) {
      return res.status(403).json({ message: "Not authorized" });
    }

    const submissionFiles = req.files.map((file) => ({
      url: extractFileUrl(file),
      fileName: extractFileName(file),
      uploadedAt: new Date()
    }));

    submission.attachments.push(...submissionFiles.map((f) => f.url).filter(Boolean));
    await submission.save();

    return res.status(200).json({
      message: "Submission files uploaded successfully",
      files: submissionFiles,
      count: submissionFiles.length
    });
  } catch (error) {
    return res.status(500).json({ message: "Error uploading files", error: error.message });
  }
};

// Delete file from Cloudinary
export const deleteFile = async (req, res) => {
  try {
    const { publicId } = req.params;

    if (!publicId) {
      return res.status(400).json({ message: "Public ID required" });
    }

    const decodedId = decodeURIComponent(publicId);
    const result = await cloudinary.v2.uploader.destroy(decodedId);

    return res.status(200).json({
      message: "File deleted",
      publicId: decodedId,
      result
    });
  } catch (error) {
    return res.status(500).json({ message: "Error deleting file", error: error.message });
  }
};

// Get upload status/info
export const getUploadInfo = async (req, res) => {
  try {
    return res.status(200).json({
      status: "ready",
      cloudinary: {
        maxFileSize: "100MB",
        supportedFormats: ["video/mp4", "application/pdf", "image/jpeg", "image/png"],
        uploadEndpoint: "/api/upload"
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching info", error: error.message });
  }
};
