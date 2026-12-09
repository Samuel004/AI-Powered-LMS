import api from './client';

// Auth endpoints
export const register = (data) => api.post('/api/auth/signup', data);
export const login = (data) => api.post('/api/auth/login', data);
export const logout = () => api.post('/api/auth/logout');
export const checkAuth = () => api.get('/api/auth/check');

// Courses endpoints
export const getCourses = (page = 1, limit = 10, search = '', category = '') =>
  api.get('/api/courses', { params: { page, limit, search, category } });

export const getCourseById = (id) => api.get(`/api/courses/${id}`);

export const searchCourses = (query) => api.get('/api/courses/search', { params: { q: query } });

export const getCourseCategories = () => api.get('/api/courses/categories');

export const getTopCourses = () => api.get('/api/courses/top');

// Enrollment endpoints
export const enrollCourse = (courseId) => api.post(`/api/courses/${courseId}/enroll`);

export const getEnrolledCourses = () => api.get('/api/courses/enrollments/me');

// Lessons endpoints
export const getLessonsByCourse = (courseId) => api.get(`/api/courses/${courseId}/lessons`);

export const getLessonById = (lessonId) => api.get(`/api/lessons/${lessonId}`);

// Progress endpoints
export const markLessonComplete = (courseId, lessonId) =>
  api.post(`/api/courses/${courseId}/lessons/${lessonId}/complete`);

export const checkProgress = (courseId) => api.get(`/api/courses/${courseId}/progress`);

export const getStudentProgress = () => api.get('/api/courses/enrollments/progress/all');

// Student Dashboard
export const getStudentDashboard = () => api.get('/api/student/dashboard');

export const getStudentStats = () => api.get('/api/student/stats');

export const getStudentRecommendations = () => api.get('/api/student/recommended');

// Instructor Dashboard
export const getInstructorDashboard = () => api.get('/api/instructor/dashboard');

export const getInstructorStats = () => api.get('/api/instructor/stats');

export const getInstructorAnalytics = (courseId) =>
  api.get(`/api/instructor/course/${courseId}/analytics`);

// Admin endpoints
export const getAdminDashboardStats = () => api.get('/api/admin/dashboard/stats');
export const getAdminUsers = (params) => api.get('/api/admin/users', { params });
export const manageAdminUser = (userId, data) => api.put(`/api/admin/users/${userId}`, data);
export const getAdminCourses = (params) => api.get('/api/admin/courses', { params });
export const manageAdminCourse = (courseId, action) =>
  api.put(`/api/admin/courses/${courseId}`, { action });

// AI endpoints
export const generateNotes = (lessonId, tone = 'professional') =>
  api.post(`/api/ai/notes/${lessonId}`, { tone });

export const generateQuiz = (lessonId, numQuestions = 5, questionTypes = ['mcq', 'true-false']) =>
  api.post(`/api/ai/quiz/${lessonId}`, { numQuestions, questionTypes });

export const submitQuiz = (lessonId, answers) =>
  api.post(`/api/ai/submit-quiz`, { lessonId, answers });

export const generateFlashcards = (lessonId) =>
  api.post(`/api/ai/generate-flashcards`, { lessonId });

export const aiTutor = (courseId, message, conversationHistory = []) =>
  api.post(`/api/ai/tutor/${courseId}`, { message, conversationHistory });

export const getAiContent = (lessonId) => api.get(`/api/ai/content/${lessonId}`);

// Payments
export const createPaymentIntent = (courseId) =>
  api.post(`/api/payments/${courseId}/intent`, {});

export const confirmPayment = (courseId, paymentIntentId) =>
  api.post(`/api/payments/${courseId}/confirm`, { paymentIntentId });

export const getPaymentHistory = () => api.get('/api/payments/history');

export const createCheckoutSession = (courseId) =>
  api.post(`/api/payments/${courseId}/checkout`, {});

export const verifyCheckoutSession = (sessionId) =>
  api.get(`/api/payments/checkout/${sessionId}/verify`);
