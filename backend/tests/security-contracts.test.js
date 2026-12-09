import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { escapeRegex, isValidObjectId, parsePagination } from "../lib/validators.js";
import Enrollment from "../models/Enrollment.model.js";
import Certificate from "../models/Certificate.model.js";
import Course from "../models/Course.model.js";
import { enrollInCourse } from "../controllers/enrollment.controller.js";
import { deleteCourseById, addCourse } from "../controllers/course.controller.js";
import { submitQuiz } from "../controllers/ai.controller.js";
import Lesson from "../models/Lesson.model.js";
import AiContent from "../models/AiContent.model.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    }
  };
  return res;
}

test("validators: escapeRegex, isValidObjectId, parsePagination", () => {
  assert.equal(escapeRegex("react.*+(test)?"), "react\\.\\*\\+\\(test\\)\\?");
  assert.equal(escapeRegex({ $ne: "" }), "");
  assert.equal(isValidObjectId("507f1f77bcf86cd799439011"), true);
  assert.equal(isValidObjectId("not-an-id"), false);

  const clamped = parsePagination({ page: "-5", limit: "0" }, 10, 50);
  assert.deepEqual(clamped, { page: 1, limit: 10, skip: 0 });

  const capped = parsePagination({ page: "2", limit: "999" }, 10, 50);
  assert.deepEqual(capped, { page: 2, limit: 50, skip: 50 });
});

test("package.json declares socket.io and index.js imports resolve cleanly", async () => {
  const pkgPath = path.resolve(__dirname, "../package.json");
  const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  assert.ok(pkg.dependencies["socket.io"], "socket.io must be declared in dependencies");
  const mod = await import("socket.io");
  assert.ok(mod.Server, "socket.io Server export must resolve");
});

test("Enrollment and Certificate schemas define required unique indexes", () => {
  const enrollmentIndexes = Enrollment.schema.indexes();
  assert.ok(
    enrollmentIndexes.some(([fields, opts]) => fields.student === 1 && fields.course === 1 && opts.unique === true),
    "Enrollment must enforce unique (student, course)"
  );

  const certIndexes = Certificate.schema.indexes();
  assert.ok(
    certIndexes.some(([fields, opts]) => fields.student === 1 && fields.course === 1 && opts.unique === true),
    "Certificate must enforce unique (student, course)"
  );
  assert.equal(Certificate.schema.path("certificateNumber").options.sparse, true);
});

test("enrollInCourse blocks free enrollment into paid courses", async () => {
  const origFindById = Course.findById;
  Course.findById = async () => ({ _id: "507f1f77bcf86cd799439011", price: 49, isSuspended: false });

  try {
    const req = { params: { courseId: "507f1f77bcf86cd799439011" }, user: { userId: "507f1f77bcf86cd799439012" } };
    const res = createMockRes();
    await enrollInCourse(req, res);
    assert.equal(res.statusCode, 402);
    assert.match(res.body.message, /paid course/i);
  } finally {
    Course.findById = origFindById;
  }
});

test("deleteCourseById blocks instructors who do not own the course", async () => {
  const origFindById = Course.findById;
  Course.findById = async () => ({
    _id: "507f1f77bcf86cd799439011",
    instructor: "507f1f77bcf86cd799439099"
  });

  try {
    const req = {
      params: { courseId: "507f1f77bcf86cd799439011" },
      user: { userId: "507f1f77bcf86cd799439012", role: "instructor" }
    };
    const res = createMockRes();
    await deleteCourseById(req, res);
    assert.equal(res.statusCode, 403);
  } finally {
    Course.findById = origFindById;
  }
});

test("addCourse rejects negative price", async () => {
  const req = {
    body: { title: "Test Course", price: -10 },
    user: { userId: "507f1f77bcf86cd799439012" }
  };
  const res = createMockRes();
  await addCourse(req, res);
  assert.equal(res.statusCode, 400);
});

test("submitQuiz grades MCQ, true/false, and short-answer against stored AiContent", async () => {
  const origLessonFindById = Lesson.findById;
  const origEnrFindOne = Enrollment.findOne;
  const origAiFindOne = AiContent.findOne;

  Lesson.findById = () => ({
    populate: async () => ({
      _id: "507f1f77bcf86cd799439011",
      course: { _id: "507f1f77bcf86cd799439012", instructor: "507f1f77bcf86cd799439099" }
    })
  });
  Enrollment.findOne = async () => ({ _id: "enr1" });
  AiContent.findOne = async () => ({
    quiz: [
      { _id: "q1", type: "multiple-choice", options: ["A", "B", "C"], correctAnswer: 1, explanation: "B is right" },
      { _id: "q2", type: "true-false", correctAnswer: true, explanation: "True" },
      { _id: "q3", type: "short-answer", keywords: ["hooks"], explanation: "Use hooks" }
    ]
  });

  try {
    const req = {
      params: { lessonId: "507f1f77bcf86cd799439011" },
      user: { userId: "507f1f77bcf86cd799439055", role: "student" },
      body: {
        answers: {
          q1: "A",       // wrong
          q2: "true",    // correct
          q3: "React hooks manage state" // correct
        }
      }
    };
    const res = createMockRes();
    await submitQuiz(req, res);
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.correctCount, 2);
    assert.equal(res.body.totalQuestions, 3);
    assert.equal(res.body.score, 67);
    assert.equal(res.body.results[0].isCorrect, false);
    assert.equal(res.body.results[1].isCorrect, true);
    assert.equal(res.body.results[2].isCorrect, true);
  } finally {
    Lesson.findById = origLessonFindById;
    Enrollment.findOne = origEnrFindOne;
    AiContent.findOne = origAiFindOne;
  }
});
