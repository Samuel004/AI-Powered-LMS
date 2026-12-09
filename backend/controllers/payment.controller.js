import Stripe from "stripe";
import Payment from "../models/Payment.model.js";
import Course from "../models/Course.model.js";
import Enrollment from "../models/Enrollment.model.js";
import User from "../models/User.model.js";
import dotenv from "dotenv";
import { isValidObjectId, parsePagination } from "../lib/validators.js";

dotenv.config();

const stripe = process.env.STRIPE_SECRET_KEY ? new Stripe(process.env.STRIPE_SECRET_KEY) : null;

async function ensureEnrollmentForUser(userId, courseId) {
  const existing = await Enrollment.findOne({ student: userId, course: courseId });
  if (existing) return existing;
  try {
    return await Enrollment.create({
      student: userId,
      course: courseId,
      progress: 0,
      completedLessons: 0,
      completedLessonIds: [],
      enrolledAt: new Date()
    });
  } catch (err) {
    if (err?.code === 11000) {
      return Enrollment.findOne({ student: userId, course: courseId });
    }
    throw err;
  }
}

// Create a payment intent for course enrollment
export const createPaymentIntent = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid course ID" });
    }
    const userId = req.user.userId;

    const [course, user] = await Promise.all([
      Course.findById(courseId),
      User.findById(userId).select("role")
    ]);
    if (!course) {
      return res.status(404).json({ message: "Course not found" });
    }
    if (course.isSuspended) {
      return res.status(403).json({ message: "Course is currently suspended" });
    }
    if (!user || user.role !== "student") {
      return res.status(403).json({ message: "Only students can enroll in courses" });
    }

    const existing = await Enrollment.findOne({ student: userId, course: courseId });
    if (existing) {
      return res.status(400).json({ message: "Already enrolled in this course" });
    }

    // Free course - auto enroll
    if (course.price === 0 || !course.price) {
      const enrollment = await ensureEnrollmentForUser(userId, courseId);
      return res.status(201).json({
        message: "Enrolled successfully (free course)",
        type: "free",
        enrollment
      });
    }

    if (!stripe) {
      return res.status(503).json({ message: "Payment service is not configured" });
    }

    const amountInCents = Math.round(Number(course.price) * 100);
    if (!Number.isInteger(amountInCents) || amountInCents < 50) {
      return res.status(400).json({ message: "Invalid course price" });
    }

    const paymentIntent = await stripe.paymentIntents.create({
      amount: amountInCents,
      currency: "usd",
      metadata: {
        courseId: courseId.toString(),
        userId: userId.toString(),
        courseName: course.title
      }
    });

    await Payment.create({
      user: userId,
      course: courseId,
      amount: amountInCents,
      currency: "usd",
      stripePaymentIntentId: paymentIntent.id,
      status: "pending"
    });

    return res.status(200).json({
      message: "Payment intent created",
      type: "paid",
      clientSecret: paymentIntent.client_secret,
      paymentIntentId: paymentIntent.id,
      amount: course.price,
      amountInCents,
      amountInDollars: (amountInCents / 100).toFixed(2),
      courseName: course.title
    });
  } catch (error) {
    return res.status(500).json({ message: "Error creating payment intent", error: error.message });
  }
};

// Confirm payment and create enrollment
export const confirmPayment = async (req, res) => {
  try {
    const { courseId } = req.params;
    const { paymentIntentId } = req.body || {};
    const userId = req.user.userId;

    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid course ID" });
    }
    if (typeof paymentIntentId !== "string" || !paymentIntentId.trim()) {
      return res.status(400).json({ message: "paymentIntentId is required" });
    }
    if (!stripe) {
      return res.status(503).json({ message: "Payment service is not configured" });
    }

    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId.trim());
    if (paymentIntent.status !== "succeeded") {
      return res.status(400).json({ message: "Payment not successful" });
    }

    if (
      paymentIntent.metadata?.userId !== userId.toString() ||
      paymentIntent.metadata?.courseId !== courseId.toString()
    ) {
      return res.status(403).json({ message: "Payment does not match user or course" });
    }

    const course = await Course.findById(courseId);
    if (!course) {
      return res.status(404).json({ message: "Course not found" });
    }

    const expectedCents = Math.round(Number(course.price) * 100);
    if (paymentIntent.amount_received < expectedCents && paymentIntent.amount < expectedCents) {
      return res.status(400).json({ message: "Payment amount does not match course price" });
    }

    const existingPayment = await Payment.findOne({ stripePaymentIntentId: paymentIntent.id });
    if (existingPayment && existingPayment.status === "completed" && existingPayment.enrollment) {
      const existingEnrollment = await Enrollment.findById(existingPayment.enrollment);
      if (existingEnrollment) {
        return res.status(200).json({
          message: "Payment already confirmed",
          enrollment: existingEnrollment,
          enrollmentId: existingEnrollment._id
        });
      }
    }

    const enrollment = await ensureEnrollmentForUser(userId, courseId);

    await Payment.updateOne(
      { stripePaymentIntentId: paymentIntent.id },
      {
        status: "completed",
        enrollment: enrollment._id,
        completedAt: new Date()
      }
    );

    return res.status(201).json({
      message: "Payment confirmed and enrolled successfully",
      enrollment,
      enrollmentId: enrollment._id
    });
  } catch (error) {
    return res.status(500).json({ message: "Error confirming payment", error: error.message });
  }
};

// Get user's payment history
export const getPaymentHistory = async (req, res) => {
  try {
    const userId = req.user.userId;
    const { page, limit, skip } = parsePagination(req.query, 10, 100);

    const payments = await Payment.find({ user: userId })
      .populate("course", "title price")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Payment.countDocuments({ user: userId });

    return res.status(200).json({
      payments,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching payments", error: error.message });
  }
};

// Get payment details
export const getPaymentDetails = async (req, res) => {
  try {
    const { paymentId } = req.params;
    if (!isValidObjectId(paymentId)) {
      return res.status(400).json({ message: "Invalid payment ID" });
    }
    const userId = req.user.userId;

    const payment = await Payment.findById(paymentId).populate("course", "title");
    if (!payment) {
      return res.status(404).json({ message: "Payment not found" });
    }

    if (payment.user.toString() !== userId.toString() && req.user.role !== "admin") {
      return res.status(403).json({ message: "Not authorized" });
    }

    return res.status(200).json({ payment });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching payment", error: error.message });
  }
};

// Admin: Get all payments
export const getAllPayments = async (req, res) => {
  try {
    const { status } = req.query;
    const { page, limit, skip } = parsePagination(req.query, 20, 100);
    const filter = status ? { status } : {};

    const payments = await Payment.find(filter)
      .populate("user", "name email")
      .populate("course", "title price")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Payment.countDocuments(filter);

    const stats = await Payment.aggregate([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 },
          totalAmount: { $sum: "$amount" }
        }
      }
    ]);

    return res.status(200).json({
      payments,
      stats,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit)
      }
    });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching payments", error: error.message });
  }
};

// Admin: Get revenue analytics
export const getRevenueAnalytics = async (req, res) => {
  try {
    const { period = "month" } = req.query;

    const dateFilter = new Date();
    if (period === "day") dateFilter.setDate(dateFilter.getDate() - 1);
    else if (period === "week") dateFilter.setDate(dateFilter.getDate() - 7);
    else if (period === "year") dateFilter.setFullYear(dateFilter.getFullYear() - 1);
    else dateFilter.setMonth(dateFilter.getMonth() - 1);

    const revenue = await Payment.aggregate([
      {
        $match: {
          status: "completed",
          completedAt: { $gte: dateFilter }
        }
      },
      {
        $group: {
          _id: null,
          totalRevenue: { $sum: "$amount" },
          transactionCount: { $sum: 1 },
          averageTransaction: { $avg: "$amount" }
        }
      }
    ]);

    const topCourses = await Payment.aggregate([
      {
        $match: {
          status: "completed",
          completedAt: { $gte: dateFilter }
        }
      },
      {
        $group: {
          _id: "$course",
          revenue: { $sum: "$amount" },
          students: { $sum: 1 }
        }
      },
      {
        $lookup: {
          from: "courses",
          localField: "_id",
          foreignField: "_id",
          as: "courseInfo"
        }
      },
      { $sort: { revenue: -1 } },
      { $limit: 10 }
    ]);

    return res.status(200).json({
      period,
      revenue: revenue[0] || { totalRevenue: 0, transactionCount: 0, averageTransaction: 0 },
      topCourses
    });
  } catch (error) {
    return res.status(500).json({ message: "Error fetching analytics", error: error.message });
  }
};

// Create a hosted Stripe Checkout session
export const createCheckoutSession = async (req, res) => {
  try {
    const { courseId } = req.params;
    if (!isValidObjectId(courseId)) {
      return res.status(400).json({ message: "Invalid course ID" });
    }
    const userId = req.user.userId;

    const [course, user] = await Promise.all([
      Course.findById(courseId),
      User.findById(userId).select("role")
    ]);
    if (!course) return res.status(404).json({ message: "Course not found" });
    if (course.isSuspended) return res.status(403).json({ message: "Course is currently suspended" });
    if (!user || user.role !== "student") {
      return res.status(403).json({ message: "Only students can enroll in courses" });
    }

    const existing = await Enrollment.findOne({ student: userId, course: courseId });
    if (existing) return res.status(400).json({ message: "Already enrolled in this course" });

    if (course.price === 0 || !course.price) {
      const enrollment = await ensureEnrollmentForUser(userId, courseId);
      return res.status(201).json({ type: "free", enrollment });
    }

    if (!stripe) {
      return res.status(503).json({ message: "Payment service is not configured" });
    }

    const amountInCents = Math.round(Number(course.price) * 100);
    if (!Number.isInteger(amountInCents) || amountInCents < 50) {
      return res.status(400).json({ message: "Invalid course price" });
    }

    const baseUrl = (process.env.CLIENT_URL || "http://127.0.0.1:5173").replace(/\/$/, "");
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [{
        price_data: {
          currency: "usd",
          product_data: { name: course.title, description: course.description || "Course enrollment" },
          unit_amount: amountInCents
        },
        quantity: 1
      }],
      success_url: `${baseUrl}/courses/${courseId}?checkout=success&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${baseUrl}/courses/${courseId}?checkout=cancelled`,
      metadata: { courseId: courseId.toString(), userId: userId.toString(), courseName: course.title }
    });

    await Payment.create({
      user: userId,
      course: courseId,
      amount: amountInCents,
      currency: "usd",
      paymentId: session.id,
      status: "pending"
    });

    return res.status(200).json({ type: "checkout", url: session.url, sessionId: session.id });
  } catch (error) {
    return res.status(500).json({ message: "Error creating checkout session", error: error.message });
  }
};

// Verify a hosted Stripe Checkout session on return URL (fallback when webhook is delayed/absent)
export const verifyCheckoutSession = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const userId = req.user.userId;
    if (!stripe) {
      return res.status(503).json({ message: "Payment service is not configured" });
    }
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    if (!session || session.payment_status !== "paid") {
      return res.status(400).json({ message: "Checkout session is not paid" });
    }
    if (session.metadata?.userId !== userId.toString()) {
      return res.status(403).json({ message: "Not authorized for this checkout session" });
    }

    const courseId = session.metadata?.courseId;
    const enrollment = await ensureEnrollmentForUser(userId, courseId);
    await Payment.updateOne(
      { paymentId: session.id },
      { status: "completed", enrollment: enrollment._id, completedAt: new Date() }
    );

    return res.status(200).json({ message: "Checkout verified", enrollment });
  } catch (error) {
    return res.status(500).json({ message: "Error verifying checkout session", error: error.message });
  }
};

// Webhook handler for Stripe events
export const handleStripeWebhook = async (req, res) => {
  const sig = req.headers["stripe-signature"];
  if (!stripe || !process.env.STRIPE_WEBHOOK_SECRET) {
    return res.status(503).json({ message: "Stripe webhook is not configured" });
  }
  let event;

  try {
    const rawBody = req.rawBody || req.body;
    if (!Buffer.isBuffer(rawBody)) {
      return res.status(400).json({ message: "Webhook Error: raw request body was not preserved" });
    }

    event = stripe.webhooks.constructEvent(
      rawBody,
      sig,
      process.env.STRIPE_WEBHOOK_SECRET
    );
  } catch (error) {
    return res.status(400).json({ message: `Webhook Error: ${error.message}` });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object;
        if (session.payment_status !== "paid") break;
        const courseId = session.metadata?.courseId;
        const userId = session.metadata?.userId;

        if (courseId && userId) {
          const enrollment = await ensureEnrollmentForUser(userId, courseId);
          await Payment.updateOne(
            { paymentId: session.id },
            { status: "completed", enrollment: enrollment._id, completedAt: new Date() }
          );
        }
        break;
      }

      case "payment_intent.succeeded": {
        const paymentIntent = event.data.object;
        const courseId = paymentIntent.metadata?.courseId;
        const userId = paymentIntent.metadata?.userId;
        let enrollmentId;
        if (courseId && userId) {
          const enrollment = await ensureEnrollmentForUser(userId, courseId);
          enrollmentId = enrollment._id;
        }
        await Payment.updateOne(
          { stripePaymentIntentId: paymentIntent.id },
          {
            status: "completed",
            ...(enrollmentId ? { enrollment: enrollmentId } : {}),
            completedAt: new Date()
          }
        );
        break;
      }

      case "payment_intent.payment_failed": {
        const failedPayment = event.data.object;
        await Payment.updateOne(
          { stripePaymentIntentId: failedPayment.id },
          { status: "failed" }
        );
        break;
      }

      default:
        console.log(`Unhandled event type ${event.type}`);
    }

    return res.status(200).json({ message: "Event processed" });
  } catch (error) {
    return res.status(500).json({ message: "Webhook processing error", error: error.message });
  }
};
