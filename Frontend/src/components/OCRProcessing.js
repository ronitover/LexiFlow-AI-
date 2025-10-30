import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  FileText, 
  X, 
  Eye,
  Check
} from 'lucide-react';
// Using Tailwind CSS for styling

const OCRProcessing = () => {
  const navigate = useNavigate();
  const location = useLocation();
  
  // Get PDF data from navigation state or use mock data
  const pdfData = useMemo(() => location.state?.pdf || {
    id: 1,
    title: 'Scanned Document.pdf',
    pages: 12,
    size: '4.2 MB'
  }, [location.state?.pdf]);

  const [progress, setProgress] = useState(0);
  const [currentStep, setCurrentStep] = useState(0);
  const [isComplete, setIsComplete] = useState(false);

  // Professional processing steps with Apple-style messaging
  const processingSteps = [
    { message: "Analyzing document structure", subtext: "Identifying text regions and layout" },
    { message: "Extracting content", subtext: "Processing pages and images" },
    { message: "Applying optical recognition", subtext: "Converting images to searchable text" },
    { message: "Optimizing for readability", subtext: "Enhancing text flow and formatting" },
    { message: "Finalizing document", subtext: "Preparing enhanced reading experience" },
    { message: "Ready to read", subtext: "Your document has been optimized" }
  ];

  // Auto-start processing with Swiggy-style progress
  useEffect(() => {
    const totalDuration = 3000; // 3 seconds total
    const stepDuration = totalDuration / processingSteps.length;
    
    const progressTimer = setInterval(() => {
      setProgress(prev => {
        const newProgress = prev + (100 / (totalDuration / 100));
        if (newProgress >= 100) {
          clearInterval(progressTimer);
          setIsComplete(true);
          // Auto-navigate to reader after completion
          setTimeout(() => {
            navigate(`/reader/${pdfData.id}`, { 
              state: { 
                pdf: pdfData, 
                mode: 'reflow',
                ocrComplete: true 
              } 
            });
          }, 1000);
          return 100;
        }
        return newProgress;
      });
    }, 100);

    // Update step messages
    const stepTimer = setInterval(() => {
      setCurrentStep(prev => {
        const newStep = prev + 1;
        if (newStep >= processingSteps.length) {
          clearInterval(stepTimer);
          return processingSteps.length - 1;
        }
        return newStep;
      });
    }, stepDuration);

    return () => {
      clearInterval(progressTimer);
      clearInterval(stepTimer);
    };
  }, [pdfData, navigate, processingSteps.length]);

  const currentStepData = processingSteps[currentStep] || processingSteps[0];

  const handleCancel = () => {
    navigate('/dashboard');
  };

  const handleContinueOriginal = () => {
    navigate(`/reader/${pdfData.id}`, { 
      state: { 
        pdf: pdfData, 
        mode: 'original' 
      } 
    });
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      <div className="max-w-4xl mx-auto p-4">
        {/* Header */}
        <motion.div 
          className="bg-white/80 backdrop-blur-sm rounded-2xl shadow-xl border border-white/20 p-6 mb-8"
          initial={{ opacity: 0, y: -20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.5 }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <div className="w-12 h-12 bg-gradient-to-r from-blue-500 to-purple-600 rounded-xl flex items-center justify-center shadow-lg">
                <FileText className="text-white" size={24} />
              </div>
              <div>
                <h1 className="text-xl font-bold text-slate-900">{pdfData.title}</h1>
                <p className="text-slate-500 text-sm">{pdfData.pages} pages • {pdfData.size}</p>
              </div>
            </div>
            <button 
              className="w-10 h-10 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center justify-center transition-colors"
              onClick={handleCancel}
              aria-label="Close OCR processing"
            >
              <X size={20} className="text-slate-600" />
            </button>
          </div>
        </motion.div>

        {/* Main Content - Modern Processing Interface */}
        <div className="flex justify-center">
          <motion.div 
            className="w-full max-w-2xl"
            initial={{ opacity: 0, y: 30, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
          >
            {/* Glass Card */}
            <div className="bg-white/70 backdrop-blur-xl rounded-3xl shadow-2xl border border-white/30 p-12 text-center">
              {/* Animated Processing Indicator */}
              <div className="flex justify-center mb-8">
                <div className="relative">
                  <motion.div 
                    className="w-24 h-24 bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500 rounded-full flex items-center justify-center shadow-2xl"
                    animate={{ 
                      scale: isComplete ? [1, 1.1, 1] : [1, 1.05, 1],
                      rotate: isComplete ? 0 : 360
                    }}
                    transition={{ 
                      scale: {
                        duration: isComplete ? 0.6 : 2,
                        repeat: isComplete ? 0 : Infinity,
                        ease: "easeInOut"
                      },
                      rotate: {
                        duration: 3,
                        repeat: isComplete ? 0 : Infinity,
                        ease: "linear"
                      }
                    }}
                  >
                    {isComplete ? (
                      <Check size={32} className="text-white" strokeWidth={3} />
                    ) : (
                      <FileText size={32} className="text-white" />
                    )}
                  </motion.div>
                  {/* Glow effect */}
                  <div className="absolute inset-0 bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500 rounded-full blur-xl opacity-30 animate-pulse" />
                </div>
              </div>

              {/* Current Step Message */}
              <motion.div 
                key={currentStep}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.5, ease: "easeOut" }}
                className="mb-8"
              >
                <h2 className="text-2xl font-bold text-slate-900 mb-2">{currentStepData.message}</h2>
                <p className="text-slate-600">{currentStepData.subtext}</p>
              </motion.div>

              {/* Progress Bar */}
              <div className="mb-8">
                <div className="relative w-full h-3 bg-slate-200 rounded-full overflow-hidden">
                  <motion.div 
                    className="absolute top-0 left-0 h-full bg-gradient-to-r from-blue-500 via-purple-500 to-pink-500 rounded-full"
                    initial={{ width: 0 }}
                    animate={{ width: `${progress}%` }}
                    transition={{ duration: 0.4, ease: [0.25, 0.46, 0.45, 0.94] }}
                  />
                  {/* Shimmer effect */}
                  <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/30 to-transparent animate-pulse" />
                </div>
                <div className="flex justify-between mt-3 text-sm">
                  <span className="text-slate-600 font-medium">Processing</span>
                  <span className="text-slate-900 font-bold">{Math.round(progress)}%</span>
                </div>
              </div>

              {/* Step Indicators - Clean minimal design */}
              <div className="flex justify-center space-x-2 mb-8">
                {processingSteps.map((step, index) => (
                  <motion.div
                    key={index}
                    className={`w-2 h-2 rounded-full transition-all duration-500 ${
                      index <= currentStep 
                        ? index < currentStep 
                          ? 'bg-green-500' 
                          : 'bg-blue-500 animate-pulse'
                        : 'bg-slate-300'
                    }`}
                    initial={{ opacity: 0, scale: 0.5 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: index * 0.1, duration: 0.4 }}
                  />
                ))}
              </div>

              {/* Completion State */}
              {isComplete && (
                <motion.div 
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.6, ease: "easeOut" }}
                  className="text-center"
                >
                  <div className="inline-flex items-center space-x-2 px-4 py-2 bg-green-100 text-green-800 rounded-full font-medium">
                    <Check size={16} />
                    <span>Opening enhanced document</span>
                  </div>
                </motion.div>
              )}
            </div>
          </motion.div>
        </div>

        {/* Action Buttons */}
        {!isComplete && (
          <motion.div 
            className="flex justify-center space-x-4 mt-8"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.5, delay: 0.3 }}
          >
            <button 
              className="inline-flex items-center space-x-2 px-6 py-3 bg-white/80 backdrop-blur-sm text-slate-700 rounded-xl font-medium border border-slate-300 hover:bg-white hover:shadow-lg transition-all duration-200"
              onClick={handleContinueOriginal}
            >
              <Eye size={16} />
              <span>Skip & View Original</span>
            </button>
            
            <button 
              className="inline-flex items-center space-x-2 px-6 py-3 bg-red-500 hover:bg-red-600 text-white rounded-xl font-medium shadow-lg hover:shadow-xl transition-all duration-200"
              onClick={handleCancel}
            >
              <X size={16} />
              <span>Cancel</span>
            </button>
          </motion.div>
        )}
      </div>
    </div>
  );
};

export default OCRProcessing;
