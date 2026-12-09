import { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Button } from '../components/Button';
import { Card } from '../components/Card';
import { Badge } from '../components/Badge';
import { useAuth } from '../context/AuthContext';
import { Send, Mic, MicOff, Video, VideoOff, Share2, Phone, Users, Calendar, Clock } from 'lucide-react';
import { io } from 'socket.io-client';
import SimplePeer from 'simple-peer';
import api from '../api/client';

const PEER_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export function MeetingRoomPage() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const socketRef = useRef(null);
  const peersRef = useRef({});
  const localStreamRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideosRef = useRef({});
  const messagesEndRef = useRef(null);

  const [sessionDetails, setSessionDetails] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState('');
  const [participants, setParticipants] = useState([]);
  const [loading, setLoading] = useState(true);
  const [micEnabled, setMicEnabled] = useState(false);
  const [videoEnabled, setVideoEnabled] = useState(false);
  const [showParticipants, setShowParticipants] = useState(true);

  const createPeer = useCallback((peerId, initiator) => {
    if (!socketRef.current || !user?._id) return null;
    if (peersRef.current[peerId]) return peersRef.current[peerId];

    const peer = new SimplePeer({
      initiator,
      trickle: false,
      config: PEER_CONFIG,
      stream: localStreamRef.current || undefined,
    });

    peer.on('signal', (signal) => {
      socketRef.current?.emit('webrtc-signal', { sessionId, to: peerId, signal });
    });

    peer.on('stream', (stream) => {
      let videoEl = remoteVideosRef.current[peerId];
      if (!videoEl) {
        videoEl = document.createElement('video');
        videoEl.autoplay = true;
        videoEl.playsInline = true;
        videoEl.className = 'w-full rounded-lg mb-2 bg-gray-900';
        remoteVideosRef.current[peerId] = videoEl;
        const container = document.getElementById('remote-videos');
        if (container) container.appendChild(videoEl);
      }
      videoEl.srcObject = stream;
    });

    peer.on('close', () => {
      if (remoteVideosRef.current[peerId]) {
        remoteVideosRef.current[peerId].remove();
        delete remoteVideosRef.current[peerId];
      }
      delete peersRef.current[peerId];
    });

    peer.on('error', (err) => console.error('Peer error', err));

    peersRef.current[peerId] = peer;
    return peer;
  }, [sessionId, user?._id]);

  useEffect(() => {
    if (!user?._id) return;
    let active = true;
    api.get(`/api/live/${sessionId}/details`)
      .then((res) => {
        if (!active) return;
        const session = res.data.session || res.data;
        setSessionDetails(session);

        const normalizedMessages = (session.messages || []).map((m) => ({
          sender: m.userId?._id || m.userId || m.sender,
          senderName: m.userId?.name || m.senderName || 'Participant',
          content: m.message ?? m.content ?? '',
          timestamp: m.timestamp,
        }));
        setMessages(normalizedMessages);

        const normalizedParticipants = (session.participants || []).map((p) => ({
          _id: p.userId?._id || p.userId || p._id,
          name: p.userId?.name || p.name || 'Participant',
          role: p.role || 'student',
        }));
        setParticipants(normalizedParticipants);
      })
      .catch((error) => {
        if (!active) return;
        console.error('Failed to fetch session details:', error);
        alert(error.response?.data?.message || 'Failed to load session');
        navigate('/live-classes');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    const socketUrl = import.meta.env.VITE_API_URL || 'http://localhost:3000';
    const token = localStorage.getItem('token');
    const socket = io(socketUrl, {
      auth: { token },
      withCredentials: true,
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: 5000,
      reconnectionAttempts: 5,
    });
    socketRef.current = socket;

    socket.on('connect', () => {
      socket.emit('join-session', { sessionId });
    });

    socket.on('room-participants', (activeList) => {
      if (Array.isArray(activeList) && activeList.length > 0) {
        setParticipants(activeList);
      }
    });

    socket.on('participant-joined', (participant) => {
      setParticipants((prev) => {
        if (prev.some((p) => p._id === participant._id)) return prev;
        return [...prev, participant];
      });
      if (participant._id && participant._id !== user._id) {
        createPeer(participant._id, true);
      }
    });

    socket.on('participant-left', (leftUserId) => {
      setParticipants((prev) => prev.filter((p) => p._id !== leftUserId));
      if (peersRef.current[leftUserId]) {
        peersRef.current[leftUserId].destroy();
        delete peersRef.current[leftUserId];
      }
      if (remoteVideosRef.current[leftUserId]) {
        remoteVideosRef.current[leftUserId].remove();
        delete remoteVideosRef.current[leftUserId];
      }
    });

    socket.on('message', (data) => {
      setMessages((prev) => [...prev, data]);
    });

    socket.on('webrtc-signal', ({ from, signal }) => {
      if (!peersRef.current[from]) {
        createPeer(from, false);
      }
      try {
        peersRef.current[from]?.signal(signal);
      } catch (e) {
        console.error('Error signaling peer', e);
      }
    });

    const peersSnapshot = peersRef.current;
    const remoteVideosSnapshot = remoteVideosRef.current;

    return () => {
      active = false;
      socket.emit('leave-session', { sessionId });
      socket.disconnect();
      socketRef.current = null;
      Object.values(peersSnapshot).forEach((peer) => peer.destroy());
      Object.values(remoteVideosSnapshot).forEach((el) => el.remove());
      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => track.stop());
        localStreamRef.current = null;
      }
    };
  }, [sessionId, user?._id, navigate, createPeer]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const ensureLocalStream = async () => {
    if (localStreamRef.current) return localStreamRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      localStreamRef.current = stream;
      if (localVideoRef.current) localVideoRef.current.srcObject = stream;
      Object.values(peersRef.current).forEach((peer) => {
        try {
          peer.addStream(stream);
        } catch (err) {
          console.error('Failed to add stream to peer:', err);
        }
      });
      return stream;
    } catch (e) {
      console.error('getUserMedia failed', e);
      alert('Camera/microphone access denied or unavailable.');
      return null;
    }
  };

  const handleToggleMic = async () => {
    const stream = await ensureLocalStream();
    if (!stream) return;
    const nextEnabled = !micEnabled;
    stream.getAudioTracks().forEach((track) => {
      track.enabled = nextEnabled;
    });
    setMicEnabled(nextEnabled);
  };

  const handleToggleVideo = async () => {
    const stream = await ensureLocalStream();
    if (!stream) return;
    const nextEnabled = !videoEnabled;
    stream.getVideoTracks().forEach((track) => {
      track.enabled = nextEnabled;
    });
    setVideoEnabled(nextEnabled);
  };

  const handleShareScreen = async () => {
    try {
      const baseStream = await ensureLocalStream();
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = screenStream.getVideoTracks()[0];
      if (!screenTrack) return;

      const currentVideoTrack = baseStream?.getVideoTracks()[0];
      Object.values(peersRef.current).forEach((peer) => {
        try {
          if (currentVideoTrack && baseStream) {
            peer.replaceTrack(currentVideoTrack, screenTrack, baseStream);
          } else {
            peer.addTrack(screenTrack, screenStream);
          }
        } catch {
          // ignore track errors on closing peers
        }
      });

      screenTrack.onended = () => {
        if (currentVideoTrack && baseStream) {
          Object.values(peersRef.current).forEach((peer) => {
            try {
              peer.replaceTrack(screenTrack, currentVideoTrack, baseStream);
            } catch {
              // ignore
            }
          });
        }
      };
    } catch (e) {
      console.error('Screen share failed', e);
    }
  };

  const handleSendMessage = async () => {
    const trimmed = newMessage.trim();
    if (!trimmed) return;

    try {
      if (socketRef.current?.connected) {
        socketRef.current.emit('send-message', {
          sessionId,
          content: trimmed,
          timestamp: new Date(),
        });
      } else {
        await api.post(`/api/live/${sessionId}/message`, { message: trimmed });
        setMessages((prev) => [
          ...prev,
          { sender: user._id, senderName: user.name, content: trimmed, timestamp: new Date() },
        ]);
      }
      setNewMessage('');
    } catch (error) {
      console.error('Failed to send message:', error);
    }
  };

  const handleEndSession = async () => {
    if (!confirm('Are you sure you want to end this session?')) return;

    try {
      await api.put(`/api/live/${sessionId}/end`);
      alert('Session ended');
      navigate('/live-classes');
    } catch {
      alert('Failed to end session');
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-900 flex items-center justify-center">
        <div className="text-center">
          <div className="inline-block animate-spin rounded-full h-12 w-12 border-b-2 border-blue-500"></div>
          <p className="mt-4 text-white">Loading meeting room...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-900 pt-8 pb-8">
      <div className="max-w-7xl mx-auto px-4">
        {/* Meeting Header */}
        <div className="mb-6 flex justify-between items-center">
          <div>
            <h1 className="text-3xl font-bold text-white mb-2">
              {sessionDetails?.title || sessionDetails?.course?.title}
            </h1>
            <div className="flex gap-4 text-gray-300 text-sm">
              <div className="flex items-center gap-1">
                <Users className="w-4 h-4" />
                {participants.length} participants
              </div>
              <Badge className="bg-red-600">LIVE</Badge>
            </div>
          </div>

          {user.role === 'instructor' && (
            <Button
              onClick={handleEndSession}
              variant="destructive"
              className="flex items-center gap-2"
            >
              <Phone className="w-4 h-4" />
              End Session
            </Button>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          {/* Video Area */}
          <div className="lg:col-span-3">
            <div className="bg-black rounded-lg overflow-hidden aspect-video mb-6 flex flex-col border-2 border-gray-700">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 p-2" id="remote-videos">
                {/* Remote video elements will be appended here */}
              </div>
              <div className="p-2 flex items-center justify-center">
                <video ref={localVideoRef} autoPlay playsInline muted className="w-48 h-32 rounded-lg" />
              </div>
            </div>

            {/* Controls */}
            <div className="flex gap-4 justify-center mb-6">
              <Button
                onClick={handleToggleMic}
                variant={micEnabled ? 'default' : 'outline'}
                className="flex items-center gap-2"
              >
                {micEnabled ? (
                  <>
                    <Mic className="w-4 h-4" />
                    Mic On
                  </>
                ) : (
                  <>
                    <MicOff className="w-4 h-4" />
                    Mic Off
                  </>
                )}
              </Button>
              <Button
                onClick={handleToggleVideo}
                variant={videoEnabled ? 'default' : 'outline'}
                className="flex items-center gap-2"
              >
                {videoEnabled ? (
                  <>
                    <Video className="w-4 h-4" />
                    Camera On
                  </>
                ) : (
                  <>
                    <VideoOff className="w-4 h-4" />
                    Camera Off
                  </>
                )}
              </Button>
              <Button variant="outline" className="flex items-center gap-2" onClick={handleShareScreen}>
                <Share2 className="w-4 h-4" />
                Share Screen
              </Button>
            </div>

            {/* Chat Area */}
            <Card className="bg-gray-800 border-gray-700 p-6">
              <h3 className="text-white font-bold mb-4">Session Chat</h3>

              <div className="bg-gray-900 rounded-lg p-4 h-48 overflow-y-auto mb-4 space-y-3">
                {messages.length === 0 ? (
                  <p className="text-gray-500 text-sm">No messages yet. Be the first to say hello!</p>
                ) : (
                  messages.map((msg, idx) => (
                    <div key={idx} className="text-sm">
                      <p className="text-blue-400 font-medium">{msg.senderName}</p>
                      <p className="text-gray-300">{msg.content}</p>
                    </div>
                  ))
                )}
                <div ref={messagesEndRef} />
              </div>

              <div className="flex gap-2">
                <input
                  type="text"
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  onKeyDown={(e) => e.key === 'Enter' && handleSendMessage()}
                  placeholder="Type a message..."
                  className="flex-1 px-4 py-2 bg-gray-700 text-white rounded-lg border border-gray-600 focus:ring-2 focus:ring-blue-500 focus:border-transparent"
                />
                <Button onClick={handleSendMessage} size="sm">
                  <Send className="w-4 h-4" />
                </Button>
              </div>
            </Card>
          </div>

          {/* Participants Sidebar */}
          <div>
            <Card className="bg-gray-800 border-gray-700 p-6">
              <div className="flex items-center justify-between mb-4">
                <h3 className="text-white font-bold flex items-center gap-2">
                  <Users className="w-4 h-4" />
                  Participants
                </h3>
                <button
                  onClick={() => setShowParticipants(!showParticipants)}
                  className="text-gray-400 hover:text-white"
                >
                  {showParticipants ? '−' : '+'}
                </button>
              </div>

              {showParticipants && (
                <div className="space-y-3 max-h-96 overflow-y-auto">
                  {participants.map((participant) => (
                    <div key={participant._id} className="bg-gray-700 rounded-lg p-3">
                      <p className="text-white text-sm font-medium">{participant.name}</p>
                      <p className="text-gray-400 text-xs">
                        {participant._id === user._id ? 'You' : participant.role || 'Student'}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </Card>

            <Card className="bg-gray-800 border-gray-700 p-6 mt-6">
              <h4 className="text-white font-bold mb-3">Session Info</h4>
              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-2 text-gray-300">
                  <Calendar className="w-4 h-4" />
                  <span>
                    {sessionDetails?.scheduledAt
                      ? new Date(sessionDetails.scheduledAt).toLocaleDateString()
                      : '-'}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-gray-300">
                  <Clock className="w-4 h-4" />
                  <span>
                    {sessionDetails?.scheduledAt
                      ? new Date(sessionDetails.scheduledAt).toLocaleTimeString()
                      : '-'}
                  </span>
                </div>
              </div>
            </Card>
          </div>
        </div>
      </div>
    </div>
  );
}
