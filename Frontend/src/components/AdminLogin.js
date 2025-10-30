import React, { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Eye, EyeOff, Shield, ArrowRight, Home } from 'lucide-react';
import { authAPI } from '../services/api';
// Using Tailwind CSS for styling

const AdminLogin = () => {
  const navigate = useNavigate();
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  });
  const [showPassword, setShowPassword] = useState(false);
  const [errors, setErrors] = useState({});
  const [isLoading, setIsLoading] = useState(false);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({
      ...prev,
      [name]: value
    }));
    // Clear error when user starts typing
    if (errors[name]) {
      setErrors(prev => ({
        ...prev,
        [name]: ''
      }));
    }
  };

  const validateForm = () => {
    const newErrors = {};

    if (!formData.email) {
      newErrors.email = 'Admin email is required';
    } else if (formData.email !== 'admin@lexiflow') {
      newErrors.email = 'Invalid admin email address';
    }

    if (!formData.password) {
      newErrors.password = 'Admin password is required';
    } else if (formData.password !== 'admin123') {
      newErrors.password = 'Invalid admin password';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    
    if (!validateForm()) return;

    setIsLoading(true);
    
    try {
      // Check hardcoded admin credentials
      if (formData.email === 'admin@lexiflow' && formData.password === 'admin123') {
        // Simulate loading time for better UX
        await new Promise(resolve => setTimeout(resolve, 1000));
        
        // Store admin session (you can use localStorage or context)
        localStorage.setItem('isAdmin', 'true');
        localStorage.setItem('adminEmail', 'admin@lexiflow');
        
        navigate('/admin/dashboard'); // Navigate to admin dashboard
      } else {
        throw new Error('Invalid admin credentials');
      }
    } catch (error) {
      console.error('Admin login failed:', error);
      setErrors({
        general: 'Access denied. Invalid administrator credentials.'
      });
    } finally {
      setIsLoading(false);
    }
  };

  const containerVariants = {
    hidden: { opacity: 0, y: 20 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.6,
        ease: 'easeOut'
      }
    }
  };

  const formVariants = {
    hidden: { opacity: 0, y: 30 },
    visible: {
      opacity: 1,
      y: 0,
      transition: {
        duration: 0.5,
        delay: 0.2,
        ease: 'easeOut'
      }
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-slate-900 flex flex-col justify-center py-12 sm:px-6 lg:px-8">
      {/* Back to Home Button */}
      <div className="absolute top-4 left-4">
        <Link 
          to="/" 
          className="flex items-center space-x-2 text-slate-400 hover:text-white transition-colors"
        >
          <Home size={20} />
          <span className="text-sm">Back to Home</span>
        </Link>
      </div>

      <motion.div
        className="sm:mx-auto sm:w-full sm:max-w-md"
        initial={{ opacity: 0, y: -20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5 }}
      >
        <div className="flex justify-center items-center space-x-3 mb-8">
          <div className="w-12 h-12 bg-gradient-to-r from-slate-600 to-slate-800 rounded-xl flex items-center justify-center border border-slate-600">
            <Shield className="w-7 h-7 text-slate-300" />
          </div>
          <span className="text-2xl font-bold text-white">Admin Portal</span>
        </div>
      </motion.div>

      <motion.div
        className="sm:mx-auto sm:w-full sm:max-w-md"
        variants={containerVariants}
        initial="hidden"
        animate="visible"
      >
        <motion.div
          className="bg-slate-800/50 backdrop-blur-xl py-8 px-4 shadow-2xl rounded-2xl sm:px-10 border border-slate-700"
          variants={formVariants}
          initial="hidden"
          animate="visible"
        >
          <div className="text-center mb-8">
            <h1 className="text-3xl font-bold text-white mb-2">Administrator Access</h1>
            <p className="text-slate-400">Sign in with your admin credentials</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-6">
            <div>
              <label htmlFor="email" className="block text-sm font-medium text-slate-300 mb-2">
                Admin Email
              </label>
              <input
                type="email"
                id="email"
                name="email"
                value={formData.email}
                onChange={handleChange}
                className={`w-full px-4 py-3 bg-slate-700/50 border rounded-lg focus:ring-2 focus:ring-slate-500 focus:border-transparent transition-all duration-200 text-white placeholder-slate-400 ${
                  errors.email ? 'border-red-500 bg-red-900/20' : 'border-slate-600'
                }`}
                placeholder="admin@lexiflow"
                autoComplete="email"
              />
              {errors.email && (
                <motion.span
                  className="text-red-400 text-sm mt-1 block"
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  {errors.email}
                </motion.span>
              )}
            </div>

            <div>
              <label htmlFor="password" className="block text-sm font-medium text-slate-300 mb-2">
                Admin Password
              </label>
              <div className="relative">
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="password"
                  name="password"
                  value={formData.password}
                  onChange={handleChange}
                  className={`w-full px-4 py-3 pr-12 bg-slate-700/50 border rounded-lg focus:ring-2 focus:ring-slate-500 focus:border-transparent transition-all duration-200 text-white placeholder-slate-400 ${
                    errors.password ? 'border-red-500 bg-red-900/20' : 'border-slate-600'
                  }`}
                  placeholder="Enter admin password"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-400 hover:text-slate-300 transition-colors"
                  onClick={() => setShowPassword(!showPassword)}
                  tabIndex={-1}
                >
                  {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
                </button>
              </div>
              {errors.password && (
                <motion.span
                  className="text-red-400 text-sm mt-1 block"
                  initial={{ opacity: 0, y: -10 }}
                  animate={{ opacity: 1, y: 0 }}
                >
                  {errors.password}
                </motion.span>
              )}
            </div>

            {errors.general && (
              <motion.div
                className="text-red-400 text-sm text-center p-3 bg-red-900/20 rounded-lg border border-red-800/30"
                initial={{ opacity: 0, y: -10 }}
                animate={{ opacity: 1, y: 0 }}
              >
                {errors.general}
              </motion.div>
            )}

            <motion.button
              type="submit"
              className={`w-full flex items-center justify-center space-x-2 py-3 px-4 rounded-lg font-semibold transition-all duration-200 ${
                isLoading 
                  ? 'bg-slate-600 cursor-not-allowed' 
                  : 'bg-gradient-to-r from-slate-600 to-slate-800 hover:from-slate-500 hover:to-slate-700 shadow-lg hover:shadow-xl border border-slate-600'
              } text-white`}
              disabled={isLoading}
              whileHover={{ scale: isLoading ? 1 : 1.02 }}
              whileTap={{ scale: isLoading ? 1 : 0.98 }}
            >
              {isLoading ? (
                <motion.div
                  className="w-5 h-5 border-2 border-white border-t-transparent rounded-full"
                  animate={{ rotate: 360 }}
                  transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
                />
              ) : (
                <>
                  <Shield size={18} />
                  <span>Admin Sign In</span>
                  <ArrowRight size={18} />
                </>
              )}
            </motion.button>
          </form>

          <div className="mt-8 text-center">
            <p className="text-slate-400 text-sm">
              Authorized personnel only. All access is monitored and logged.
            </p>
          </div>
        </motion.div>
      </motion.div>

      <div className="mt-8 text-center">
        <div className="flex justify-center items-center space-x-4 text-sm text-slate-500">
          <Link to="/terms" className="hover:text-slate-400 transition-colors">Terms of Service</Link>
          <span>•</span>
          <Link to="/privacy" className="hover:text-slate-400 transition-colors">Privacy Policy</Link>
        </div>
      </div>
    </div>
  );
};

export default AdminLogin;
