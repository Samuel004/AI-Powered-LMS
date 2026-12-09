import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  getAdminDashboardStats,
  getAdminUsers,
  getAdminCourses,
  manageAdminCourse,
  manageAdminUser
} from '../api/endpoints';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../components/Card';
import { Badge } from '../components/Badge';
import { Users, BookOpen, BarChart3, AlertCircle } from 'lucide-react';
import { Button } from '../components/Button';
import { Input } from '../components/Input';

export const AdminDashboard = () => {
  const navigate = useNavigate();
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');

  const fetchAdminData = useCallback(async () => {
    try {
      const [statsRes, usersRes, coursesRes] = await Promise.all([
        getAdminDashboardStats(),
        getAdminUsers({ limit: 10 }),
        getAdminCourses({ limit: 50 }),
      ]);
      setError('');
      setStats(statsRes.data.stats || {});
      setUsers(usersRes.data.users || statsRes.data.recentUsers || []);
      setCourses(coursesRes.data.courses || []);
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to load admin dashboard');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      getAdminDashboardStats(),
      getAdminUsers({ limit: 10 }),
      getAdminCourses({ limit: 50 }),
    ])
      .then(([statsRes, usersRes, coursesRes]) => {
        if (!active) return;
        setError('');
        setStats(statsRes.data.stats || {});
        setUsers(usersRes.data.users || statsRes.data.recentUsers || []);
        setCourses(coursesRes.data.courses || []);
      })
      .catch((err) => {
        if (active) setError(err.response?.data?.message || 'Failed to load admin dashboard');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleManageCourse = async (courseId, action) => {
    try {
      await manageAdminCourse(courseId, action);
      await fetchAdminData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update course');
    }
  };

  const handleToggleSuspendUser = async (user) => {
    try {
      await manageAdminUser(user._id, {
        action: user.isSuspended ? 'unsuspend' : 'suspend',
      });
      await fetchAdminData();
    } catch (err) {
      alert(err.response?.data?.message || 'Failed to update user');
    }
  };

  if (loading) {
    return <div className="flex items-center justify-center min-h-screen">Loading...</div>;
  }

  const filteredCourses = courses.filter((course) => {
    if (!searchTerm.trim()) return true;
    const term = searchTerm.toLowerCase();
    return (
      course.title?.toLowerCase().includes(term) ||
      course.instructor?.name?.toLowerCase().includes(term)
    );
  });

  return (
    <div className="min-h-screen bg-gray-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <h1 className="text-3xl font-bold text-gray-900 mb-8">Admin Dashboard</h1>

        {error && (
          <div className="mb-6 p-4 bg-red-50 border border-red-200 text-red-700 rounded-lg">
            {error}
          </div>
        )}

        {/* Stats Grid */}
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6 mb-8">
          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-600 mb-1">Total Users</p>
                  <p className="text-2xl font-bold">{stats?.totalUsers ?? 0}</p>
                </div>
                <Users className="w-8 h-8 text-blue-600 opacity-50" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-600 mb-1">Total Courses</p>
                  <p className="text-2xl font-bold">{stats?.totalCourses ?? 0}</p>
                </div>
                <BookOpen className="w-8 h-8 text-green-600 opacity-50" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-600 mb-1">Revenue</p>
                  <p className="text-2xl font-bold">${stats?.totalRevenue ?? 0}</p>
                </div>
                <BarChart3 className="w-8 h-8 text-purple-600 opacity-50" />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-gray-600 mb-1">Pending Approval</p>
                  <p className="text-2xl font-bold text-orange-600">{stats?.pendingCourses ?? 0}</p>
                </div>
                <AlertCircle className="w-8 h-8 text-orange-600 opacity-50" />
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Recent Users */}
        <div className="mb-8">
          <Card>
            <CardHeader>
              <CardTitle>Recent Users</CardTitle>
              <CardDescription>Latest registered users</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-3 px-4 font-semibold">Name</th>
                      <th className="text-left py-3 px-4 font-semibold">Email</th>
                      <th className="text-left py-3 px-4 font-semibold">Role</th>
                      <th className="text-left py-3 px-4 font-semibold">Joined</th>
                      <th className="text-left py-3 px-4 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.map((u) => (
                      <tr key={u._id} className="border-b hover:bg-gray-50">
                        <td className="py-3 px-4">{u.name}</td>
                        <td className="py-3 px-4 text-sm text-gray-600">{u.email}</td>
                        <td className="py-3 px-4">
                          <Badge variant={u.role === 'admin' ? 'destructive' : 'default'}>
                            {u.role}
                          </Badge>
                        </td>
                        <td className="py-3 px-4 text-sm text-gray-600">
                          {u.createdAt ? new Date(u.createdAt).toLocaleDateString() : '-'}
                        </td>
                        <td className="py-3 px-4">
                          {u.role !== 'admin' && (
                            <Button
                              size="sm"
                              variant={u.isSuspended ? 'outline' : 'destructive'}
                              onClick={() => handleToggleSuspendUser(u)}
                            >
                              {u.isSuspended ? 'Unsuspend' : 'Suspend'}
                            </Button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Courses Management */}
        <div>
          <Card>
            <CardHeader>
              <CardTitle>Courses</CardTitle>
              <CardDescription>Manage all courses and approvals</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="mb-4">
                <Input
                  placeholder="Search courses..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <div className="overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b">
                      <th className="text-left py-3 px-4 font-semibold">Title</th>
                      <th className="text-left py-3 px-4 font-semibold">Instructor</th>
                      <th className="text-left py-3 px-4 font-semibold">Students</th>
                      <th className="text-left py-3 px-4 font-semibold">Status</th>
                      <th className="text-left py-3 px-4 font-semibold">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCourses.map((course) => {
                      const statusLabel = course.isSuspended
                        ? 'suspended'
                        : course.isApproved
                        ? 'approved'
                        : 'pending';
                      return (
                        <tr key={course._id} className="border-b hover:bg-gray-50">
                          <td className="py-3 px-4 font-medium">{course.title}</td>
                          <td className="py-3 px-4 text-sm text-gray-600">
                            {course.instructor?.name || 'Instructor'}
                          </td>
                          <td className="py-3 px-4 text-sm">{course.enrollmentCount ?? 0}</td>
                          <td className="py-3 px-4">
                            <Badge variant={statusLabel === 'approved' ? 'secondary' : 'outline'}>
                              {statusLabel}
                            </Badge>
                          </td>
                          <td className="py-3 px-4">
                            <div className="flex gap-2">
                              {!course.isApproved && (
                                <Button
                                  size="sm"
                                  variant="default"
                                  onClick={() => handleManageCourse(course._id, 'approve')}
                                >
                                  Approve
                                </Button>
                              )}
                              {course.isApproved && !course.isSuspended && (
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  onClick={() => handleManageCourse(course._id, 'suspend')}
                                >
                                  Suspend
                                </Button>
                              )}
                              {course.isSuspended && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleManageCourse(course._id, 'unsuspend')}
                                >
                                  Unsuspend
                                </Button>
                              )}
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => navigate(`/instructor/course/${course._id}/edit`)}
                              >
                                Edit
                              </Button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
};
