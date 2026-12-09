import Course from "../models/Course.model.js";
import Enrollment from "../models/Enrollment.model.js";
import User from "../models/User.model.js";
import Lesson from "../models/Lesson.model.js";
import { isValidObjectId } from "../lib/validators.js";

export const enrollInCourse = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid Course ID!!" });
    }
    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: "Course Not Found!!" });
    }
    if (course.isSuspended) {
      return res.status(403).json({ message: "Course is currently suspended!!" });
    }
    if (Number(course.price) > 0) {
      return res.status(402).json({ message: "This is a paid course. Complete payment to enroll." });
    }

    const studentId = req.user.userId;
    const user = await User.findById(studentId).select("role");
    if (!user) {
      return res.status(404).json({ message: "User Not Found!!" });
    }
    if (user.role !== "student") {
      return res.status(403).json({ message: "Only Students can Enroll in Courses!!" });
    }

    const existingEnrollment = await Enrollment.findOne({ student: studentId, course: courseId });
    if (existingEnrollment) {
      return res.status(400).json({ message: "Already Enrolled in this Course!!" });
    }

    const enrollment = await Enrollment.create({
      student: studentId,
      course: courseId,
      progress: 0,
      completedLessons: 0,
      completedLessonIds: []
    });

    return res.status(201).json({ message: "Enrolled in Course Successfully!!", enrollment });
  } catch (error) {
    if (error?.code === 11000) {
      return res.status(400).json({ message: "Already Enrolled in this Course!!" });
    }
    return res.status(500).json({ message: "Failed to enroll in Course", error: error.message });
  }
};

export const getEnrolledCourses = async (req, res) => {
  try {
    const enrollments = await Enrollment.find({ student: req.user.userId }).populate("course");
    const validEnrollments = enrollments.filter((e) => e.course);

    const enrichedEnrollments = await Promise.all(
      validEnrollments.map(async (enrollment) => {
        const lessons = await Lesson.find({ course: enrollment.course._id })
          .select("_id title order")
          .sort({ order: 1 });
        const courseObj = enrollment.course.toObject();
        courseObj.lessons = lessons;
        return {
          ...enrollment.toObject(),
          course: courseObj,
          totalLessons: lessons.length
        };
      })
    );

    const courses = enrichedEnrollments.map((enrollment) => enrollment.course);
    return res.status(200).json({ enrollments: enrichedEnrollments, courses });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch Enrolled Courses", error: error.message });
  }
};

export const getEnrolledStudents = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid Course ID!!" });
    }

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: "Course Not Found!!" });
    }
    if (course.instructor.toString() !== req.user.userId.toString() && req.user.role !== "admin") {
      return res.status(403).json({ message: "Only Instructor can view Enrolled Students!!" });
    }

    const enrollments = await Enrollment.find({ course: courseId }).populate("student", "name email");
    const validEnrollments = enrollments.filter((e) => e.student);
    const students = validEnrollments.map((enrollment) => enrollment.student);
    return res.status(200).json({ students, enrollments: validEnrollments });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch Enrolled Students", error: error.message });
  }
};

// Mark a lesson as complete for the student
export const markLessonComplete = async (req, res) => {
  try {
    const { courseId, lessonId } = req.params;
    if (!isValidObjectId(courseId) || !isValidObjectId(lessonId)) {
      return res.status(400).json({ message: "Invalid Course or Lesson ID!!" });
    }

    const studentId = req.user.userId;

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: "Course not found!!" });
    }

    const lesson = await Lesson.findById(lessonId);
    if (!lesson) {
      return res.status(404).json({ message: "Lesson not found!!" });
    }
    if (lesson.course.toString() !== courseId) {
      return res.status(400).json({ message: "Lesson does not belong to this course!!" });
    }

    const enrollment = await Enrollment.findOne({ student: studentId, course: courseId });
    if (!enrollment) {
      return res.status(404).json({ message: "Enrollment not found! Please enroll in this course first!!" });
    }

    const totalLessons = await Lesson.countDocuments({ course: courseId });
    if (totalLessons === 0) {
      return res.status(400).json({ message: "This course has no lessons!" });
    }

    const completedIds = Array.isArray(enrollment.completedLessonIds)
      ? enrollment.completedLessonIds.map((id) => id.toString())
      : [];

    if (completedIds.includes(lessonId)) {
      const completedCount = completedIds.length;
      return res.status(200).json({
        message: "Lesson is already marked complete!",
        enrollment: {
          completedLessons: completedCount,
          completedLessonIds: completedIds,
          totalLessons,
          progress: enrollment.progress || Math.round((completedCount / totalLessons) * 100)
        }
      });
    }

    enrollment.completedLessonIds = [...completedIds, lessonId];
    enrollment.completedLessons = enrollment.completedLessonIds.length;
    enrollment.progress = Math.min(100, Math.round((enrollment.completedLessons / totalLessons) * 100));

    await enrollment.save();

    return res.status(200).json({
      message: "Lesson marked as complete!",
      enrollment: {
        completedLessons: enrollment.completedLessons,
        completedLessonIds: enrollment.completedLessonIds.map((id) => id.toString()),
        totalLessons,
        progress: enrollment.progress
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to mark lesson complete", error: error.message });
  }
};

// Get progress for a specific course enrollment
export const checkProgress = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid Course ID!!" });
    }

    const studentId = req.user.userId;

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: "Course not found!!" });
    }

    const enrollment = await Enrollment.findOne({ student: studentId, course: courseId });
    if (!enrollment) {
      return res.status(404).json({ message: "You are not enrolled in this course!!" });
    }

    const totalLessons = await Lesson.countDocuments({ course: courseId });
    const completedLessonIds = (enrollment.completedLessonIds || []).map((id) => id.toString());

    return res.status(200).json({
      courseId,
      completedLessons: enrollment.completedLessons || completedLessonIds.length || 0,
      completedLessonIds,
      totalLessons,
      progress: enrollment.progress || 0,
      isComplete: enrollment.progress === 100
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch progress", error: error.message });
  }
};

// Get progress details for all enrolled courses (dashboard)
export const getStudentProgressAll = async (req, res) => {
  try {
    const studentId = req.user.userId;

    const enrollments = await Enrollment.find({ student: studentId }).populate("course");
    const validEnrollments = enrollments.filter((e) => e.course);

    const progressData = await Promise.all(
      validEnrollments.map(async (enrollment) => {
        const totalLessons = await Lesson.countDocuments({ course: enrollment.course._id });
        return {
          courseId: enrollment.course._id,
          courseName: enrollment.course.title,
          completedLessons: enrollment.completedLessons || 0,
          totalLessons,
          progress: enrollment.progress || 0,
          enrolledAt: enrollment.enrolledAt,
          isComplete: enrollment.progress === 100
        };
      })
    );

    return res.status(200).json({ progressData });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch all progress", error: error.message });
  }
};
