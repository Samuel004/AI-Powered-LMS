import express from "express";
import multer from "multer";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import cloudinary from "cloudinary";
import { protectRoute, isInstructor } from "../middleware/auth.middleware.js";
import {
  uploadLessonVideo,
  uploadLessonResource,
  uploadCourseThumbnail,
  uploadAssignmentAttachment,
  uploadSubmissionFile,
  deleteFile,
  getUploadInfo
} from "../controllers/upload.controller.js";
import dotenv from "dotenv";

dotenv.config();

cloudinary.v2.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET
});

const router = express.Router();

const videoStorage = new CloudinaryStorage({
  cloudinary: cloudinary.v2,
  params: {
    folder: "lms/videos",
    resource_type: "video"
  }
});

const resourceStorage = new CloudinaryStorage({
  cloudinary: cloudinary.v2,
  params: {
    folder: "lms/resources",
    resource_type: "auto"
  }
});

const imageStorage = new CloudinaryStorage({
  cloudinary: cloudinary.v2,
  params: {
    folder: "lms/images",
    resource_type: "image"
  }
});

const fileStorage = new CloudinaryStorage({
  cloudinary: cloudinary.v2,
  params: {
    folder: "lms/files",
    resource_type: "auto"
  }
});

const makeFilter = (allowedPrefixes) => (req, file, cb) => {
  if (allowedPrefixes.some((prefix) => file.mimetype.startsWith(prefix) || file.mimetype === prefix)) {
    return cb(null, true);
  }
  return cb(new Error(`Unsupported file type: ${file.mimetype}`), false);
};

const uploadVideo = multer({
  storage: videoStorage,
  limits: { fileSize: 100 * 1024 * 1024 },
  fileFilter: makeFilter(["video/"])
});
const uploadResource = multer({
  storage: resourceStorage,
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: makeFilter(["application/pdf", "application/msword", "application/vnd.", "text/", "image/"])
});
const uploadImage = multer({
  storage: imageStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: makeFilter(["image/"])
});
const uploadFile = multer({
  storage: fileStorage,
  limits: { fileSize: 50 * 1024 * 1024 }
});

// Upload lesson video
router.post(
  "/lesson/:lessonId/video",
  protectRoute,
  isInstructor,
  uploadVideo.single("video"),
  uploadLessonVideo
);

// Upload lesson resources (PDF, documents)
router.post(
  "/lesson/:lessonId/resource",
  protectRoute,
  isInstructor,
  uploadResource.single("resource"),
  uploadLessonResource
);

// Upload course thumbnail
router.post(
  "/course/:courseId/thumbnail",
  protectRoute,
  isInstructor,
  uploadImage.single("thumbnail"),
  uploadCourseThumbnail
);

// Upload assignment attachments
router.post(
  "/assignment/:assignmentId/attachment",
  protectRoute,
  isInstructor,
  uploadFile.array("attachments", 5),
  uploadAssignmentAttachment
);

// Upload submission files
router.post(
  "/submission/:submissionId/file",
  protectRoute,
  uploadFile.array("files", 5),
  uploadSubmissionFile
);

// Delete file (instructor/admin)
router.delete(
  "/:publicId",
  protectRoute,
  isInstructor,
  deleteFile
);

// Get upload info
router.get("/info", getUploadInfo);

export default router;
