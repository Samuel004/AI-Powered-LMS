import Enrollment from "../models/Enrollment.model.js";
import Lesson from "../models/Lesson.model.js";
import Course from "../models/Course.model.js";

// Get student dashboard with all enrolled courses and progress
export const getStudentDashboard = async (req, res) => {
  try {
    const studentId = req.user.userId;

    const enrollments = await Enrollment.find({ student: studentId })
      .populate({
        path: "course",
        select: "title description thumbnail category instructor createdAt",
        populate: { path: "instructor", select: "name email" }
      })
      .sort({ enrolledAt: -1 });

    const validEnrollments = (enrollments || []).filter((e) => e.course);

    if (validEnrollments.length === 0) {
      return res.status(200).json({
        enrolledCourses: [],
        completedCourses: [],
        stats: {
          totalEnrolled: 0,
          totalCompleted: 0,
          avgProgress: 0
        }
      });
    }

    const enrichedCourses = await Promise.all(
      validEnrollments.map(async (enrollment) => {
        const totalLessons = await Lesson.countDocuments({ course: enrollment.course._id });

        return {
          enrollmentId: enrollment._id,
          _id: enrollment.course._id,
          courseId: enrollment.course._id,
          title: enrollment.course.title,
          courseName: enrollment.course.title,
          description: enrollment.course.description,
          thumbnail: enrollment.course.thumbnail,
          category: enrollment.course.category,
          instructor: enrollment.course.instructor,
          completedLessons: enrollment.completedLessons || 0,
          totalLessons,
          progress: enrollment.progress || 0,
          enrolledAt: enrollment.enrolledAt,
          completedAt: enrollment.progress === 100 ? enrollment.updatedAt : null,
          isComplete: enrollment.progress === 100
        };
      })
    );

    const enrolledCourses = enrichedCourses.filter((course) => course.progress < 100);
    const completedCourses = enrichedCourses.filter((course) => course.progress === 100);

    const totalEnrolled = enrichedCourses.length;
    const totalCompleted = completedCourses.length;
    const avgProgress = totalEnrolled > 0
      ? Math.round(
          enrichedCourses.reduce((sum, course) => sum + course.progress, 0) / totalEnrolled
        )
      : 0;

    return res.status(200).json({
      enrolledCourses,
      completedCourses,
      stats: {
        totalEnrolled,
        totalCompleted,
        avgProgress,
        inProgress: totalEnrolled - totalCompleted
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch student dashboard", error: error.message });
  }
};

// Get quick stats for student (progress summary)
export const getStudentStats = async (req, res) => {
  try {
    const studentId = req.user.userId;

    const enrollments = await Enrollment.find({ student: studentId });

    if (!enrollments || enrollments.length === 0) {
      return res.status(200).json({
        totalCourses: 0,
        enrolledCourses: 0,
        completedCourses: 0,
        inProgressCourses: 0,
        overallProgress: 0,
        hoursSpent: 0
      });
    }

    const totalCourses = enrollments.length;
    const completedCourses = enrollments.filter((e) => e.progress === 100).length;
    const inProgressCourses = totalCourses - completedCourses;
    const overallProgress = Math.round(
      enrollments.reduce((sum, e) => sum + (e.progress || 0), 0) / totalCourses
    );

    let totalMinutes = 0;
    for (const enrollment of enrollments) {
      const lessonQuery = Array.isArray(enrollment.completedLessonIds) && enrollment.completedLessonIds.length > 0
        ? { _id: { $in: enrollment.completedLessonIds } }
        : { course: enrollment.course, order: { $lte: enrollment.completedLessons || 0 } };

      const completedLessons = await Lesson.find(lessonQuery);
      totalMinutes += completedLessons.reduce((sum, lesson) => sum + (lesson.duration || 0), 0);
    }

    const hoursSpent = Math.round(totalMinutes / 60);

    return res.status(200).json({
      totalCourses,
      enrolledCourses: totalCourses,
      completedCourses,
      inProgressCourses,
      overallProgress,
      hoursSpent
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch student stats", error: error.message });
  }
};

// Get recommended courses (courses similar to ones student is taking)
export const getRecommendedCourses = async (req, res) => {
  try {
    const studentId = req.user.userId;
    const limitNum = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 5));

    const studentEnrollments = await Enrollment.find({ student: studentId }).populate("course");
    const validEnrollments = studentEnrollments.filter((e) => e.course);
    const enrolledCourseIds = validEnrollments.map((e) => e.course._id);
    const enrolledCategories = [...new Set(validEnrollments.map((e) => e.course.category).filter(Boolean))];

    const filter = {
      _id: { $nin: enrolledCourseIds },
      isSuspended: { $ne: true }
    };
    if (enrolledCategories.length > 0) {
      filter.category = { $in: enrolledCategories };
    }

    const recommended = await Course.find(filter)
      .populate("instructor", "name email")
      .sort({ createdAt: -1 })
      .limit(limitNum)
      .lean();

    return res.status(200).json({ recommended });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch recommended courses", error: error.message });
  }
};
