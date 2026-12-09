import Course from "../models/Course.model.js";
import Enrollment from "../models/Enrollment.model.js";
import Lesson from "../models/Lesson.model.js";
import User from "../models/User.model.js";
import Payment from "../models/Payment.model.js";
import { isValidObjectId } from "../lib/validators.js";

// Get instructor dashboard - overview of all created courses and students
export const getInstructorDashboard = async (req, res) => {
  try {
    const instructorId = req.user.userId;

    const instructorCourses = await Course.find({ instructor: instructorId })
      .select("_id title description thumbnail category price createdAt");

    if (!instructorCourses || instructorCourses.length === 0) {
      return res.status(200).json({
        courses: [],
        stats: {
          totalCourses: 0,
          totalStudents: 0,
          averageCompletion: 0,
          totalRevenue: 0,
          topCourse: null
        },
        analyticsData: {
          courseBreakdown: [],
          studentProgress: []
        }
      });
    }

    const courseIds = instructorCourses.map((c) => c._id);

    const [enrollments, revenueAgg] = await Promise.all([
      Enrollment.find({ course: { $in: courseIds } })
        .populate({ path: "student", select: "name email" })
        .populate({ path: "course", select: "_id title" }),
      Payment.aggregate([
        { $match: { course: { $in: courseIds }, status: "completed" } },
        { $group: { _id: null, total: { $sum: "$amount" } } }
      ])
    ]);

    const validEnrollments = enrollments.filter((e) => e.course && e.student);
    const totalRevenueDollars = Math.round(((revenueAgg[0]?.total || 0) / 100) * 100) / 100;

    const courseAnalytics = await Promise.all(
      instructorCourses.map(async (course) => {
        const courseEnrollments = validEnrollments.filter(
          (e) => e.course._id.toString() === course._id.toString()
        );

        const totalLessons = await Lesson.countDocuments({ course: course._id });
        const studentCount = courseEnrollments.length;
        const completedCount = courseEnrollments.filter((e) => e.progress === 100).length;
        const avgCompletion = studentCount > 0
          ? Math.round(
              courseEnrollments.reduce((sum, e) => sum + (e.progress || 0), 0) / studentCount
            )
          : 0;

        return {
          _id: course._id,
          courseId: course._id,
          title: course.title,
          courseName: course.title,
          description: course.description,
          thumbnail: course.thumbnail,
          category: course.category,
          price: course.price || 0,
          studentCount,
          completedCount,
          averageCompletion: avgCompletion,
          totalLessons,
          createdAt: course.createdAt
        };
      })
    );

    const totalCourses = instructorCourses.length;
    const totalStudents = validEnrollments.length;
    const averageCompletion = totalStudents > 0
      ? Math.round(
          validEnrollments.reduce((sum, e) => sum + (e.progress || 0), 0) / totalStudents
        )
      : 0;
    const topCourse = courseAnalytics.length > 0
      ? courseAnalytics.reduce((top, current) =>
          current.studentCount > top.studentCount ? current : top
        )
      : null;

    const studentProgressBreakdown = [
      { label: "Not Started (0%)", count: validEnrollments.filter((e) => e.progress === 0).length },
      { label: "In Progress (1-50%)", count: validEnrollments.filter((e) => e.progress > 0 && e.progress <= 50).length },
      { label: "Advanced (51-99%)", count: validEnrollments.filter((e) => e.progress > 50 && e.progress < 100).length },
      { label: "Completed (100%)", count: validEnrollments.filter((e) => e.progress === 100).length }
    ];

    return res.status(200).json({
      courses: courseAnalytics.sort((a, b) => b.studentCount - a.studentCount),
      stats: {
        totalCourses,
        totalStudents,
        averageCompletion,
        totalRevenue: totalRevenueDollars,
        topCourse
      },
      analyticsData: {
        courseBreakdown: [...courseAnalytics].sort((a, b) => b.averageCompletion - a.averageCompletion),
        studentProgress: studentProgressBreakdown
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch instructor dashboard", error: error.message });
  }
};

// Get quick stats for instructor
export const getInstructorStats = async (req, res) => {
  try {
    const instructorId = req.user.userId;

    const courses = await Course.find({ instructor: instructorId }).select("_id");
    const courseIds = courses.map((c) => c._id);

    const [enrollments, revenueAgg] = await Promise.all([
      Enrollment.find({ course: { $in: courseIds } }),
      Payment.aggregate([
        { $match: { course: { $in: courseIds }, status: "completed" } },
        { $group: { _id: null, total: { $sum: "$amount" } } }
      ])
    ]);

    const totalCourses = courses.length;
    const totalStudents = enrollments.length;
    const activeStudents = new Set(enrollments.map((e) => e.student.toString())).size;
    const completedEnrollments = enrollments.filter((e) => e.progress === 100).length;
    const completionRate = totalStudents > 0
      ? Math.round((completedEnrollments / totalStudents) * 100)
      : 0;
    const totalRevenue = Math.round(((revenueAgg[0]?.total || 0) / 100) * 100) / 100;

    return res.status(200).json({
      totalCourses,
      totalStudents,
      activeStudents,
      completionRate,
      totalRevenue
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch instructor stats", error: error.message });
  }
};

// Get detailed course analytics
export const getCourseAnalytics = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid Course ID!!" });
    }
    const instructorId = req.user.userId;

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: "Course not found!!" });
    }
    if (course.instructor.toString() !== instructorId.toString()) {
      return res.status(403).json({ message: "Unauthorized to view this course analytics!!" });
    }

    const enrollments = await Enrollment.find({ course: courseId })
      .populate({ path: "student", select: "name email" });
    const validEnrollments = enrollments.filter((e) => e.student);

    const lessons = await Lesson.find({ course: courseId }).sort({ order: 1 });

    const totalStudents = validEnrollments.length;
    const completedStudents = validEnrollments.filter((e) => e.progress === 100).length;
    const averageProgress = totalStudents > 0
      ? Math.round(
          validEnrollments.reduce((sum, e) => sum + (e.progress || 0), 0) / totalStudents
        )
      : 0;

    const studentDetails = validEnrollments.map((enrollment) => ({
      studentId: enrollment.student._id,
      studentName: enrollment.student.name,
      studentEmail: enrollment.student.email,
      progress: enrollment.progress,
      completedLessons: enrollment.completedLessons || 0,
      totalLessons: lessons.length,
      enrolledAt: enrollment.enrolledAt,
      isComplete: enrollment.progress === 100
    }));

    const lessonAnalytics = lessons.map((lesson) => {
      const completedCount = validEnrollments.filter((e) => {
        if (Array.isArray(e.completedLessonIds) && e.completedLessonIds.length > 0) {
          return e.completedLessonIds.some((id) => id.toString() === lesson._id.toString());
        }
        return e.completedLessons && e.completedLessons >= lesson.order;
      }).length;

      return {
        lessonId: lesson._id,
        lessonName: lesson.title,
        order: lesson.order,
        duration: lesson.duration,
        studentsCompleted: completedCount,
        completionRate: totalStudents > 0
          ? Math.round((completedCount / totalStudents) * 100)
          : 0
      };
    });

    return res.status(200).json({
      courseId,
      courseName: course.title,
      totalStudents,
      completedStudents,
      averageProgress,
      completionRate: totalStudents > 0
        ? Math.round((completedStudents / totalStudents) * 100)
        : 0,
      totalLessons: lessons.length,
      studentDetails: studentDetails.sort((a, b) => b.progress - a.progress),
      lessonAnalytics
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch course analytics", error: error.message });
  }
};

// Get detailed student progress in a specific course
export const getStudentProgressInCourse = async (req, res) => {
  try {
    const { courseId, studentId } = req.params;
    if (!isValidObjectId(courseId) || !isValidObjectId(studentId)) {
      return res.status(400).json({ message: "Invalid Course or Student ID!!" });
    }
    const instructorId = req.user.userId;

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: "Course not found!!" });
    }
    if (course.instructor.toString() !== instructorId.toString()) {
      return res.status(403).json({ message: "Unauthorized!!" });
    }

    const student = await User.findById(studentId).select("name email");
    if (!student) {
      return res.status(404).json({ message: "Student not found!!" });
    }

    const enrollment = await Enrollment.findOne({ student: studentId, course: courseId });
    if (!enrollment) {
      return res.status(404).json({ message: "Student not enrolled in this course!!" });
    }

    const lessons = await Lesson.find({ course: courseId }).sort({ order: 1 });
    const completedSet = new Set((enrollment.completedLessonIds || []).map((id) => id.toString()));

    return res.status(200).json({
      studentId,
      studentName: student.name,
      studentEmail: student.email,
      courseId,
      courseName: course.title,
      progress: enrollment.progress,
      completedLessons: enrollment.completedLessons || 0,
      totalLessons: lessons.length,
      enrolledAt: enrollment.enrolledAt,
      lastActive: enrollment.updatedAt || enrollment.enrolledAt,
      isComplete: enrollment.progress === 100,
      lessonsCompleted: lessons
        .filter((lesson, index) =>
          completedSet.size > 0
            ? completedSet.has(lesson._id.toString())
            : index < (enrollment.completedLessons || 0)
        )
        .map((lesson) => ({
          lessonId: lesson._id,
          lessonName: lesson.title,
          order: lesson.order
        }))
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch student progress", error: error.message });
  }
};

// Get all students in all instructor's courses (for management)
export const getAllStudents = async (req, res) => {
  try {
    const instructorId = req.user.userId;
    const { courseId } = req.query;

    const query = {};
    if (courseId) {
      if (!isValidObjectId(courseId)) {
        return res.status(400).json({ message: "Invalid Course ID!!" });
      }
      const course = await Course.findById(courseId);
      if (!course) {
        return res.status(404).json({ message: "Course not found!!" });
      }
      if (course.instructor.toString() !== instructorId.toString()) {
        return res.status(403).json({ message: "Unauthorized to view students of this course!!" });
      }
      query.course = courseId;
    } else {
      const courses = await Course.find({ instructor: instructorId }).select("_id");
      const courseIds = courses.map((c) => c._id);
      query.course = { $in: courseIds };
    }

    const enrollments = await Enrollment.find(query)
      .populate({ path: "student", select: "name email role" })
      .populate({ path: "course", select: "_id title" })
      .sort({ enrolledAt: -1 });

    const validEnrollments = enrollments.filter((e) => e.student && e.course);
    const studentMap = new Map();

    validEnrollments.forEach((enrollment) => {
      const studentId = enrollment.student._id.toString();

      if (!studentMap.has(studentId)) {
        studentMap.set(studentId, {
          studentId: enrollment.student._id,
          studentName: enrollment.student.name,
          studentEmail: enrollment.student.email,
          totalCourses: 0,
          completedCourses: 0,
          averageProgress: 0,
          courses: []
        });
      }

      const student = studentMap.get(studentId);
      student.courses.push({
        courseId: enrollment.course._id,
        courseName: enrollment.course.title,
        progress: enrollment.progress,
        enrolledAt: enrollment.enrolledAt
      });

      student.totalCourses = student.courses.length;
      student.completedCourses = student.courses.filter((c) => c.progress === 100).length;
      student.averageProgress = Math.round(
        student.courses.reduce((sum, c) => sum + c.progress, 0) / student.courses.length
      );
    });

    const students = Array.from(studentMap.values())
      .sort((a, b) => b.averageProgress - a.averageProgress);

    return res.status(200).json({
      totalStudents: students.length,
      students
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch students", error: error.message });
  }
};
