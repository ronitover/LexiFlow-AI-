import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Upload, X, CheckCircle, AlertCircle, Clock, FileText } from 'lucide-react';
import { pdfAPI } from '../services/api';

const AsyncUpload = ({ onClose, onSuccess }) => {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [taskId, setTaskId] = useState(null);
  const [progress, setProgress] = useState(0);
  const [status, setStatus] = useState('idle');
  const [currentStep, setCurrentStep] = useState('');
  const [estimatedTime, setEstimatedTime] = useState(null);
  const [error, setError] = useState(null);
  const navigate = useNavigate();

  // Poll for progress updates
  useEffect(() => {
    let interval;
    
    if (taskId && status !== 'completed' && status !== 'failed' && status !== 'cancelled') {
      interval = setInterval(async () => {
        try {
          const response = await pdfAPI.getProcessingStatus(taskId);
          const taskStatus = response.data;
          
          setProgress(taskStatus.progress || 0);
          setStatus(taskStatus.status);
          setCurrentStep(taskStatus.current_step || '');
          setEstimatedTime(taskStatus.estimated_remaining);
          
          if (taskStatus.status === 'completed') {
            // Get the result and save to database
            try {
              const resultResponse = await pdfAPI.getProcessingResult(taskId);
              const document = resultResponse.data;
              
              if (onSuccess) {
                onSuccess(document);
              }
              
              // Navigate to the reader
              navigate(`/reader/${document.document_id}`);
            } catch (resultError) {
              console.error('Failed to get processing result:', resultError);
              setError('Failed to save processed document');
              setStatus('failed');
            }
          } else if (taskStatus.status === 'failed') {
            setError(taskStatus.error_message || 'Processing failed');
          }
          
        } catch (error) {
          // Be tolerant to transient errors during polling; keep polling unless unauthorized
          if (error?.response?.status === 401 || error?.response?.status === 403) {
            setError('Not authorized');
            setStatus('failed');
            return;
          }
          // For 404 or network hiccups, do nothing and continue polling
          return;
        }
      }, 1000); // Poll every second
    }
    
    return () => {
      if (interval) {
        clearInterval(interval);
      }
    };
  }, [taskId, status, onSuccess, navigate]);

  const handleFileSelect = (event) => {
    const selectedFile = event.target.files[0];
    if (selectedFile) {
      setFile(selectedFile);
      setError(null);
    }
  };

  const handleUpload = async () => {
    if (!file) return;

    setUploading(true);
    setError(null);
    setProgress(0);
    setStatus('queued');
    setCurrentStep('Preparing upload...');

    try {
      const response = await pdfAPI.uploadDocumentAsync(file);
      const data = response.data;
      
      setTaskId(data.task_id);
      setStatus('queued');
      setCurrentStep('Queued for processing');
      
    } catch (error) {
      console.error('Failed to upload document:', error);
      if (error.response?.status === 400) {
        setError(`Unsupported file format. ${error.response.data.detail || 'Please try a different file type.'}`);
      } else {
        setError('Failed to upload document. Please try again.');
      }
      setStatus('failed');
    } finally {
      setUploading(false);
    }
  };

  const handleCancel = async () => {
    if (taskId && (status === 'queued' || status === 'processing')) {
      try {
        await pdfAPI.cancelProcessingTask(taskId);
        setStatus('cancelled');
        setCurrentStep('Cancelled by user');
      } catch (error) {
        console.error('Failed to cancel task:', error);
      }
    }
    
    if (onClose) {
      onClose();
    }
  };

  const formatTime = (seconds) => {
    if (!seconds) return '';
    
    if (seconds < 60) {
      return `${seconds}s`;
    } else {
      const minutes = Math.floor(seconds / 60);
      const remainingSeconds = seconds % 60;
      return `${minutes}m ${remainingSeconds}s`;
    }
  };

  const getStatusIcon = () => {
    switch (status) {
      case 'completed':
        return <CheckCircle className="text-green-500" size={24} />;
      case 'failed':
        return <AlertCircle className="text-red-500" size={24} />;
      case 'cancelled':
        return <X className="text-gray-500" size={24} />;
      case 'processing':
      case 'queued':
        return <Clock className="text-blue-500" size={24} />;
      default:
        return <FileText className="text-gray-400" size={24} />;
    }
  };

  const getStatusColor = () => {
    switch (status) {
      case 'completed':
        return 'text-green-600';
      case 'failed':
        return 'text-red-600';
      case 'cancelled':
        return 'text-gray-600';
      case 'processing':
        return 'text-blue-600';
      case 'queued':
        return 'text-yellow-600';
      default:
        return 'text-gray-600';
    }
  };

  return (
    <div className="fixed inset-0 bg-black bg-opacity-50 flex items-center justify-center z-50">
      <div className="bg-white rounded-xl p-6 w-full max-w-md mx-4 shadow-2xl">
        <div className="flex items-center justify-between mb-6">
          <h2 className="text-xl font-semibold text-gray-900">Upload Document</h2>
          <button
            onClick={handleCancel}
            className="text-gray-400 hover:text-gray-600 transition-colors"
          >
            <X size={24} />
          </button>
        </div>

        {!file && !taskId && (
          <div className="space-y-4">
            <div className="border-2 border-dashed border-gray-300 rounded-lg p-8 text-center hover:border-blue-400 transition-colors">
              <input
                type="file"
                accept=".pdf,.docx,.doc,.txt,.md,.png,.jpg,.jpeg,.tiff,.bmp,.csv,.rtf"
                onChange={handleFileSelect}
                className="hidden"
                id="file-upload"
              />
              <label htmlFor="file-upload" className="cursor-pointer">
                <Upload className="mx-auto text-gray-400 mb-4" size={48} />
                <p className="text-gray-600 mb-2">Click to select a document</p>
                <p className="text-sm text-gray-500">
                  Supports PDF, Word, Images, Text files
                </p>
              </label>
            </div>
          </div>
        )}

        {file && !taskId && (
          <div className="space-y-4">
            <div className="flex items-center space-x-3 p-3 bg-gray-50 rounded-lg">
              <FileText className="text-blue-500" size={20} />
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">
                  {file.name}
                </p>
                <p className="text-xs text-gray-500">
                  {(file.size / 1024 / 1024).toFixed(2)} MB
                </p>
              </div>
            </div>

            {error && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                <p className="text-sm text-red-600">{error}</p>
              </div>
            )}

            <div className="flex space-x-3">
              <button
                onClick={() => setFile(null)}
                className="flex-1 px-4 py-2 text-gray-600 border border-gray-300 rounded-lg hover:bg-gray-50 transition-colors"
              >
                Choose Different File
              </button>
              <button
                onClick={handleUpload}
                disabled={uploading}
                className="flex-1 px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                {uploading ? 'Uploading...' : 'Upload & Process'}
              </button>
            </div>
          </div>
        )}

        {taskId && (
          <div className="space-y-4">
            <div className="flex items-center space-x-3 p-3 bg-gray-50 rounded-lg">
              {getStatusIcon()}
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">
                  {file?.name || 'Processing...'}
                </p>
                <p className={`text-xs ${getStatusColor()}`}>
                  {status.charAt(0).toUpperCase() + status.slice(1)}
                </p>
              </div>
            </div>

            {(status === 'processing' || status === 'queued') && (
              <div className="space-y-3">
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div
                    className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                
                <div className="flex justify-between text-xs text-gray-600">
                  <span>{progress.toFixed(1)}%</span>
                  {estimatedTime && (
                    <span>~{formatTime(estimatedTime)} remaining</span>
                  )}
                </div>

                <p className="text-sm text-gray-600 text-center">
                  {currentStep}
                </p>
              </div>
            )}

            {status === 'completed' && (
              <div className="text-center space-y-2">
                <p className="text-sm text-green-600 font-medium">
                  Processing completed successfully!
                </p>
                <p className="text-xs text-gray-500">
                  Redirecting to reader...
                </p>
              </div>
            )}

            {status === 'failed' && (
              <div className="space-y-3">
                <div className="p-3 bg-red-50 border border-red-200 rounded-lg">
                  <p className="text-sm text-red-600">{error}</p>
                </div>
                <button
                  onClick={() => {
                    setTaskId(null);
                    setFile(null);
                    setError(null);
                    setStatus('idle');
                  }}
                  className="w-full px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 transition-colors"
                >
                  Try Again
                </button>
              </div>
            )}

            {(status === 'queued' || status === 'processing') && (
              <button
                onClick={handleCancel}
                className="w-full px-4 py-2 text-red-600 border border-red-300 rounded-lg hover:bg-red-50 transition-colors"
              >
                Cancel Processing
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

export default AsyncUpload;
