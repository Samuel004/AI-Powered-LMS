import User from "../models/User.model.js";
import Course from "../models/Course.model.js";
import Enrollment from "../models/Enrollment.model.js";
import Payment from "../models/Payment.model.js";
import Lesson from "../models/Lesson.model.js";
import { escapeRegex, isValidObjectId, parsePagination, toObjectId } from "../lib/validators.js";

// Get admin dashboard stats
export const getDashboardStats = async (req, res) => {
  try {
    const totalUsers = await User.countDocuments();
    const totalCourses = await Course.countDocuments();
    const pendingCourses = await Course.countDocuments({ isApproved: false });
    const totalEnrollments = await Enrollment.countDocuments();
    const totalRevenue = await Payment.aggregate([
      { $match: { status: "completed" } },
      { $group: { _id: null, total: { $sum: "$amount" } } }
    ]);

    const userStats = await User.aggregate([
      {
        $group: {
          _id: "$role",
          count: { $sum: 1 }
        }
      }
    ]);

    const courseStats = await Course.aggregate([
      {
        $lookup: {
          from: "enrollments",
          localField: "_id",
          foreignField: "course",
          as: "enrollmentData"
        }
      },
      {
        $group: {
          _id: null,
          avgEnrollments: { $avg: { $size: "$enrollmentData" } },
          totalEnrollments: { $sum: { $size: "$enrollmentData" } }
        }
      }
    ]);

    const recentEnrollments = await Enrollment.find()
      .populate("student", "name email")
      .populate("course", "title")
      .sort({ enrolledAt: -1 })
      .limit(5);

    const recentUsers = await User.find()
      .select("-password")
      .sort({ createdAt: -1 })
      .limit(10);

    return res.status(200).json({
      stats: {
        totalUsers,
        totalCourses,
        pendingCourses,
        totalEnrollments,
        totalRevenue: Math.round(((totalRevenue[0]?.total || 0) / 100) * 100) / 100,
        userBreakdown: userStats,
        courseStats: courseStats[0] || {}
      },
      recentUsers,
      recentActivity: {
        recentEnrollments
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching dashboard", error: error.message });
  }
};

// Get all users with filtering
export const getAllUsers = async (req, res) => {
  try {
    const { role, search } = req.query;
    const { page, limit, skip } = parsePagination(req.query, 20, 100);
    const filter = {};

    if (typeof role === "string" && role.trim()) filter.role = role.trim();
    if (typeof search === "string" && search.trim()) {
      const safeSearch = escapeRegex(search.trim());
      filter.$or = [
        { name: { $regex: safeSearch, $options: "i" } },
        { username: { $regex: safeSearch, $options: "i" } },
        { email: { $regex: safeSearch, $options: "i" } }
      ];
    }

    const users = await User.find(filter)
      .select("-password")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await User.countDocuments(filter);

    return res.status(200).json({
      users,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching users", error: error.message });
  }
};

// Manage user (suspend/unsuspend/change role)
export const manageUser = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!isValidObjectId(userId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }
    const { action, newRole } = req.body || {};

    const user = await User.findById(userId).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    switch (action) {
      case "suspend":
        user.isSuspended = true;
        break;
      case "unsuspend":
        user.isSuspended = false;
        break;
      case "changeRole":
        if (["student", "instructor", "admin"].includes(newRole)) {
          user.role = newRole;
        } else {
          return res.status(400).json({ message: "Invalid role" });
        }
        break;
      case "delete":
        await Promise.all([
          Enrollment.deleteMany({ student: userId }),
          User.deleteOne({ _id: userId })
        ]);
        return res.status(200).json({ message: "User deleted" });
      default:
        return res.status(400).json({ message: "Invalid action" });
    }

    await user.save();
    return res.status(200).json({ message: "User updated", user });
  } catch (error) {
    return res.status(500).json({ message: "Error managing user", error: error.message });
  }
};

// Get all courses with stats
export const getAllCourses = async (req, res) => {
  try {
    const { status } = req.query;
    const { page, limit, skip } = parsePagination(req.query, 20, 100);
    const filter = {};
    if (status === "approved") filter.isApproved = true;
    else if (status === "pending") filter.isApproved = false;
    else if (status === "suspended") filter.isSuspended = true;

    const courses = await Course.find(filter)
      .populate("instructor", "name email")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const coursesWithStats = await Promise.all(
      courses.map(async (course) => {
        const [enrollmentCount, lessonCount, revenue] = await Promise.all([
          Enrollment.countDocuments({ course: course._id }),
          Lesson.countDocuments({ course: course._id }),
          Payment.aggregate([
            { $match: { course: course._id, status: "completed" } },
            { $group: { _id: null, total: { $sum: "$amount" } } }
          ])
        ]);

        return {
          ...course.toObject(),
          enrollmentCount,
          lessonCount,
          revenue: Math.round(((revenue[0]?.total || 0) / 100) * 100) / 100
        };
      })
    );

    const total = await Course.countDocuments(filter);

    return res.status(200).json({
      courses: coursesWithStats,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching courses", error: error.message });
  }
};

// Manage course (approve/reject/suspend)
export const manageCourse = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid course ID" });
    }
    const { action } = req.body || {};

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: "Course not found" });
    }

    switch (action) {
      case "approve":
        course.isApproved = true;
        break;
      case "reject":
        course.isApproved = false;
        break;
      case "suspend":
        course.isSuspended = true;
        break;
      case "unsuspend":
        course.isSuspended = false;
        break;
      default:
        return res.status(400).json({ message: "Invalid action" });
    }

    await course.save();
    return res.status(200).json({ message: "Course updated", course });
  } catch (error) {
    return res.status(500).json({ message: "Error managing course", error: error.message });
  }
};

// Verify instructor account
export const verifyInstructor = async (req, res) => {
  try {
    const { userId } = req.params;
    if (!isValidObjectId(userId)) {
      return res.status(400).json({ message: "Invalid user ID" });
    }

    const user = await User.findById(userId).select("-password");
    if (!user || user.role !== "instructor") {
      return res.status(404).json({ message: "Instructor not found" });
    }

    user.isVerified = true;
    await user.save();

    return res.status(200).json({ message: "Instructor verified", user });
  } catch (error) {
    return res.status(500).json({ message: "Error verifying instructor", error: error.message });
  }
};

// Get pending verifications
export const getPendingVerifications = async (req, res) => {
  try {
    const { type = "instructors" } = req.query;
    const { page, limit, skip } = parsePagination(req.query, 20, 100);

    let results, total;

    if (type === "courses") {
      const query = { isApproved: false };
      results = await Course.find(query)
        .populate("instructor", "name email")
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit);
      total = await Course.countDocuments(query);
    } else {
      const query = { role: "instructor", isVerified: false };
      results = await User.find(query)
        .select("-password")
        .sort({ createdAt: 1 })
        .skip(skip)
        .limit(limit);
      total = await User.countDocuments(query);
    }

    return res.status(200).json({
      pending: results,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching pending", error: error.message });
  }
};

// Get enrollment analytics
export const getEnrollmentAnalytics = async (req, res) => {
  try {
    const { courseId, instructorId } = req.query;

    const filter = {};
    if (courseId) {
      if (!isValidObjectId(courseId)) {
        return res.status(400).json({ message: "Invalid course ID" });
      }
      filter.course = toObjectId(courseId);
    } else if (instructorId) {
      if (!isValidObjectId(instructorId)) {
        return res.status(400).json({ message: "Invalid instructor ID" });
      }
      const instructorCourses = await Course.find({ instructor: instructorId }).select("_id");
      filter.course = { $in: instructorCourses.map((c) => c._id) };
    }

    const aggregation = [
      { $match: filter },
      {
        $group: {
          _id: "$course",
          totalEnrollments: { $sum: 1 },
          avgProgress: { $avg: "$progress" },
          activeStudents: {
            $sum: { $cond: [{ $gt: ["$progress", 0] }, 1, 0] }
          },
          completedStudents: {
            $sum: { $cond: [{ $eq: ["$progress", 100] }, 1, 0] }
          }
        }
      },
      {
        $lookup: {
          from: "courses",
          localField: "_id",
          foreignField: "_id",
          as: "courseInfo"
        }
      }
    ];

    const analytics = await Enrollment.aggregate(aggregation);

    return res.status(200).json({
      analytics,
      count: analytics.length
    });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching analytics", error: error.message });
  }
};

// Generate system report
export const generateReport = async (req, res) => {
  try {
    const { reportType = "summary" } = req.query;

    const report = {
      generatedAt: new Date(),
      period: "all-time"
    };

    if (reportType === "summary" || reportType === "all") {
      report.users = await User.countDocuments();
      report.courses = await Course.countDocuments();
      report.enrollments = await Enrollment.countDocuments();

      const userRoles = await User.aggregate([
        { $group: { _id: "$role", count: { $sum: 1 } } }
      ]);
      report.userBreakdown = userRoles;
    }

    if (reportType === "revenue" || reportType === "all") {
      const revenue = await Payment.aggregate([
        { $match: { status: "completed" } },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: "$amount" },
            transactions: { $sum: 1 },
            avgTransaction: { $avg: "$amount" }
          }
        }
      ]);
      report.revenue = revenue[0] || {};
    }

    if (reportType === "courses" || reportType === "all") {
      const topCourses = await Course.aggregate([
        {
          $lookup: {
            from: "enrollments",
            localField: "_id",
            foreignField: "course",
            as: "enrollments"
          }
        },
        {
          $project: {
            title: 1,
            instructor: 1,
            price: 1,
            enrollmentCount: { $size: "$enrollments" }
          }
        },
        { $sort: { enrollmentCount: -1 } },
        { $limit: 10 }
      ]);
      report.topCourses = topCourses;
    }

    return res.status(200).json(report);
  } catch (error) {
    return res.status(500).json({ message: "Error generating report", error: error.message });
  }
};
