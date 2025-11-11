import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  FileText, 
  Upload, 
  Search, 
  User, 
  LayoutGrid, 
  List, 
  File,
  Eye,
  Download,
  X
} from 'lucide-react';
import { authAPI, pdfAPI } from '../services/api';
import AsyncUpload from './AsyncUpload';
import Profile from './Profile';
// Using Tailwind CSS for styling

const Dashboard = () => {
  const navigate = useNavigate();
  const [viewMode, setViewMode] = useState('grid');
  const [searchQuery, setSearchQuery] = useState('');
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [pdfs, setPdfs] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [showAsyncUpload, setShowAsyncUpload] = useState(false);
  const [showProfile, setShowProfile] = useState(false);

  const gradients = React.useMemo(() => [
    'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
    'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
    'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
    'linear-gradient(135deg, #43e97b 0%, #38f9d7 100%)',
    'linear-gradient(135deg, #fa709a 0%, #fee140 100%)',
    'linear-gradient(135deg, #a8edea 0%, #fed6e3 100%)',
  ], []);

  const formatDate = (dateString) => {
    const date = new Date(dateString);
    const now = new Date();
    const diffTime = Math.abs(now - date);
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    
    if (diffDays === 1) return 'Yesterday';
    if (diffDays < 7) return `${diffDays} days ago`;
    if (diffDays < 30) return `${Math.ceil(diffDays / 7)} weeks ago`;
    return date.toLocaleDateString();
  };

  const formatFileSize = (bytes) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const filteredPdfs = pdfs.filter(pdf =>
    pdf.title.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const fetchDocuments = async () => {
    try {
      // Fetch user's PDF documents
      const documents = await pdfAPI.getDocuments();
      const formattedDocs = documents.map((doc, index) => ({
        id: doc.id,
        title: doc.title,
        pages: doc.total_pages,
        date: formatDate(doc.uploaded_at),
        thumbnail: gradients[index % gradients.length],
        size: formatFileSize(doc.file_size)
      }));
      setPdfs(formattedDocs);
    } catch (error) {
      console.error('Failed to fetch documents:', error);
      const status = error?.response?.status || error?.status;
      if (status === 401) {
        authAPI.logout();
        navigate('/login');
      }
    }
  };

  useEffect(() => {
    const fetchData = async () => {
      if (!authAPI.isAuthenticated()) {
        navigate('/login');
        return;
      }

      try {
        const profile = await authAPI.getProfile();
        setUser(profile);
        
        // Fetch documents
        await fetchDocuments();
      } catch (error) {
        console.error('Failed to fetch data:', error);
        const status = error?.response?.status || error?.status;
        if (status === 401) {
          authAPI.logout();
          navigate('/login');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchData();
  }, [navigate, gradients]);

  const handleLogout = () => {
    authAPI.logout();
    navigate('/login');
  };

  const handleUpload = () => {
    // Create a file input element and trigger click
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = '.pdf,.docx,.doc,.txt,.md,.png,.jpg,.jpeg,.tiff,.bmp,.csv,.rtf';
    input.multiple = false;
    input.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      setUploading(true);
      try {
        console.log('Uploading file:', file.name);
        const response = await pdfAPI.upload(file);
        console.log('Upload response:', response);
        
        // Add the new document to the list
        const newDoc = {
          id: response.document_id,
          title: response.title,
          pages: response.total_pages,
          date: 'Just now',
          thumbnail: gradients[pdfs.length % gradients.length],
          size: formatFileSize(file.size)
        };
        setPdfs([newDoc, ...pdfs]);
        
        // Navigate to OCR processing
        navigate('/ocr-processing', { 
          state: { 
            pdf: newDoc 
          } 
        });
      } catch (error) {
        console.error('Failed to upload document:', error);
        if (error.response?.status === 400) {
          alert(`Unsupported file format. ${error.response.data.detail || 'Please try a different file type.'}`);
        } else {
          alert('Failed to upload document. Please try again.');
        }
      } finally {
        setUploading(false);
      }
    };
    input.click();
  };

  const handleViewPdf = (pdfId) => {
    const pdf = pdfs.find(p => p.id === pdfId);
    if (pdf) {
      // Navigate to OCR processing screen for scanned PDFs
      navigate('/ocr-processing', { 
        state: { 
          pdf: pdf 
        } 
      });
    }
  };



  const handleDownloadPdf = async (pdfId) => {
    try {
      console.log('Downloading PDF:', pdfId);
      // In a real implementation, you'd create a download endpoint
      // For now, we'll just show a message
      alert('Download functionality will be implemented with a dedicated endpoint');
    } catch (error) {
      console.error('Failed to download PDF:', error);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-50 to-blue-50">
      {/* Professional Header */}
      <header className="bg-white/80 backdrop-blur-sm border-b border-slate-200 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center space-x-4">
              <div className="flex items-center space-x-3">
                <div className="w-10 h-10 bg-gradient-to-r from-blue-600 to-purple-600 rounded-xl flex items-center justify-center shadow-lg">
                  <FileText size={24} className="text-white" />
                </div>
                <div className="flex flex-col">
                  <span className="text-xl font-bold text-slate-900">LexiFlow AI</span>
                  <span className="text-sm text-slate-500">Professional Document Processing</span>
                </div>
              </div>
            </div>
            
            <div className="flex items-center space-x-6">
              <div className="flex items-center space-x-4 text-sm">
                <div className="flex flex-col items-center">
                  <span className="text-2xl font-bold text-slate-900">{pdfs.length}</span>
                  <span className="text-slate-500">Documents</span>
                </div>
                <div className="w-px h-8 bg-slate-200" />
                <div className="flex flex-col items-center">
                  <span className="text-2xl font-bold text-slate-900">
                    {pdfs.reduce((total, pdf) => total + pdf.pages, 0)}
                  </span>
                  <span className="text-slate-500">Pages</span>
                </div>
              </div>
              
              <button 
                className="flex items-center space-x-2 px-4 py-2 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors duration-200"
                onClick={() => setShowProfile(true)}
              >
                <User size={18} className="text-slate-600" />
                <span className="text-slate-700 font-medium">Account</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Professional Toolbar */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between py-4">
            <div className="flex items-center space-x-4">
              <button 
                className={`flex items-center space-x-2 px-6 py-3 rounded-lg font-medium transition-all duration-200 ${
                  uploading 
                    ? 'bg-slate-100 text-slate-400 cursor-not-allowed' 
                    : 'bg-gradient-to-r from-blue-600 to-purple-600 text-white hover:from-blue-700 hover:to-purple-700 shadow-lg hover:shadow-xl transform hover:-translate-y-0.5'
                }`}
                onClick={() => setShowAsyncUpload(true)}
                disabled={uploading}
              >
                <Upload size={18} />
                <span>{uploading ? 'Processing...' : 'Upload Document'}</span>
              </button>
              
              <div className="w-px h-8 bg-slate-200" />
              
              <div className="relative">
                <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 text-slate-400" size={18} />
                <input
                  type="text"
                  placeholder="Search documents..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-10 pr-10 py-2 w-80 border border-slate-300 rounded-lg focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all duration-200"
                />
                {searchQuery && (
                  <button
                    className="absolute right-3 top-1/2 transform -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                    onClick={() => setSearchQuery('')}
                    title="Clear search"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            </div>

            <div className="flex items-center space-x-3">
              <span className="text-sm font-medium text-slate-700">View</span>
              <div className="flex bg-slate-100 rounded-lg p-1">
                <button
                  className={`p-2 rounded-md transition-all duration-200 ${
                    viewMode === 'grid' 
                      ? 'bg-white text-blue-600 shadow-sm' 
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                  onClick={() => setViewMode('grid')}
                  title="Grid view"
                >
                  <LayoutGrid size={16} />
                </button>
                <button
                  className={`p-2 rounded-md transition-all duration-200 ${
                    viewMode === 'list' 
                      ? 'bg-white text-blue-600 shadow-sm' 
                      : 'text-slate-500 hover:text-slate-700'
                  }`}
                  onClick={() => setViewMode('list')}
                  title="List view"
                >
                  <List size={16} />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {loading ? (
          <div className="flex justify-center items-center py-16">
            <motion.div
              className="w-8 h-8 border-4 border-blue-200 border-t-blue-600 rounded-full"
              animate={{ rotate: 360 }}
              transition={{ duration: 1, repeat: Infinity, ease: 'linear' }}
            />
          </div>
        ) : (
          <>
            <div className="mb-8">
              <h1 className="text-3xl font-bold text-slate-900 mb-2">
                Welcome, {user?.full_name || 'User'}!
              </h1>
              <p className="text-lg text-slate-600">Your Recent Documents</p>
            </div>

            {filteredPdfs.length === 0 ? (
              /* Empty State */
              <motion.div
                className="flex flex-col items-center justify-center py-16 text-center"
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.5 }}
              >
                <div className="w-16 h-16 bg-slate-100 rounded-full flex items-center justify-center mb-4">
                  <File size={32} className="text-slate-400" />
                </div>
                <h3 className="text-xl font-semibold text-slate-900 mb-2">No PDFs yet</h3>
                <p className="text-slate-600 max-w-md">Upload or drag your first PDF here to get started with AI-powered document processing</p>
              </motion.div>
            ) : (
              /* Content Grid/List */
              <AnimatePresence mode="wait">
                {viewMode === 'grid' ? (
                  <motion.div
                    key="grid"
                    className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6"
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -20 }}
                    transition={{ duration: 0.3 }}
                  >
                    {filteredPdfs.map((pdf) => (
                      <motion.div
                        key={pdf.id}
                        className="bg-white rounded-xl shadow-sm border border-slate-200 hover:shadow-lg hover:border-slate-300 transition-all duration-200 cursor-pointer overflow-hidden group"
                        whileHover={{ y: -4, transition: { duration: 0.2 } }}
                        whileTap={{ scale: 0.98 }}
                        initial={{ opacity: 0, scale: 0.9 }}
                        animate={{ opacity: 1, scale: 1 }}
                        transition={{ duration: 0.3 }}
                        onClick={() => handleViewPdf(pdf.id)}
                      >
                        <div className="p-6">
                          <div 
                            className="w-full h-32 rounded-lg mb-4 flex items-center justify-center"
                            style={{ background: pdf.thumbnail }}
                          >
                            <FileText size={32} className="text-white" />
                          </div>
                          <div className="space-y-3">
                            <h3 className="font-semibold text-slate-900 text-sm line-clamp-2 group-hover:text-blue-600 transition-colors">
                              {pdf.title}
                            </h3>
                            <div className="flex items-center justify-between text-xs text-slate-500">
                              <span>{pdf.pages} pages</span>
                              <span>{pdf.date}</span>
                            </div>
                            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
                              <span className="text-xs text-slate-400">{pdf.size}</span>
                              <div className="flex space-x-1">
                                <button 
                                  className="p-2 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors" 
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleViewPdf(pdf.id);
                                  }}
                                  title="View PDF"
                                >
                                  <Eye size={14} />
                                </button>
                                <button 
                                  className="p-2 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDownloadPdf(pdf.id);
                                  }}
                                  title="Download PDF"
                                >
                                  <Download size={14} />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </motion.div>
            ) : (
              <motion.div
                key="list"
                className="bg-white rounded-xl shadow-sm border border-slate-200 overflow-hidden"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ duration: 0.3 }}
              >
                <div className="grid grid-cols-12 gap-4 px-6 py-4 bg-slate-50 border-b border-slate-200 text-sm font-medium text-slate-700">
                  <div className="col-span-5">Name</div>
                  <div className="col-span-2">Pages</div>
                  <div className="col-span-2">Size</div>
                  <div className="col-span-2">Date</div>
                  <div className="col-span-1">Actions</div>
                </div>
                {filteredPdfs.map((pdf) => (
                  <motion.div
                    key={pdf.id}
                    className="grid grid-cols-12 gap-4 px-6 py-4 hover:bg-slate-50 border-b border-slate-100 last:border-b-0 cursor-pointer transition-colors"
                    whileHover={{ backgroundColor: '#f8fafc' }}
                    initial={{ opacity: 0, x: -20 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.3 }}
                    onClick={() => handleViewPdf(pdf.id)}
                  >
                    <div className="col-span-5 flex items-center space-x-3">
                      <div 
                        className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
                        style={{ background: pdf.thumbnail }}
                      >
                        <FileText size={16} className="text-white" />
                      </div>
                      <span className="font-medium text-slate-900 truncate">{pdf.title}</span>
                    </div>
                    <div className="col-span-2 flex items-center text-slate-600">{pdf.pages}</div>
                    <div className="col-span-2 flex items-center text-slate-600">{pdf.size}</div>
                    <div className="col-span-2 flex items-center text-slate-600">{pdf.date}</div>
                    <div className="col-span-1 flex items-center space-x-1">
                      <button 
                        className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition-colors"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleViewPdf(pdf.id);
                        }}
                        title="View PDF"
                      >
                        <Eye size={14} />
                      </button>
                      <button 
                        className="p-1.5 text-slate-400 hover:text-green-600 hover:bg-green-50 rounded-lg transition-colors"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDownloadPdf(pdf.id);
                        }}
                        title="Download PDF"
                      >
                        <Download size={14} />
                      </button>
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
            )}
          </>
        )}
      </main>

      {/* Async Upload Modal */}
      {showAsyncUpload && (
        <AsyncUpload
          onClose={() => setShowAsyncUpload(false)}
          onSuccess={(document) => {
            setShowAsyncUpload(false);
            // Refresh the documents list
            fetchDocuments();
          }}
        />
      )}

      {/* Profile Modal */}
      {showProfile && (
        <Profile
          isOpen={showProfile}
          onClose={() => setShowProfile(false)}
          onLogout={handleLogout}
        />
      )}

    </div>
  );
};

export default Dashboard;
