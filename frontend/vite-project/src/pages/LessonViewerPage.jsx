import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { getLessonById, getLessonsByCourse, markLessonComplete, checkProgress } from '../api/endpoints';
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card';
import { Badge } from '../components/Badge';
import { Button } from '../components/Button';
import { Progress } from '../components/Progress';
import { AINotesPanel } from '../components/AINotesPanel';
import { ChevronLeft, ChevronRight, CheckCircle, Sparkles, Brain, MessageCircle, Zap } from 'lucide-react';

function getEmbedUrl(url = '') {
  const ytMatch = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  if (ytMatch) return `https://www.youtube.com/embed/${ytMatch[1]}`;
  return null;
}

export const LessonViewerPage = () => {
  const { courseId, lessonId } = useParams();
  const navigate = useNavigate();
  const [lesson, setLesson] = useState(null);
  const [lessons, setLessons] = useState([]);
  const [loading, setLoading] = useState(true);
  const [completed, setCompleted] = useState(false);
  const [courseProgress, setCourseProgress] = useState(0);
  const [marking, setMarking] = useState(false);
  const [activeTab, setActiveTab] = useState('content');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const fetchData = async () => {
      try {
        setLoading(true);
        setError('');
        const [lessonRes, lessonsRes] = await Promise.all([
          getLessonById(lessonId),
          getLessonsByCourse(courseId),
        ]);
        if (cancelled) return;
        setLesson(lessonRes.data.lesson || lessonRes.data);
        setLessons(Array.isArray(lessonsRes.data) ? lessonsRes.data : (lessonsRes.data.lessons || []));

        try {
          const progRes = await checkProgress(courseId);
          if (!cancelled) {
            const ids = progRes.data.completedLessonIds || [];
            setCompleted(ids.includes(lessonId));
            setCourseProgress(progRes.data.progress || 0);
          }
        } catch {
          if (!cancelled) setCompleted(false);
        }
      } catch (err) {
        if (!cancelled) {
          console.error('Failed to fetch lesson:', err);
          setError(err.response?.data?.message || 'Failed to load lesson');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchData();
    return () => {
      cancelled = true;
    };
  }, [lessonId, courseId]);

  const handleMarkComplete = async () => {
    try {
      setMarking(true);
      const res = await markLessonComplete(courseId, lessonId);
      setCompleted(true);
      if (res.data?.enrollment?.progress !== undefined) {
        setCourseProgress(res.data.enrollment.progress);
      }
    } catch (err) {
      console.error('Failed to mark lesson complete:', err);
      alert(err.response?.data?.message || 'Failed to mark lesson complete');
    } finally {
      setMarking(false);
    }
  };

  const currentLessonIndex = lessons.findIndex((l) => l._id === lessonId);
  const nextLesson = lessons[currentLessonIndex + 1];
  const prevLesson = lessons[currentLessonIndex - 1];

  if (loading) {
    return <div className="flex items-center justify-center min-h-screen">Loading lesson...</div>;
  }

  if (!lesson) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4">
        <p className="text-gray-700">{error || 'Lesson not found'}</p>
        <Button variant="outline" onClick={() => navigate(`/courses/${courseId}`)}>
          Back to Course
        </Button>
      </div>
    );
  }

  const embedUrl = getEmbedUrl(lesson.videoUrl);
  const displayProgress = courseProgress > 0 || lessons.length === 0
    ? courseProgress
    : Math.round(((currentLessonIndex + 1) / lessons.length) * 100);

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <div className="flex items-center gap-2 text-sm mb-6">
          <button onClick={() => navigate(`/courses/${courseId}`)} className="text-blue-600 hover:underline">
            Back to course
          </button>
          <span className="text-gray-400">/</span>
          <span className="text-gray-600">{lesson.title}</span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Main Content */}
          <div className="lg:col-span-3">
            {/* Video Player */}
            <Card className="mb-6 overflow-hidden">
              <div className="w-full bg-gray-900 aspect-video rounded-lg flex items-center justify-center">
                {embedUrl ? (
                  <iframe
                    src={embedUrl}
                    title={lesson.title}
                    className="w-full h-full"
                    allowFullScreen
                  />
                ) : lesson.videoUrl ? (
                  <video
                    key={lesson.videoUrl}
                    src={lesson.videoUrl}
                    controls
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <div className="text-center text-gray-300 px-4">
                    <p className="font-semibold">No video uploaded for this lesson</p>
                    <p className="text-sm text-gray-400 mt-1">Use the resources or AI Notes tabs below.</p>
                  </div>
                )}
              </div>
            </Card>

            {/* Lesson Title & Details */}
            <Card className="mb-6">
              <CardHeader>
                <div className="flex justify-between items-start">
                  <div>
                    <CardTitle>{lesson.title}</CardTitle>
                    <p className="text-sm text-gray-600 mt-2">{lesson.duration || 0} minutes</p>
                  </div>
                  {completed && (
                    <Badge className="bg-green-100 text-green-900">
                      <CheckCircle className="w-4 h-4 mr-1 inline" /> Completed
                    </Badge>
                  )}
                </div>
              </CardHeader>
              <CardContent className="space-y-3">
                {!completed && (
                  <Button
                    onClick={handleMarkComplete}
                    disabled={marking}
                    className="w-full"
                  >
                    {marking ? 'Marking...' : 'Mark as Complete'}
                  </Button>
                )}
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/ai-quiz?lessonId=${lessonId}&courseId=${courseId}`)}
                  >
                    <Brain className="w-4 h-4 mr-1" /> AI Quiz
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/ai-flashcards?lessonId=${lessonId}&courseId=${courseId}`)}
                  >
                    <Zap className="w-4 h-4 mr-1" /> AI Flashcards
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => navigate(`/ai-tutor?courseId=${courseId}`)}
                  >
                    <MessageCircle className="w-4 h-4 mr-1" /> Ask AI Tutor
                  </Button>
                </div>
              </CardContent>
            </Card>

            {/* Tabs */}
            <div className="mb-6">
              <div className="flex gap-2 mb-4 border-b">
                <button
                  onClick={() => setActiveTab('content')}
                  className={`px-4 py-2 font-medium border-b-2 transition-colors ${
                    activeTab === 'content'
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-gray-600 hover:text-gray-900'
                  }`}
                >
                  Resources
                </button>
                <button
                  onClick={() => setActiveTab('notes')}
                  className={`px-4 py-2 font-medium border-b-2 transition-colors flex items-center gap-2 ${
                    activeTab === 'notes'
                      ? 'border-blue-600 text-blue-600'
                      : 'border-transparent text-gray-600 hover:text-gray-900'
                  }`}
                >
                  <Sparkles className="w-4 h-4" />
                  AI Notes
                </button>
              </div>

              {activeTab === 'content' && (
                <Card>
                  <CardContent className="p-4">
                    {lesson.resources && lesson.resources.length > 0 ? (
                      <div className="space-y-2">
                        {lesson.resources.map((resource, idx) => {
                          const url = typeof resource === 'string' ? resource : resource?.url;
                          const label = typeof resource === 'string'
                            ? `Resource ${idx + 1}`
                            : (resource?.fileName || `Resource ${idx + 1}`);
                          return (
                            <a
                              key={resource?._id || idx}
                              href={url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block p-2 bg-gray-100 hover:bg-blue-100 rounded text-blue-600 text-sm"
                            >
                              {label}
                            </a>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-sm text-gray-500">No downloadable resources for this lesson.</p>
                    )}
                  </CardContent>
                </Card>
              )}

              {activeTab === 'notes' && (
                <AINotesPanel key={lessonId} lessonId={lessonId} courseId={courseId} />
              )}
            </div>
          </div>

          {/* Sidebar */}
          <div className="lg:col-span-1">
            <Card className="mb-6">
              <CardHeader>
                <CardTitle className="text-lg">Progress</CardTitle>
              </CardHeader>
              <CardContent>
                <Progress value={displayProgress} className="mb-2" />
                <p className="text-sm text-gray-600">
                  {displayProgress}% complete • Lesson {currentLessonIndex + 1} of {lessons.length}
                </p>
              </CardContent>
            </Card>

            {/* Lesson List */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Lessons</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="space-y-2">
                  {lessons.map((l, idx) => (
                    <button
                      key={l._id}
                      onClick={() => navigate(`/courses/${courseId}/lessons/${l._id}`)}
                      className={`w-full text-left p-2 rounded transition-colors text-sm ${
                        l._id === lessonId
                          ? 'bg-blue-100 text-blue-900 font-semibold'
                          : 'hover:bg-gray-100 text-gray-700'
                      }`}
                    >
                      <span className="text-xs">{idx + 1}.</span> {l.title}
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>
        </div>

        {/* Navigation */}
        <div className="flex justify-between mt-8">
          <Button
            variant="outline"
            onClick={() => navigate(`/courses/${courseId}/lessons/${prevLesson._id}`)}
            disabled={!prevLesson}
          >
            <ChevronLeft className="w-4 h-4 mr-2" /> Previous Lesson
          </Button>
          <Button
            onClick={() => navigate(`/courses/${courseId}/lessons/${nextLesson._id}`)}
            disabled={!nextLesson}
          >
            Next Lesson <ChevronRight className="w-4 h-4 ml-2" />
          </Button>
        </div>
      </div>
    </div>
  );
};
