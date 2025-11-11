const API_BASE_URL = process.env.REACT_APP_API_URL || 'http://localhost:8000';

class AdminAPI {
  constructor() {
    this.baseURL = API_BASE_URL;
  }

  async request(endpoint, options = {}) {
    const url = `${this.baseURL}${endpoint}`;
    const config = {
      headers: {
        'Content-Type': 'application/json',
        ...options.headers,
      },
      ...options,
    };

    // Add admin authentication if available
    const isAdmin = localStorage.getItem('isAdmin');
    if (isAdmin) {
      config.headers['X-Admin-Auth'] = 'true';
      config.headers['X-Admin-Email'] = localStorage.getItem('adminEmail');
    }

    try {
      const response = await fetch(url, config);
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      return await response.json();
    } catch (error) {
      console.error('Admin API request failed:', error);
      // Surface the error to the caller; do not return dummy data
      throw error;
    }
  }

  // User Management APIs
  async getUsers() {
    return await this.request('/api/admin/users');
  }

  async updateUser(userId, userData) {
    return await this.request(`/api/admin/users/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(userData),
    });
  }

  async deleteUser(userId) {
    return await this.request(`/api/admin/users/${userId}`, {
      method: 'DELETE',
    });
  }

  async banUser(userId) {
    return await this.request(`/api/admin/users/${userId}/ban`, { method: 'POST' });
  }

  async unbanUser(userId) {
    return await this.request(`/api/admin/users/${userId}/unban`, { method: 'POST' });
  }

  async hardDeleteUser(userId) {
    return await this.request(`/api/admin/users/${userId}/hard`, { method: 'DELETE' });
  }

  // System Health APIs
  async getSystemHealth() {
    const [apiHealth, mongoHealth, sqliteHealth, serverHealth] = await Promise.all([
      this.request('/health'),
      this.request('/api/admin/health/mongodb'),
      this.request('/api/admin/health/sqlite'),
      this.request('/api/admin/health/server')
    ]);

    return {
      api: apiHealth,
      mongodb: mongoHealth,
      sqlite: sqliteHealth,
      server: serverHealth
    };
  }

  // Documents APIs
  async getDocumentStats() {
    return await this.request('/api/admin/documents/stats');
  }

  async getDocuments(page = 1, limit = 50) {
    return await this.request(`/api/admin/documents?page=${page}&limit=${limit}`);
  }

  // Logs APIs
  async getLogs(limit = 100) {
    return await this.request(`/api/admin/logs?limit=${limit}`);
  }

  // Configuration APIs
  async getConfig() {
    return await this.request('/api/admin/config');
  }

  async updateConfig(configData) {
    return await this.request('/api/admin/config', {
      method: 'PUT',
      body: JSON.stringify(configData),
    });
  }

  // Analytics APIs
  async getAnalytics(timeframe = '7d') {
    return await this.request(`/api/admin/analytics?timeframe=${timeframe}`);
  }

  // Export APIs
  async exportUsers(format = 'csv') {
    try {
      const response = await fetch(`${this.baseURL}/api/admin/export/users?format=${format}`, {
        headers: {
          'X-Admin-Auth': 'true',
          'X-Admin-Email': localStorage.getItem('adminEmail')
        }
      });
      
      if (!response.ok) throw new Error('Export failed');
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `users_export_${new Date().toISOString().split('T')[0]}.${format}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error('Export failed:', error);
      throw error;
    }
  }

  async exportLogs(format = 'csv') {
    try {
      const response = await fetch(`${this.baseURL}/api/admin/export/logs?format=${format}`, {
        headers: {
          'X-Admin-Auth': 'true',
          'X-Admin-Email': localStorage.getItem('adminEmail')
        }
      });
      
      if (!response.ok) throw new Error('Export failed');
      
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `logs_export_${new Date().toISOString().split('T')[0]}.${format}`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch (error) {
      console.error('Export failed:', error);
      throw error;
    }
  }
}

export const adminAPI = new AdminAPI();

export function openAdminWebSocket(stream) {
  const url = new URL(`${API_BASE_URL}/api/admin/ws`);
  url.protocol = url.protocol.replace('http', 'ws');
  url.searchParams.set('stream', stream);
  return new WebSocket(url.toString());
}
