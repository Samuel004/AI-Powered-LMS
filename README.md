# LearnAI — AI-Powered Learning Management System

A full-stack Learning Management System (LMS) built with the MERN stack, Socket.IO, WebRTC (`simple-peer`), Stripe, Cloudinary, and the Google Gemini API (`@google/genai`). It supports three user roles (**Student**, **Instructor**, and **Admin**) with course management, lesson progress tracking, AI-powered study tools, and live video classrooms.

---

## Features

### Full-Stack (Backend + Frontend UI)
- **Authentication & Role-Based Access Control (RBAC):**
  - Signup, login, logout, and session verification (`JWT` stored in `httpOnly` cookies + `Bearer` token support).
  - Role-gated routes and dashboards for `student`, `instructor`, and `admin`, plus account suspension checks.
- **Course, Lesson & Progress Management:**
  - Course catalog with search, category filtering, pagination, and top courses.
  - Instructor workflows to create/edit courses and add, edit, reorder, and delete lessons.
  - Student enrollment, embedded/HTML5 video playback, downloadable lesson resources, and per-lesson completion tracking (`completedLessonIds` + percentage progress).
- **AI Learning Suite (Google Gemini via `@google/genai`):**
  - **AI Notes Generator:** Generates structured markdown study notes per lesson (cached in `AiContent`).
  - **AI Quiz Generator & Grading:** Generates MCQ, True/False, and Short-Answer quizzes and grades student submissions server-side with explanations.
  - **AI Tutor Chat:** Course-aware conversational tutor using course metadata, lesson syllabus, and conversation history.
  - **AI Flashcards:** Generates interactive flip-card study sets per lesson.
- **Live Classes & Real-Time Chat:**
  - Instructors can schedule, start, end, and cancel live sessions.
  - Authenticated Socket.IO rooms with WebRTC (`simple-peer`) peer-to-peer audio/video/screen-sharing signaling and persisted real-time session chat.
- **Payments (Stripe):**
  - Free course auto-enrollment and paid course enrollment via Stripe Checkout sessions, webhook fulfillment (`checkout.session.completed`, `payment_intent.succeeded`), and session verification fallback.
- **Admin & Instructor Dashboards:**
  - Instructor course analytics, student roster, and revenue summary.
  - Admin platform stats, user suspension management, and course approval/suspension controls.

### Backend API Modules (Available via API, No Frontend UI Yet)
- **Assignments & Submissions (`/api/assignments`):** Create/update/delete assignments, student submissions with late detection, and instructor grading.
- **Certificates (`/api/certificates`):** Generate completion certificates at 100% progress, public verification by certificate number, and admin revocation.
- **Notifications (`/api/notifications`):** User notification feed, unread stats, mark read/all read, and admin broadcast.
- **Media Uploads (`/api/upload`):** Direct Cloudinary uploads via Multer for lesson videos, resources, thumbnails, and assignment/submission attachments.
- **Extended Analytics (`/api/analytics`):** Course engagement trends, period-based instructor revenue breakdowns, student learning stats, and platform metrics.

---

## Tech Stack

### Frontend (`frontend/vite-project`)
- **Framework & Build:** React 19, Vite 8, React Router DOM 6
- **Styling & UI:** Tailwind CSS, custom shadcn-style UI primitives (`class-variance-authority`, `clsx`, `tailwind-merge`), `lucide-react`
- **Forms & Validation:** `react-hook-form`, `zod`, `@hookform/resolvers`
- **Networking & Real-Time:** Axios, `socket.io-client`, `simple-peer` (WebRTC)

### Backend (`backend`)
- **Runtime & Framework:** Node.js (ESM), Express 5
- **Database:** MongoDB with Mongoose 8
- **Auth & Security:** `jsonwebtoken`, `bcryptjs`, `cookie-parser`, `cors`
- **Real-Time:** `socket.io`
- **AI & Integrations:** `@google/genai` (Google Gemini API), `stripe`, `cloudinary`, `multer`, `multer-storage-cloudinary`

---

## Project Structure

```text
AI-Powered-LMS/
├── backend/
│   ├── controllers/        # Route handlers (auth, course, lesson, enrollment, ai, live, payment, admin, etc.)
│   ├── lib/                # DB connection, JWT helper, input validators, .env.example
│   ├── middleware/         # JWT verification & role guards (isInstructor, isAdmin)
│   ├── models/             # Mongoose schemas (User, Course, Lesson, Enrollment, AiContent, LiveSession, Payment, etc.)
│   ├── routes/             # Express routers mounted under /api/*
│   ├── tests/              # Node test runner unit/contract tests
│   └── index.js            # Express app + Socket.IO server entrypoint
└── frontend/vite-project/
    ├── e2e/                # Playwright end-to-end script
    └── src/
        ├── api/            # Axios client & endpoint helpers
        ├── components/     # Navbar, ProtectedRoute, AINotesPanel, UI primitives
        ├── context/        # AuthContext provider
        └── pages/          # Student, Instructor, Admin, AI, and Live Class pages
```

---

## Environment Variables

### Backend (`backend/.env`)
Reference template: `backend/lib/.env.example`. Create `backend/.env`:

```env
PORT=3000
MONGO_URI=mongodb://127.0.0.1:27017/ai-powered-lms
JWT_SECRET=replace-with-a-long-random-secret
CLIENT_URL=http://localhost:5173
NODE_ENV=development

# Google Gemini AI
GEM_API_KEY=your_gemini_api_key
GEMINI_MODEL=gemini-2.5-flash

# Stripe
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...

# Cloudinary (required for /api/upload routes)
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret
```

### Frontend (`frontend/vite-project/.env`)
Reference template: `frontend/vite-project/.env.example`. Create `frontend/vite-project/.env`:

```env
VITE_API_URL=http://localhost:3000
VITE_WS_URL=ws://localhost:3000
```

---

## Getting Started

### Prerequisites
- Node.js 20+ and npm
- MongoDB instance (local or MongoDB Atlas)
- API keys for Google Gemini (and Stripe / Cloudinary if using payments or media uploads)

### 1. Run the Backend
```bash
cd backend
npm install
npm run dev
```
The API and Socket.IO server starts on `http://localhost:3000` (or `PORT` in `.env`).

### 2. Run the Frontend
```bash
cd frontend/vite-project
npm install
npm run dev
```
The Vite dev server starts on `http://localhost:5173`.

### 3. Stripe Webhooks (Optional for local testing)
```bash
stripe listen --forward-to localhost:3000/api/payments/webhook
```

---

## Docker (Full Stack with MongoDB)

The repository includes `docker-compose.yml`, `backend/Dockerfile`, and `frontend/vite-project/Dockerfile` (multi-stage build served by Nginx with SPA fallback).

1. Create a root `.env` file (or export variables in your shell) with your secrets:
   ```env
   JWT_SECRET=replace-with-a-long-random-secret
   GEM_API_KEY=your_gemini_api_key
   STRIPE_SECRET_KEY=sk_test_...
   STRIPE_WEBHOOK_SECRET=whsec_...
   CLOUDINARY_CLOUD_NAME=your_cloud_name
   CLOUDINARY_API_KEY=your_api_key
   CLOUDINARY_API_SECRET=your_api_secret
   ```
2. Build and start all services (`mongo`, `backend`, `frontend`):
   ```bash
   docker compose up --build
   ```
3. Open `http://localhost` (frontend) and `http://localhost:3000/health` (backend healthcheck).

---

## Scripts & Verification

### Backend (`backend/`)
- `npm start` — Start server (`node index.js`)
- `npm run dev` — Start server with `nodemon`
- `npm run check` — Syntax check core backend files
- `npm test` — Run unit/contract tests (`node --test`)

### Frontend (`frontend/vite-project/`)
- `npm run dev` — Start Vite dev server
- `npm run build` — Build production bundle
- `npm run lint` — Run ESLint
- `npm run preview` — Preview production build
- `node e2e/playwright-test.cjs` — Run Playwright flow against a running local frontend and backend

---

## API Routes Overview

| Prefix | Purpose |
| --- | --- |
| `/api/auth` | Signup, login, logout, session check |
| `/api/courses` | Course CRUD, search, categories, top/trending, enrollments, progress |
| `/api/lessons` | Fetch, update, and delete lessons |
| `/api/student` | Student dashboard, stats, recommended courses |
| `/api/instructor` | Instructor dashboard, stats, course/student analytics |
| `/api/ai` | Notes, quizzes, quiz submission, AI tutor chat, flashcards, cached AI content |
| `/api/live` | Schedule, start, join, list, end, cancel sessions, chat messages, recordings |
| `/api/payments` | Payment intents, Checkout sessions, session verify, history, Stripe webhook |
| `/api/admin` | Platform stats, user management, course approval/suspension, reports |
| `/api/certificates` | Generate, list, verify, and revoke completion certificates |
| `/api/notifications` | Notification list, stats, read markers, admin broadcast |
| `/api/assignments` | Assignment CRUD, student submissions, instructor grading |
| `/api/analytics` | Course, revenue, student learning, and platform analytics |
| `/api/upload` | Cloudinary uploads for videos, resources, thumbnails, and attachments |
