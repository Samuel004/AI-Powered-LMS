import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Card, CardContent, CardHeader, CardTitle } from '../components/Card';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Label } from '../components/Label';
import { Trash2, Plus, Edit, ArrowUp, ArrowDown } from 'lucide-react';
import api from '../api/client';

export const ManageLessonsPage = () => {
  const { courseId } = useParams();
  const navigate = useNavigate();
  const [lessons, setLessons] = useState([]);
  const [course, setCourse] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [editingLessonId, setEditingLessonId] = useState(null);
  const [formData, setFormData] = useState({ title: '', duration: 30, videoUrl: '' });

  useEffect(() => {
    const fetchData = async () => {
      try {
        const courseRes = await api.get(`/api/courses/${courseId}`);
        setCourse(courseRes.data.course || courseRes.data);

        const lessonsRes = await api.get(`/api/courses/${courseId}/lessons`);
        const list = Array.isArray(lessonsRes.data) ? lessonsRes.data : (lessonsRes.data.lessons || []);
        setLessons(list);
      } catch (err) {
        setError(err.response?.data?.message || 'Failed to load data');
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [courseId]);

  const resetForm = () => {
    setFormData({ title: '', duration: 30, videoUrl: '' });
    setEditingLessonId(null);
    setShowForm(false);
  };

  const handleSaveLesson = async () => {
    if (!formData.title.trim()) {
      alert('Please enter lesson title');
      return;
    }

    const parsedDuration = parseInt(formData.duration, 10);
    const payload = {
      title: formData.title.trim(),
      duration: Number.isFinite(parsedDuration) && parsedDuration >= 0 ? parsedDuration : 0,
      videoUrl: formData.videoUrl.trim(),
    };

    try {
      if (editingLessonId) {
        const response = await api.put(`/api/lessons/${editingLessonId}`, payload);
        const updated = response.data.lesson || response.data;
        setLessons((prev) => prev.map((l) => (l._id === editingLessonId ? updated : l)));
      } else {
        const response = await api.post(`/api/courses/${courseId}/lessons`, {
          ...payload,
          order: lessons.length + 1,
        });
        const created = response.data.lesson || response.data;
        setLessons((prev) => [...prev, created]);
      }
      resetForm();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to save lesson');
    }
  };

  const handleStartEdit = (lesson) => {
    setEditingLessonId(lesson._id);
    setFormData({
      title: lesson.title || '',
      duration: lesson.duration ?? 30,
      videoUrl: lesson.videoUrl || '',
    });
    setShowForm(true);
  };

  const handleDeleteLesson = async (lessonId) => {
    if (!window.confirm('Are you sure you want to delete this lesson?')) return;

    try {
      await api.delete(`/api/lessons/${lessonId}`);
      setLessons((prev) => prev.filter((l) => l._id !== lessonId));
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to delete lesson');
    }
  };

  const handleMoveLesson = async (index, direction) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= lessons.length) return;

    const updated = [...lessons];
    const [moved] = updated.splice(index, 1);
    updated.splice(targetIndex, 0, moved);

    try {
      await Promise.all([
        api.put(`/api/lessons/${updated[index]._id}`, { order: index + 1 }),
        api.put(`/api/lessons/${updated[targetIndex]._id}`, { order: targetIndex + 1 }),
      ]);
      setLessons(updated.map((l, idx) => ({ ...l, order: idx + 1 })));
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to reorder lesson');
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
  }

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Header */}
        <div className="mb-8">
          <div className="flex justify-between items-start">
            <div>
              <h1 className="text-3xl font-bold">{course?.title}</h1>
              <p className="text-gray-600 mt-2">Manage course lessons</p>
            </div>
            <div className="flex gap-2">
              <Button
                variant="outline"
                onClick={() => navigate(`/instructor/course/${courseId}/edit`)}
              >
                Edit Course
              </Button>
              <Button onClick={() => navigate('/instructor')}>Back to Dashboard</Button>
            </div>
          </div>
        </div>

        {error && (
          <div className="mb-4 p-4 bg-red-100 border border-red-400 text-red-700 rounded">
            {error}
          </div>
        )}

        {/* Add / Edit Lesson Form */}
        {!showForm ? (
          <Button
            onClick={() => {
              setEditingLessonId(null);
              setFormData({ title: '', duration: 30, videoUrl: '' });
              setShowForm(true);
            }}
            className="mb-6 w-full"
          >
            <Plus className="w-4 h-4 mr-2" /> Add New Lesson
          </Button>
        ) : (
          <Card className="mb-6">
            <CardHeader>
              <CardTitle>{editingLessonId ? 'Edit Lesson' : 'Add Lesson'}</CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div>
                  <Label htmlFor="lesson-title" className="block mb-2">
                    Lesson Title
                  </Label>
                  <Input
                    id="lesson-title"
                    placeholder="e.g., Introduction to Hooks"
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                  />
                </div>

                <div>
                  <Label htmlFor="lesson-duration" className="block mb-2">
                    Duration (minutes)
                  </Label>
                  <Input
                    id="lesson-duration"
                    type="number"
                    placeholder="30"
                    value={formData.duration}
                    onChange={(e) => setFormData({ ...formData, duration: e.target.value })}
                  />
                </div>

                <div>
                  <Label htmlFor="lesson-video" className="block mb-2">
                    Video URL (optional)
                  </Label>
                  <Input
                    id="lesson-video"
                    placeholder="https://example.com/video.mp4"
                    value={formData.videoUrl}
                    onChange={(e) => setFormData({ ...formData, videoUrl: e.target.value })}
                  />
                </div>

                <div className="flex gap-2">
                  <Button onClick={handleSaveLesson} className="flex-1">
                    {editingLessonId ? 'Save Changes' : 'Add Lesson'}
                  </Button>
                  <Button
                    variant="outline"
                    onClick={resetForm}
                    className="flex-1"
                  >
                    Cancel
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}

        {/* Lessons List */}
        <div className="space-y-3">
          {lessons.length > 0 ? (
            lessons.map((lesson, index) => (
              <Card key={lesson._id} className="hover:shadow-md transition-shadow">
                <CardContent className="p-4">
                  <div className="flex items-center gap-4">
                    {/* Move Controls */}
                    <div className="flex flex-col gap-1">
                      <button
                        onClick={() => handleMoveLesson(index, -1)}
                        disabled={index === 0}
                        className="p-1 hover:bg-gray-200 disabled:opacity-30 rounded"
                        title="Move up"
                      >
                        <ArrowUp className="w-4 h-4 text-gray-500" />
                      </button>
                      <button
                        onClick={() => handleMoveLesson(index, 1)}
                        disabled={index === lessons.length - 1}
                        className="p-1 hover:bg-gray-200 disabled:opacity-30 rounded"
                        title="Move down"
                      >
                        <ArrowDown className="w-4 h-4 text-gray-500" />
                      </button>
                    </div>

                    {/* Lesson Info */}
                    <div className="flex-1">
                      <h3 className="font-semibold">
                        Lesson {index + 1}: {lesson.title}
                      </h3>
                      <p className="text-sm text-gray-600">{lesson.duration || 0} minutes</p>
                    </div>

                    {/* Actions */}
                    <div className="flex gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleStartEdit(lesson)}
                      >
                        <Edit className="w-4 h-4" />
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleDeleteLesson(lesson._id)}
                        className="text-red-600 hover:text-red-700"
                      >
                        <Trash2 className="w-4 h-4" />
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))
          ) : (
            <Card>
              <CardContent className="p-8 text-center">
                <p className="text-gray-600">No lessons yet. Add your first lesson to get started!</p>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Stats */}
        {lessons.length > 0 && (
          <Card className="mt-6">
            <CardContent className="p-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-gray-600">Total Lessons</p>
                  <p className="text-2xl font-bold">{lessons.length}</p>
                </div>
                <div>
                  <p className="text-sm text-gray-600">Total Duration</p>
                  <p className="text-2xl font-bold">
                    {lessons.reduce((sum, l) => sum + (l.duration || 0), 0)} min
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  );
};
