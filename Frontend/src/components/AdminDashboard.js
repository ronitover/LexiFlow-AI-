import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { adminAPI, openAdminWebSocket } from '../services/adminAPI';
import { 
  Users, 
  Activity, 
  FileText, 
  ScrollText, 
  Settings, 
  Shield, 
  LogOut, 
  Database,
  Server,
  Clock,
  CheckCircle,
  XCircle,
  AlertCircle,
  Eye,
  EyeOff,
  Search,
  Filter,
  Download,
  RefreshCw
} from 'lucide-react';

const AdminDashboard = () => {
  const navigate = useNavigate();
  const [activeSection, setActiveSection] = useState('users');
  const [showApiKeys, setShowApiKeys] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [sortField, setSortField] = useState('id');
  const [sortDirection, setSortDirection] = useState('asc');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Real data states
  const [users, setUsers] = useState([]);
  const [systemHealth, setSystemHealth] = useState({});
  const [documentsStats, setDocumentsStats] = useState({});
  const [logs, setLogs] = useState([]);
  const [config, setConfig] = useState({});
  const [lastUpdated, setLastUpdated] = useState(new Date());

  // Data fetching functions
  const fetchAllData = useCallback(async () => {
    setLoading(true);
    setError(null);
    
    try {
      const [usersResponse, healthData, docsData, logsData, configData] = await Promise.all([
        adminAPI.getUsers(),
        adminAPI.getSystemHealth(),
        adminAPI.getDocumentStats(),
        adminAPI.getLogs(),
        adminAPI.getConfig()
      ]);

      // Handle users data - could be array (fallback) or object with users property (API response)
      const usersData = Array.isArray(usersResponse) ? usersResponse : usersResponse.users || [];
      setUsers(usersData);
      setSystemHealth(healthData);
      setDocumentsStats(docsData);
      setLogs(logsData);
      setConfig(configData);
      setLastUpdated(new Date());
    } catch (err) {
      setError('Failed to fetch admin data: ' + err.message);
      console.error('Admin data fetch error:', err);
    } finally {
      setLoading(false);
    }
  }, []);

  const refreshData = useCallback(async () => {
    try {
      await fetchAllData();
    } catch (err) {
      console.error('Refresh failed:', err);
    }
  }, [fetchAllData]);

  const refreshSystemHealth = useCallback(async () => {
    try {
      const healthData = await adminAPI.getSystemHealth();
      setSystemHealth(healthData);
      setLastUpdated(new Date());
    } catch (err) {
      console.error('System health refresh failed:', err);
    }
  }, []);

  // Initial data load and admin check
  useEffect(() => {
    const isAdmin = localStorage.getItem('isAdmin');
    if (!isAdmin) {
      navigate('/admin/login');
      return;
    }
    
    fetchAllData();
  }, [navigate, fetchAllData]);

  // Real-time updates
  useEffect(() => {
    // Update system health every 30 seconds
    const healthInterval = setInterval(refreshSystemHealth, 30000);
    
    // Update logs every 60 seconds
    const logsInterval = setInterval(async () => {
      try {
        const logsData = await adminAPI.getLogs();
        setLogs(logsData);
      } catch (err) {
        console.error('Logs refresh failed:', err);
      }
    }, 60000);

    // Update document stats every 5 minutes
    const docsInterval = setInterval(async () => {
      try {
        const docsData = await adminAPI.getDocumentStats();
        setDocumentsStats(docsData);
      } catch (err) {
        console.error('Document stats refresh failed:', err);
      }
    }, 300000);

    return () => {
      clearInterval(healthInterval);
      clearInterval(logsInterval);
      clearInterval(docsInterval);
    };
  }, [refreshSystemHealth]);

  // WebSocket live updates
  useEffect(() => {
    let wsLogs, wsStats, wsHealth, wsUsers;
    try {
      wsLogs = openAdminWebSocket('logs');
      wsLogs.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          setLogs((prev) => {
            const next = [{ id: Date.now(), ...msg, timestamp: new Date().toISOString() }, ...prev];
            return next.slice(0, 200);
          });
        } catch (_) {}
      };

      wsStats = openAdminWebSocket('stats');
      wsStats.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg.type === 'stats') {
            setDocumentsStats((prev) => ({ ...prev, ...msg }));
          }
        } catch (_) {}
      };

      wsHealth = openAdminWebSocket('health');
      wsHealth.onmessage = (e) => {
        try {
          const msg = JSON.parse(e.data);
          if (msg.type === 'health') {
            setSystemHealth({ api: msg.api, server: msg.server, mongodb: systemHealth.mongodb, sqlite: systemHealth.sqlite });
            setLastUpdated(new Date());
          }
        } catch (_) {}
      };

      wsUsers = openAdminWebSocket('users');
      wsUsers.onmessage = () => {
        adminAPI.getUsers().then((res) => {
          const usersData = Array.isArray(res) ? res : res.users || [];
          setUsers(usersData);
          setLastUpdated(new Date());
        }).catch(() => {});
      };
    } catch (_) {}
    return () => {
      try { wsLogs && wsLogs.close(); } catch(_) {}
      try { wsStats && wsStats.close(); } catch(_) {}
      try { wsHealth && wsHealth.close(); } catch(_) {}
      try { wsUsers && wsUsers.close(); } catch(_) {}
    };
  }, []);

  const handleLogout = () => {
    localStorage.removeItem('isAdmin');
    localStorage.removeItem('adminEmail');
    navigate('/');
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'healthy': return 'text-green-600 bg-green-100';
      case 'warning': return 'text-yellow-600 bg-yellow-100';
      case 'error': 
      case 'unhealthy': return 'text-red-600 bg-red-100';
      case 'unknown':
      default: return 'text-gray-600 bg-gray-100';
    }
  };

  const getStatusIcon = (status) => {
    switch (status) {
      case 'healthy': return <CheckCircle size={16} />;
      case 'warning': return <AlertCircle size={16} />;
      case 'error':
      case 'unhealthy': return <XCircle size={16} />;
      case 'unknown':
      default: return <AlertCircle size={16} />;
    }
  };

  const getHttpStatusColor = (status) => {
    if (status >= 200 && status < 300) return 'text-green-600 bg-green-100';
    if (status >= 300 && status < 400) return 'text-blue-600 bg-blue-100';
    if (status >= 400 && status < 500) return 'text-yellow-600 bg-yellow-100';
    if (status >= 500) return 'text-red-600 bg-red-100';
    return 'text-gray-600 bg-gray-100';
  };

  const sortUsers = (field) => {
    const direction = sortField === field && sortDirection === 'asc' ? 'desc' : 'asc';
    setSortField(field);
    setSortDirection(direction);
  };

  const filteredUsers = (Array.isArray(users) ? users : [])
    .filter(user => 
      user.email && user.role && (
        user.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
        user.role.toLowerCase().includes(searchTerm.toLowerCase())
      )
    )
    .sort((a, b) => {
      const aVal = a[sortField];
      const bVal = b[sortField];
      if (sortDirection === 'asc') {
        return aVal > bVal ? 1 : -1;
      }
      return aVal < bVal ? 1 : -1;
    });

  const sidebarItems = [
    { id: 'users', label: 'User Management', icon: Users },
    { id: 'system', label: 'System Health', icon: Activity },
    { id: 'documents', label: 'Documents', icon: FileText },
    { id: 'logs', label: 'Logs', icon: ScrollText },
    { id: 'config', label: 'Configuration', icon: Settings }
  ];

  const handleExportUsers = async () => {
    try {
      await adminAPI.exportUsers('csv');
    } catch (err) {
      setError('Export failed: ' + err.message);
    }
  };

  const renderUserManagement = () => (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">User Management</h2>
          <p className="text-sm text-slate-600 mt-1">
            Last updated: {lastUpdated.toLocaleTimeString()}
          </p>
        </div>
        <div className="flex items-center space-x-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" size={18} />
            <input
              type="text"
              placeholder="Search users..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-10 pr-4 py-2 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent"
            />
          </div>
          <button 
            onClick={handleExportUsers}
            className="flex items-center space-x-2 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
          >
            <Download size={16} />
            <span>Export</span>
          </button>
          <button 
            onClick={refreshData}
            className="flex items-center space-x-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
          >
            <RefreshCw size={16} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full">
            <thead className="bg-slate-50 border-b border-slate-200">
              <tr>
                {['ID', 'Email', 'Role', 'Created', 'Last Login', 'Actions'].map((header, index) => {
                  const field = ['id', 'email', 'role', 'created_at', 'last_login', 'actions'][index];
                  return (
                    <th
                      key={header}
                      className="px-6 py-4 text-left text-sm font-semibold text-slate-700 cursor-pointer hover:bg-slate-100"
                      onClick={() => field !== 'actions' && sortUsers(field)}
                    >
                      <div className="flex items-center space-x-1">
                        <span>{header}</span>
                        {field !== 'actions' && sortField === field && (
                          <span className="text-blue-600">
                            {sortDirection === 'asc' ? '↑' : '↓'}
                          </span>
                        )}
                      </div>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredUsers.map((user) => (
                <tr key={user.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-6 py-4 text-sm text-slate-900">{user.id}</td>
                  <td className="px-6 py-4 text-sm text-slate-900">{user.email}</td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex px-2 py-1 text-xs font-medium rounded-full ${
                      user.role === 'admin' ? 'bg-purple-100 text-purple-800' : 'bg-blue-100 text-blue-800'
                    }`}>
                      {user.role}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm text-slate-600">{user.created_at}</td>
                  <td className="px-6 py-4 text-sm text-slate-600">{user.last_login}</td>
                  <td className="px-6 py-4 text-sm text-slate-600">
                    <div className="flex items-center space-x-2">
                      <button
                        onClick={async () => { try { await adminAPI.banUser(user.id); } catch (e) { setError(e.message); } }}
                        className="px-2 py-1 text-xs bg-yellow-100 text-yellow-800 rounded hover:bg-yellow-200"
                      >Ban</button>
                      <button
                        onClick={async () => { try { await adminAPI.unbanUser(user.id); } catch (e) { setError(e.message); } }}
                        className="px-2 py-1 text-xs bg-green-100 text-green-800 rounded hover:bg-green-200"
                      >Unban</button>
                      <button
                        onClick={async () => { if (window.confirm('Permanently delete this user?')) { try { await adminAPI.hardDeleteUser(user.id); } catch (e) { setError(e.message); } } }}
                        className="px-2 py-1 text-xs bg-red-100 text-red-800 rounded hover:bg-red-200"
                      >Delete</button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const renderSystemHealth = () => (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">System Health</h2>
          <p className="text-sm text-slate-600 mt-1">
            Last updated: {lastUpdated.toLocaleTimeString()} • Auto-refresh: 30s
          </p>
        </div>
        <button 
          onClick={refreshSystemHealth}
          className="flex items-center space-x-2 px-4 py-2 bg-green-600 text-white rounded-lg hover:bg-green-700 transition-colors"
        >
          <RefreshCw size={16} />
          <span>Refresh</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-blue-100 rounded-lg flex items-center justify-center">
                <Server className="w-5 h-5 text-blue-600" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900">API Health</h3>
                <p className="text-sm text-slate-600">Response Time</p>
              </div>
            </div>
            <div className={`flex items-center space-x-1 px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(systemHealth?.api?.status || 'unknown')}`}>
              {getStatusIcon(systemHealth?.api?.status || 'unknown')}
              <span>{systemHealth?.api?.status === 'healthy' ? 'Healthy' : systemHealth?.api?.status || 'Unknown'}</span>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Uptime</span>
              <span className="font-medium">{systemHealth?.api?.uptime || 'Loading...'}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Response</span>
              <span className="font-medium">{systemHealth?.api?.response_time || 'Loading...'}</span>
            </div>
          </div>
        </div>

        <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-green-100 rounded-lg flex items-center justify-center">
                <Database className="w-5 h-5 text-green-600" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900">MongoDB</h3>
                <p className="text-sm text-slate-600">Document Store</p>
              </div>
            </div>
            <div className={`flex items-center space-x-1 px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(systemHealth?.mongodb?.status || 'unknown')}`}>
              {getStatusIcon(systemHealth?.mongodb?.status || 'unknown')}
              <span>{systemHealth?.mongodb?.status === 'healthy' ? 'Connected' : systemHealth?.mongodb?.status || 'Unknown'}</span>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Connections</span>
              <span className="font-medium">{systemHealth?.mongodb?.connections || 'Loading...'}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Last Check</span>
              <span className="font-medium">{systemHealth?.mongodb?.last_check ? new Date(systemHealth.mongodb.last_check).toLocaleTimeString() : 'Loading...'}</span>
            </div>
          </div>
        </div>

        <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-purple-100 rounded-lg flex items-center justify-center">
                <Database className="w-5 h-5 text-purple-600" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900">SQLite</h3>
                <p className="text-sm text-slate-600">User Database</p>
              </div>
            </div>
            <div className={`flex items-center space-x-1 px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(systemHealth?.sqlite?.status || 'unknown')}`}>
              {getStatusIcon(systemHealth?.sqlite?.status || 'unknown')}
              <span>{systemHealth?.sqlite?.status === 'healthy' ? 'Active' : systemHealth?.sqlite?.status || 'Unknown'}</span>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Size</span>
              <span className="font-medium">{systemHealth?.sqlite?.size || 'Loading...'}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Users</span>
              <span className="font-medium">{systemHealth?.sqlite?.user_count || 'Loading...'}</span>
            </div>
          </div>
        </div>

        <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-orange-100 rounded-lg flex items-center justify-center">
                <Clock className="w-5 h-5 text-orange-600" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900">Server</h3>
                <p className="text-sm text-slate-600">System Resources</p>
              </div>
            </div>
            <div className={`flex items-center space-x-1 px-2 py-1 rounded-full text-xs font-medium ${getStatusColor(systemHealth?.server?.status || 'unknown')}`}>
              {getStatusIcon(systemHealth?.server?.status || 'unknown')}
              <span>{systemHealth?.server?.status === 'healthy' ? 'Online' : systemHealth?.server?.status || 'Unknown'}</span>
            </div>
          </div>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Uptime</span>
              <span className="font-medium">{systemHealth?.server?.uptime || 'Loading...'}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">CPU</span>
              <span className="font-medium">{systemHealth?.server?.cpu || 'Loading...'}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Memory</span>
              <span className="font-medium">{systemHealth?.server?.memory || 'Loading...'}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-600">Disk</span>
              <span className="font-medium">{systemHealth?.server?.disk || 'Loading...'}</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  const renderDocuments = () => (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-slate-900">Documents Overview</h2>
      
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center space-x-4">
            <div className="w-12 h-12 bg-blue-100 rounded-xl flex items-center justify-center">
              <FileText className="w-6 h-6 text-blue-600" />
            </div>
            <div>
              <p className="text-sm text-slate-600">Total Documents</p>
              <p className="text-2xl font-bold text-slate-900">{documentsStats.total_documents.toLocaleString()}</p>
            </div>
          </div>
        </div>

        <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center space-x-4">
            <div className="w-12 h-12 bg-green-100 rounded-xl flex items-center justify-center">
              <ScrollText className="w-6 h-6 text-green-600" />
            </div>
            <div>
              <p className="text-sm text-slate-600">Total Pages</p>
              <p className="text-2xl font-bold text-slate-900">{documentsStats.total_pages.toLocaleString()}</p>
            </div>
          </div>
        </div>

        <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center space-x-4">
            <div className="w-12 h-12 bg-purple-100 rounded-xl flex items-center justify-center">
              <Database className="w-6 h-6 text-purple-600" />
            </div>
            <div>
              <p className="text-sm text-slate-600">Storage Used</p>
              <p className="text-2xl font-bold text-slate-900">{documentsStats.storage_used}</p>
            </div>
          </div>
        </div>
      </div>

      <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-sm border border-slate-200 p-6">
        <h3 className="text-lg font-semibold text-slate-900 mb-4">OCR Processing Queue</h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="text-center p-4 bg-green-50 rounded-xl">
            <div className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center mx-auto mb-2">
              <CheckCircle className="w-4 h-4 text-white" />
            </div>
            <p className="text-2xl font-bold text-green-600">{documentsStats.ocr_completed}</p>
            <p className="text-sm text-slate-600">Completed</p>
          </div>
          <div className="text-center p-4 bg-yellow-50 rounded-xl">
            <div className="w-8 h-8 bg-yellow-500 rounded-full flex items-center justify-center mx-auto mb-2">
              <Clock className="w-4 h-4 text-white" />
            </div>
            <p className="text-2xl font-bold text-yellow-600">{documentsStats.ocr_pending}</p>
            <p className="text-sm text-slate-600">Pending</p>
          </div>
          <div className="text-center p-4 bg-red-50 rounded-xl">
            <div className="w-8 h-8 bg-red-500 rounded-full flex items-center justify-center mx-auto mb-2">
              <XCircle className="w-4 h-4 text-white" />
            </div>
            <p className="text-2xl font-bold text-red-600">{documentsStats.ocr_failed}</p>
            <p className="text-sm text-slate-600">Failed</p>
          </div>
        </div>
      </div>
    </div>
  );

  const renderLogs = () => (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-slate-900">Recent API Logs</h2>
      
      <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        <div className="max-h-96 overflow-y-auto">
          <table className="w-full">
            <thead className="bg-slate-50 border-b border-slate-200 sticky top-0">
              <tr>
                <th className="px-6 py-4 text-left text-sm font-semibold text-slate-700">Method</th>
                <th className="px-6 py-4 text-left text-sm font-semibold text-slate-700">Endpoint</th>
                <th className="px-6 py-4 text-left text-sm font-semibold text-slate-700">Status</th>
                <th className="px-6 py-4 text-left text-sm font-semibold text-slate-700">IP Address</th>
                <th className="px-6 py-4 text-left text-sm font-semibold text-slate-700">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50 transition-colors">
                  <td className="px-6 py-4">
                    <span className={`inline-flex px-2 py-1 text-xs font-medium rounded ${
                      log.method === 'GET' ? 'bg-blue-100 text-blue-800' :
                      log.method === 'POST' ? 'bg-green-100 text-green-800' :
                      log.method === 'PUT' ? 'bg-yellow-100 text-yellow-800' :
                      'bg-red-100 text-red-800'
                    }`}>
                      {log.method}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm font-mono text-slate-900">{log.endpoint}</td>
                  <td className="px-6 py-4">
                    <span className={`inline-flex px-2 py-1 text-xs font-medium rounded ${getHttpStatusColor(log.status)}`}>
                      {log.status}
                    </span>
                  </td>
                  <td className="px-6 py-4 text-sm font-mono text-slate-600">{log.ip}</td>
                  <td className="px-6 py-4 text-sm text-slate-600">{log.timestamp}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );

  const renderConfig = () => (
    <div className="space-y-6">
      <h2 className="text-2xl font-bold text-slate-900">System Configuration</h2>
      
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-sm border border-slate-200 p-6">
          <h3 className="text-lg font-semibold text-slate-900 mb-4">Environment</h3>
          <div className="space-y-3">
            <div className="flex justify-between items-center">
              <span className="text-slate-600">Environment</span>
              <span className={`px-2 py-1 text-xs font-medium rounded-full ${
                config.environment === 'production' ? 'bg-green-100 text-green-800' : 'bg-yellow-100 text-yellow-800'
              }`}>
                {config.environment}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">AI Model</span>
              <span className="font-medium">{config.ai_model}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Version</span>
              <span className="font-medium">{config.version}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Build</span>
              <span className="font-mono text-sm">{config.build}</span>
            </div>
          </div>
        </div>

        <div className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-sm border border-slate-200 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-slate-900">API Keys</h3>
            <button
              onClick={() => setShowApiKeys(!showApiKeys)}
              className="flex items-center space-x-2 px-3 py-1 text-sm text-slate-600 hover:text-slate-900 transition-colors"
            >
              {showApiKeys ? <EyeOff size={16} /> : <Eye size={16} />}
              <span>{showApiKeys ? 'Hide' : 'Show'}</span>
            </button>
          </div>
          <div className="space-y-3">
            {Object.entries(config.api_keys).map(([key, value]) => (
              <div key={key} className="flex justify-between items-center">
                <span className="text-slate-600 capitalize">{key.replace('_', ' ')}</span>
                <span className="font-mono text-sm bg-slate-100 px-2 py-1 rounded">
                  {showApiKeys ? value : '*********************'}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );

  const renderContent = () => {
    switch (activeSection) {
      case 'users': return renderUserManagement();
      case 'system': return renderSystemHealth();
      case 'documents': return renderDocuments();
      case 'logs': return renderLogs();
      case 'config': return renderConfig();
      default: return renderUserManagement();
    }
  };

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-100 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
          <p className="text-slate-600">Loading admin dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 via-blue-50 to-indigo-100">
      {/* Error Banner */}
      {error && (
        <div className="bg-red-50 border-l-4 border-red-400 p-4 mb-4 mx-4 mt-4 rounded-r-lg">
          <div className="flex">
            <div className="flex-shrink-0">
              <AlertCircle className="h-5 w-5 text-red-400" />
            </div>
            <div className="ml-3">
              <p className="text-sm text-red-700">{error}</p>
              <button 
                onClick={() => setError(null)}
                className="text-red-600 hover:text-red-800 text-sm underline ml-2"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}
      
      <div className="flex">
        {/* Sidebar */}
        <div className="w-64 bg-white/80 backdrop-blur-sm border-r border-slate-200 min-h-screen">
          <div className="p-6">
            <div className="flex items-center space-x-3 mb-8">
              <div className="w-10 h-10 bg-gradient-to-r from-slate-600 to-slate-800 rounded-xl flex items-center justify-center">
                <Shield className="w-6 h-6 text-white" />
              </div>
              <div>
                <h1 className="text-lg font-bold text-slate-900">Admin Console</h1>
                <p className="text-xs text-slate-600">LexiFlow AI</p>
              </div>
            </div>

            <nav className="space-y-2">
              {sidebarItems.map((item) => (
                <button
                  key={item.id}
                  onClick={() => setActiveSection(item.id)}
                  className={`w-full flex items-center space-x-3 px-4 py-3 rounded-lg text-left transition-colors ${
                    activeSection === item.id
                      ? 'bg-blue-100 text-blue-700 border border-blue-200'
                      : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                  }`}
                >
                  <item.icon size={18} />
                  <span className="font-medium">{item.label}</span>
                </button>
              ))}
            </nav>

            <div className="mt-8 pt-8 border-t border-slate-200">
              <button
                onClick={handleLogout}
                className="w-full flex items-center space-x-3 px-4 py-3 text-red-600 hover:bg-red-50 rounded-lg transition-colors"
              >
                <LogOut size={18} />
                <span className="font-medium">Logout</span>
              </button>
            </div>
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1 p-8">
          <motion.div
            key={activeSection}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.3 }}
          >
            {renderContent()}
          </motion.div>
        </div>
      </div>
    </div>
  );
};

export default AdminDashboard;
