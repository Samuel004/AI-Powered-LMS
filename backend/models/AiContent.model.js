import mongoose from "mongoose";

const aiContentSchema = new mongoose.Schema({
  course: { type: mongoose.Schema.Types.ObjectId, ref: "Course" },
  lesson: { type: mongoose.Schema.Types.ObjectId, ref: "Lesson", index: true },
  generatedNotes: String,
  quiz: [
    {
      _id: String,
      text: String,
      question: String,
      type: { type: String, default: "multiple-choice" },
      options: [String],
      correctAnswer: mongoose.Schema.Types.Mixed,
      answer: String,
      explanation: String,
      keywords: [String]
    }
  ],
  summary: String,
  flashCards: [
    {
      _id: String,
      question: String,
      answer: String
    }
  ],
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now }
});

const AiContent = mongoose.model("AiContent", aiContentSchema);

export default AiContent;
