import Course from "../models/Course.model.js";
import Lesson from "../models/Lesson.model.js";
import Enrollment from "../models/Enrollment.model.js";
import Assignment from "../models/Assignment.model.js";
import Submission from "../models/Submission.model.js";
import LiveSession from "../models/LiveSession.model.js";
import AiContent from "../models/AiContent.model.js";
import { escapeRegex, isValidObjectId, parsePagination } from "../lib/validators.js";

export const getCourse = async (req, res) => {
  try {
    const { search = "", category = "" } = req.query;
    const hasPaginationOrFilter =
      req.query.page !== undefined ||
      req.query.limit !== undefined ||
      (typeof search === "string" && search.trim() !== "") ||
      (typeof category === "string" && category.trim() !== "");

    const filter = { isSuspended: { $ne: true } };
    if (typeof search === "string" && search.trim()) {
      const safeSearch = escapeRegex(search.trim());
      filter.$or = [
        { title: { $regex: safeSearch, $options: "i" } },
        { description: { $regex: safeSearch, $options: "i" } }
      ];
    }
    if (typeof category === "string" && category.trim()) {
      filter.category = { $regex: `^${escapeRegex(category.trim())}$`, $options: "i" };
    }

    if (!hasPaginationOrFilter) {
      const courses = await Course.find(filter)
        .populate("instructor", "name email")
        .sort({ createdAt: -1 });
      return res.json(courses);
    }

    const { page, limit, skip } = parsePagination(req.query, 12, 100);
    const [courses, total] = await Promise.all([
      Course.find(filter)
        .populate("instructor", "name email")
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit),
      Course.countDocuments(filter)
    ]);

    return res.status(200).json({
      courses,
      pagination: {
        currentPage: page,
        totalPages: Math.ceil(total / limit),
        totalCourses: total,
        coursesPerPage: limit
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch Courses", error: error.message });
  }
};

export const getCourseById = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid Course ID!!" });
    }
    const course = await Course.findById(courseId).populate("instructor", "name email");
    if (!course) {
      return res.status(404).json({ message: "Course Not Found!!" });
    }

    return res.json(course);
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch Course", error: error.message });
  }
};

export const deleteCourseById = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid Course ID!!" });
    }

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: "Course Not Found!!" });
    }

    if (course.instructor.toString() !== req.user.userId && req.user.role !== "admin") {
      return res.status(403).json({ message: "Unauthorized to delete this course!!" });
    }

    await Promise.all([
      Lesson.deleteMany({ course: courseId }),
      Enrollment.deleteMany({ course: courseId }),
      Assignment.deleteMany({ course: courseId }),
      Submission.deleteMany({ course: courseId }),
      LiveSession.deleteMany({ course: courseId }),
      AiContent.deleteMany({ course: courseId }),
      Course.deleteOne({ _id: courseId })
    ]);

    return res.json({ message: "Course Deleted Successfully!!" });
  } catch (error) {
    return res.status(500).json({ message: "Failed to delete Course", error: error.message });
  }
};

export const addCourse = async (req, res) => {
  try {
    const { title, description, thumbnail, category, price = 0 } = req.body || {};
    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({ message: "Title is required!!" });
    }
    const parsedPrice = Number(price);
    if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
      return res.status(400).json({ message: "Price must be a non-negative number!!" });
    }

    const course = await Course.create({
      title: title.trim(),
      description,
      thumbnail,
      category,
      price: parsedPrice,
      instructor: req.user.userId
    });
    return res.status(201).json(course);
  } catch (error) {
    return res.status(500).json({ message: "Failed to create Course", error: error.message });
  }
};

export const updateCourseById = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid Course ID!!" });
    }

    const { title, description, thumbnail, category, price } = req.body || {};
    const course = await Course.findById(courseId);

    if (!course) {
      return res.status(404).json({ message: "Course Not Found!!" });
    }

    if (course.instructor.toString() !== req.user.userId && req.user.role !== "admin") {
      return res.status(403).json({ message: "Unauthorized to update this course!!" });
    }

    const updates = {};
    if (title !== undefined) updates.title = title;
    if (description !== undefined) updates.description = description;
    if (thumbnail !== undefined) updates.thumbnail = thumbnail;
    if (category !== undefined) updates.category = category;
    if (price !== undefined) {
      const parsedPrice = Number(price);
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        return res.status(400).json({ message: "Price must be a non-negative number!!" });
      }
      updates.price = parsedPrice;
    }

    const updatedCourse = await Course.findByIdAndUpdate(courseId, updates, {
      new: true,
      runValidators: true
    });
    return res.json(updatedCourse);
  } catch (error) {
    return res.status(500).json({ message: "Failed to update Course", error: error.message });
  }
};

// Search and filter courses
export const searchCourses = async (req, res) => {
  try {
    const {
      q = "",
      category = "",
      instructor = "",
      sortBy = "createdAt",
      sortOrder = "desc"
    } = req.query;

    const filter = { isSuspended: { $ne: true } };

    if (typeof q === "string" && q.trim()) {
      const safeQ = escapeRegex(q.trim());
      filter.$or = [
        { title: { $regex: safeQ, $options: "i" } },
        { description: { $regex: safeQ, $options: "i" } }
      ];
    }

    if (typeof category === "string" && category.trim()) {
      filter.category = { $regex: escapeRegex(category.trim()), $options: "i" };
    }

    if (typeof instructor === "string" && instructor.trim()) {
      if (!isValidObjectId(instructor.trim())) {
        return res.status(400).json({ message: "Invalid instructor ID" });
      }
      filter.instructor = instructor.trim();
    }

    const { page: pageNum, limit: limitNum, skip } = parsePagination(req.query, 10, 100);

    const sortObj = {};
    const validSortFields = ["title", "createdAt", "category", "price"];
    const sortField = validSortFields.includes(sortBy) ? sortBy : "createdAt";
    const sortDir = typeof sortOrder === "string" && sortOrder.toLowerCase() === "asc" ? 1 : -1;
    sortObj[sortField] = sortDir;

    const courses = await Course.find(filter)
      .sort(sortObj)
      .skip(skip)
      .limit(limitNum)
      .populate("instructor", "name email");

    const totalCourses = await Course.countDocuments(filter);
    const totalPages = Math.ceil(totalCourses / limitNum);

    const enrichedCourses = await Promise.all(
      courses.map(async (course) => {
        const enrollmentCount = await Enrollment.countDocuments({ course: course._id });
        const lessonCount = await Lesson.countDocuments({ course: course._id });

        return {
          _id: course._id,
          title: course.title,
          description: course.description,
          thumbnail: course.thumbnail,
          category: course.category,
          price: course.price,
          instructor: course.instructor,
          enrollmentCount,
          lessonCount,
          createdAt: course.createdAt
        };
      })
    );

    return res.status(200).json({
      data: enrichedCourses,
      pagination: {
        currentPage: pageNum,
        totalPages,
        totalCourses,
        coursesPerPage: limitNum,
        hasNextPage: pageNum < totalPages,
        hasPrevPage: pageNum > 1
      },
      filters: {
        searchQuery: q,
        category: category || "all",
        instructor: instructor || "all",
        sortBy: sortField,
        sortOrder: sortDir === 1 ? "asc" : "desc"
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to search courses", error: error.message });
  }
};

// Get available categories (for filter dropdowns)
export const getCategories = async (req, res) => {
  try {
    const categories = await Course.distinct("category", { isSuspended: { $ne: true } });
    const categoriesWithCount = await Promise.all(
      categories.filter(Boolean).map(async (cat) => {
        const count = await Course.countDocuments({ category: cat, isSuspended: { $ne: true } });
        return {
          name: cat,
          count
        };
      })
    );

    return res.status(200).json({
      categories: categoriesWithCount.sort((a, b) => b.count - a.count)
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch categories", error: error.message });
  }
};

// Get top courses (by enrollment count)
export const getTopCourses = async (req, res) => {
  try {
    const limitNum = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 5));

    const courses = await Course.find({ isSuspended: { $ne: true } })
      .populate("instructor", "name email")
      .lean();

    const enrichedCourses = await Promise.all(
      courses.map(async (course) => {
        const enrollmentCount = await Enrollment.countDocuments({ course: course._id });
        const lessonCount = await Lesson.countDocuments({ course: course._id });
        const avgProgress = await getAverageProgress(course._id);

        return {
          ...course,
          enrollmentCount,
          lessonCount,
          avgProgress
        };
      })
    );

    const topCourses = enrichedCourses
      .sort((a, b) => b.enrollmentCount - a.enrollmentCount)
      .slice(0, limitNum);

    return res.status(200).json({
      topCourses
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch top courses", error: error.message });
  }
};

// Get trending courses (by recent enrollments)
export const getTrendingCourses = async (req, res) => {
  try {
    const limitNum = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 5));
    const daysNum = Math.max(1, parseInt(req.query.days, 10) || 30);

    const cutoffDate = new Date(Date.now() - daysNum * 24 * 60 * 60 * 1000);
    const recentEnrollments = await Enrollment.find({
      enrolledAt: { $gte: cutoffDate }
    }).distinct("course");

    const trendingCourses = await Course.find({
      _id: { $in: recentEnrollments },
      isSuspended: { $ne: true }
    })
      .populate("instructor", "name email")
      .lean();

    const enriched = await Promise.all(
      trendingCourses.map(async (course) => {
        const enrollmentCount = await Enrollment.countDocuments({
          course: course._id,
          enrolledAt: { $gte: cutoffDate }
        });
        const lessonCount = await Lesson.countDocuments({ course: course._id });

        return {
          ...course,
          recentEnrollments: enrollmentCount,
          totalLessons: lessonCount
        };
      })
    );

    const sorted = enriched
      .sort((a, b) => b.recentEnrollments - a.recentEnrollments)
      .slice(0, limitNum);

    return res.status(200).json({
      trendingCourses: sorted,
      period: `Last ${daysNum} days`
    });
  } catch (error) {
    return res.status(500).json({ message: "Failed to fetch trending courses", error: error.message });
  }
};

async function getAverageProgress(courseId) {
  const enrollments = await Enrollment.find({ course: courseId });
  if (enrollments.length === 0) return 0;
  const avgProg = enrollments.reduce((sum, e) => sum + (e.progress || 0), 0) / enrollments.length;
  return Math.round(avgProg);
}