import Lesson from "../models/Lesson.model.js";
import Course from "../models/Course.model.js";
import Enrollment from "../models/Enrollment.model.js";
import { isValidObjectId } from "../lib/validators.js";

// adding a lesson to a course
export const addLesson = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid Course ID!!" });
    }
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: "Course not found!!" });
    }
    if (course.instructor.toString() !== req.user.userId) {
      return res.status(403).json({ message: "You are not the instructor of this course!!" });
    }
    const { title, videoUrl, resources, duration, order } = req.body || {};
    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ message: "Lesson title is required!!" });
    }

    const lastLesson = await Lesson.findOne({ course: courseId }).sort({ order: -1 }).select("order");
    const nextOrder = Number.isFinite(Number(order)) && Number(order) > 0
      ? Number(order)
      : (lastLesson?.order || 0) + 1;

    const lesson = await Lesson.create({
      title: title.trim(),
      videoUrl,
      resources: Array.isArray(resources) ? resources : [],
      duration: duration !== undefined ? Number(duration) : undefined,
      course: courseId,
      order: nextOrder
    });
    return res.status(201).json(lesson);
  } catch (error) {
    return res.status(500).json({ message: "Failed to add Lesson", error: error.message });
  }
};

// getting a specific lesson by id
export const getLessonById = async (req, res) => {
  try {
    const { lessonId } = req.params;
    if (!isValidObjectId(lessonId)) {
      return res.status(400).json({ message: "Invalid Lesson ID!!" });
    }
    const user = req.user.userId;

    const lesson = await Lesson.findById(lessonId).populate("course");
    if (!lesson || !lesson.course) {
      return res.status(404).json({ message: "Lesson not found!!" });
    }

    const enrolled = await Enrollment.findOne({ student: user, course: lesson.course._id });
    if (!enrolled && lesson.course.instructor.toString() !== user.toString() && req.user.role !== "admin") {
      return res.status(403).json({ message: "You are not enrolled in this course!!" });
    }
    return res.status(200).json(lesson);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch Lesson!", error: error.message });
  }
};

// getting all lessons for a specific course
export const getLessonByCourseId = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid Course ID!!" });
    }
    const user = req.user.userId;

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: "Course not found!!" });
    }
    const enrolled = await Enrollment.findOne({ student: user, course: courseId });
    if (!enrolled && course.instructor.toString() !== user.toString() && req.user.role !== "admin") {
      return res.status(403).json({ message: "You are not enrolled in this course!!" });
    }

    const lessons = await Lesson.find({ course: courseId }).sort({ order: 1 });
    return res.status(200).json(lessons);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch lessons for the course!", error: error.message });
  }
};

// updating a lesson by id
export const updateLessonById = async (req, res) => {
  try {
    const { lessonId } = req.params;
    if (!isValidObjectId(lessonId)) {
      return res.status(400).json({ message: "Invalid Lesson ID!!" });
    }
    const lesson = await Lesson.findById(lessonId);
    if (!lesson) {
      return res.status(404).json({ message: "Lesson not found!" });
    }
    const course = await Course.findById(lesson.course);
    if (!course) {
      return res.status(404).json({ message: "Course not found for this lesson!!" });
    }
    if (course.instructor.toString() !== req.user.userId && req.user.role !== "admin") {
      return res.status(403).json({ message: "You are not the instructor of this course!!" });
    }

    const { title, videoUrl, resources, duration, order } = req.body || {};
    const updates = {};
    if (title !== undefined) updates.title = title;
    if (videoUrl !== undefined) updates.videoUrl = videoUrl;
    if (resources !== undefined) updates.resources = resources;
    if (duration !== undefined) updates.duration = Number(duration);
    if (order !== undefined && Number.isFinite(Number(order))) updates.order = Number(order);

    const updatedLesson = await Lesson.findByIdAndUpdate(lessonId, updates, {
      new: true,
      runValidators: true
    });

    return res.status(200).json(updatedLesson);
  } catch (error) {
    return res.status(500).json({ message: "Failed to update Lesson!", error: error.message });
  }
};

// deleting a lesson by id
export const deleteLessonById = async (req, res) => {
  try {
    const { lessonId } = req.params;
    if (!isValidObjectId(lessonId)) {
      return res.status(400).json({ message: "Invalid Lesson ID!!" });
    }
    const lesson = await Lesson.findById(lessonId);
    if (!lesson) {
      return res.status(404).json({ message: "Lesson not found!" });
    }

    const course = await Course.findById(lesson.course);
    if (!course) {
      return res.status(404).json({ message: "Course not found for this lesson!!" });
    }

    if (course.instructor.toString() !== req.user.userId && req.user.role !== "admin") {
      return res.status(403).json({ message: "You are not the instructor of this course!!" });
    }

    const courseId = lesson.course;
    await lesson.deleteOne();

    // Keep enrollments in sync after lesson deletion
    const remainingTotal = await Lesson.countDocuments({ course: courseId });
    await Enrollment.updateMany(
      { course: courseId },
      { $pull: { completedLessonIds: lesson._id } }
    );
    const affectedEnrollments = await Enrollment.find({ course: courseId });
    await Promise.all(
      affectedEnrollments.map(async (enr) => {
        if (Array.isArray(enr.completedLessonIds)) {
          enr.completedLessons = enr.completedLessonIds.length;
        } else {
          enr.completedLessons = Math.min(enr.completedLessons || 0, remainingTotal);
        }
        enr.progress = remainingTotal === 0
          ? 0
          : Math.min(100, Math.round((enr.completedLessons / remainingTotal) * 100));
        return enr.save();
      })
    );

    return res.status(200).json({ message: "Lesson deleted successfully!" });
  } catch (error) {
    return res.status(500).json({ message: "Failed to delete lesson!", error: error.message });
  }
};