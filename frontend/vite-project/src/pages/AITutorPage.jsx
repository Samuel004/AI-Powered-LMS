import { useState, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { getEnrolledCourses } from '../api/endpoints';
import { Card, CardContent } from '../components/Card';
import { Button } from '../components/Button';
import { Input } from '../components/Input';
import { Loader, Send, Trash2, MessageCircle } from 'lucide-react';
import api from '../api/client';

export const AITutorPage = ({ courseId: propCourseId }) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [selectedCourseId, setSelectedCourseId] = useState(propCourseId || searchParams.get('courseId') || '');
  const [courses, setCourses] = useState([]);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const messagesEndRef = useRef(null);

  useEffect(() => {
    if (propCourseId || searchParams.get('courseId')) return;
    getEnrolledCourses()
      .then((res) => {
        const list = res.data.courses || [];
        setCourses(list);
        if (list.length > 0) setSelectedCourseId(list[0]._id);
      })
      .catch(() => {});
  }, [propCourseId, searchParams]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const sendMessage = async () => {
    if (!input.trim()) return;
    if (!selectedCourseId) {
      setError('Please select an enrolled course first.');
      return;
    }

    const userMessage = input.trim();
    const conversationHistory = messages.map((m) => ({
      role: m.role === 'user' ? 'student' : 'tutor',
      text: m.text,
    }));

    setInput('');
    setMessages((prev) => [...prev, { role: 'user', text: userMessage }]);

    try {
      setLoading(true);
      setError('');

      const response = await api.post('/api/ai/chat', {
        message: userMessage,
        courseId: selectedCourseId,
        conversationHistory,
      });

      setMessages((prev) => [
        ...prev,
        { role: 'assistant', text: response.data.response || response.data.tutorResponse },
      ]);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to get response');
    } finally {
      setLoading(false);
    }
  };

  const clearChat = () => {
    if (window.confirm('Clear chat history?')) {
      setMessages([]);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 py-8">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 h-screen flex flex-col">
        {/* Header */}
        <div className="mb-4 flex justify-between items-center gap-4">
          <div>
            <h1 className="text-3xl font-bold">AI Tutor</h1>
            <p className="text-gray-600">Ask questions about the course content</p>
          </div>
          <div className="flex items-center gap-2">
            {courses.length > 0 && (
              <select
                value={selectedCourseId}
                onChange={(e) => {
                  setSelectedCourseId(e.target.value);
                  setMessages([]);
                }}
                className="px-3 py-2 border border-gray-300 rounded-lg bg-white text-sm"
              >
                {courses.map((c) => (
                  <option key={c._id} value={c._id}>{c.title}</option>
                ))}
              </select>
            )}
            <Button variant="outline" onClick={() => navigate(-1)}>
              Back
            </Button>
          </div>
        </div>

        {/* Chat Container */}
        <Card className="flex-1 flex flex-col overflow-hidden">
          {/* Messages */}
          <CardContent className="flex-1 overflow-y-auto p-4 space-y-4">
            {messages.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-center">
                <MessageCircle className="w-16 h-16 text-gray-300 mb-4" />
                <h2 className="text-2xl font-bold text-gray-900 mb-2">
                  Welcome to AI Tutor
                </h2>
                <p className="text-gray-600 max-w-md">
                  Ask any questions about the course content. The AI tutor will help explain concepts
                  and clarify topics from the lessons.
                </p>
              </div>
            )}

            {messages.map((msg, idx) => (
              <div key={idx} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-xs lg:max-w-md px-4 py-2 rounded-lg ${
                    msg.role === 'user'
                      ? 'bg-blue-600 text-white rounded-br-none'
                      : 'bg-gray-200 text-gray-900 rounded-bl-none'
                  }`}
                >
                  <p className="text-sm leading-relaxed whitespace-pre-wrap">{msg.text}</p>
                </div>
              </div>
            ))}

            {loading && (
              <div className="flex justify-start">
                <div className="bg-gray-200 text-gray-900 px-4 py-3 rounded-lg rounded-bl-none">
                  <Loader className="w-5 h-5 animate-spin" />
                </div>
              </div>
            )}

            {error && (
              <div className="bg-red-100 border border-red-400 text-red-700 px-4 py-3 rounded">
                {error}
              </div>
            )}

            <div ref={messagesEndRef} />
          </CardContent>

          {/* Input */}
          <div className="border-t p-4">
            <div className="flex gap-2">
              <Input
                placeholder="Ask your question..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
                disabled={loading}
                className="flex-1"
              />
              <Button
                onClick={sendMessage}
                disabled={loading || !input.trim()}
                className="px-4"
              >
                {loading ? (
                  <Loader className="w-5 h-5 animate-spin" />
                ) : (
                  <Send className="w-5 h-5" />
                )}
              </Button>
              <Button
                variant="outline"
                onClick={clearChat}
                className="px-4"
              >
                <Trash2 className="w-5 h-5" />
              </Button>
            </div>
          </div>
        </Card>
      </div>
    </div>
  );
};
