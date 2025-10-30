import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { motion } from 'framer-motion';
import { 
  FileText, 
  Upload, 
  Type, 
  Volume2, 
  Search, 
  MessageSquare, 
  BarChart3,
  Plus,
  Minus,
  Palette,
  BookOpen,
  Library,
  Eye,
  Zap,
  Shield,
  Globe,
  Brain,
  Target,
  Settings,
  Users,
  FileImage,
  FileSpreadsheet,
  FileType,
  Mic,
  Headphones,
  Focus,
  ChevronRight,
  CheckCircle,
  Star
} from 'lucide-react';
// Using Tailwind CSS for styling

const Home = () => {
  const [fontSize, setFontSize] = useState(16);
  const [dyslexiaMode, setDyslexiaMode] = useState(false);
  const [overlayColor, setOverlayColor] = useState('#ffffff');

  const features = [
    {
      icon: FileText,
      title: 'Multi-Format Support',
      description: 'PDF, Word, PowerPoint, Excel, Images, and Text files'
    },
    {
      icon: Brain,
      title: 'AI-Powered OCR',
      description: 'Advanced text recognition with multi-language support'
    },
    {
      icon: Search,
      title: 'Smart Search',
      description: 'Floating search with real-time highlighting and navigation'
    },
    {
      icon: Volume2,
      title: 'Text-to-Speech',
      description: 'Word-level highlighting with playback controls'
    },
    {
      icon: BookOpen,
      title: 'Reflow Mode',
      description: 'Adaptive text flow for better reading experience'
    },
    {
      icon: Focus,
      title: 'Focus Mode',
      description: 'Highlighted reading with distraction-free interface'
    },
    {
      icon: Type,
      title: 'Dyslexia Support',
      description: 'Enhanced fonts and readability features'
    },
    {
      icon: Eye,
      title: 'Customizable Themes',
      description: 'Multiple backgrounds and dark mode support'
    },
    {
      icon: MessageSquare,
      title: 'AI Chatbot',
      description: 'Ask questions about your documents'
    },
    {
      icon: BarChart3,
      title: 'Document Insights',
      description: 'AI-generated summaries and key points'
    },
    {
      icon: Settings,
      title: 'Accessibility',
      description: 'Font controls, zoom, and reading aids'
    },
    {
      icon: Shield,
      title: 'Secure Processing',
      description: 'Your documents stay private and secure'
    }
  ];

  const previewCards = [
    {
      type: 'library',
      title: 'Document Library',
      subtitle: 'Your Personal Collection',
      icon: Library,
      color: 'linear-gradient(135deg, #667eea 0%, #764ba2 100%)',
      items: ['Annual Report.pdf', 'Research Paper.docx', 'Manual.pptx', 'Data.xlsx']
    },
    {
      type: 'reader',
      title: 'AI Reader',
      subtitle: 'Intelligent Analysis',
      icon: FileText,
      color: 'linear-gradient(135deg, #f093fb 0%, #f5576c 100%)',
      items: ['Smart Summaries', 'Key Insights', 'Q&A Chat', 'Search Results']
    },
    {
      type: 'accessibility',
      title: 'Accessibility',
      subtitle: 'Inclusive Reading',
      icon: Target,
      color: 'linear-gradient(135deg, #4facfe 0%, #00f2fe 100%)',
      items: ['Dyslexia Mode', 'Text-to-Speech', 'Focus Mode', 'Custom Themes']
    }
  ];

  const dyslexiaFeatures = [
    {
      icon: Type,
      title: 'Dyslexia-Friendly Fonts',
      description: 'Specialized fonts designed to improve readability for dyslexic readers'
    },
    {
      icon: Eye,
      title: 'Visual Aids',
      description: 'Color overlays, spacing adjustments, and visual cues to reduce eye strain'
    },
    {
      icon: Volume2,
      title: 'Audio Support',
      description: 'Text-to-speech with word highlighting to reinforce visual reading'
    },
    {
      icon: Focus,
      title: 'Focus Mode',
      description: 'Distraction-free reading with highlighted text blocks and reduced clutter'
    },
    {
      icon: Settings,
      title: 'Customizable Settings',
      description: 'Adjustable font sizes, colors, and spacing to match individual needs'
    },
    {
      icon: CheckCircle,
      title: 'Research-Based',
      description: 'Features designed based on dyslexia research and accessibility guidelines'
    }
  ];

  const increaseFontSize = () => setFontSize(prev => Math.min(prev + 2, 24));
  const decreaseFontSize = () => setFontSize(prev => Math.max(prev - 2, 12));

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-blue-900 to-indigo-900 text-white">
      {/* Navigation Bar */}
      <nav className="bg-black/20 backdrop-blur-md border-b border-white/10 sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex items-center justify-between h-16">
            <div className="flex items-center space-x-3">
              <div className="w-10 h-10 bg-gradient-to-r from-blue-400 to-purple-400 rounded-xl flex items-center justify-center shadow-lg">
                <FileText className="w-6 h-6 text-white" />
              </div>
              <span className="text-xl font-bold text-white">LexiFlow</span>
            </div>
            <div className="flex items-center space-x-4">
              <Link to="/admin/login" className="text-xs px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-md font-medium transition-colors backdrop-blur-sm">
                Admin
              </Link>
              <Link to="/register" className="text-white/80 hover:text-white font-medium transition-colors">
                Create account
              </Link>
              <Link to="/login" className="bg-gradient-to-r from-blue-500 to-purple-500 text-white px-6 py-2 rounded-lg font-medium hover:from-blue-600 hover:to-purple-600 transition-all duration-200 shadow-lg hover:shadow-xl">
                Sign in
              </Link>
            </div>
          </div>
        </div>
      </nav>

      {/* Hero Section */}
      <section className="relative py-32 px-4 sm:px-6 lg:px-8 overflow-hidden">
        {/* 3D Background Elements */}
        <div className="absolute inset-0">
          <div className="absolute top-20 left-10 w-72 h-72 bg-blue-500/10 rounded-full blur-3xl transform rotate-12"></div>
          <div className="absolute bottom-20 right-10 w-96 h-96 bg-purple-500/10 rounded-full blur-3xl transform -rotate-12"></div>
          <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-80 h-80 bg-indigo-500/5 rounded-full blur-3xl"></div>
          
          {/* 3D Floating Elements */}
          <motion.div 
            className="absolute top-32 right-20 w-16 h-16 bg-gradient-to-r from-blue-400 to-purple-400 rounded-2xl opacity-20"
            animate={{ 
              y: [0, -20, 0],
              rotate: [0, 5, 0]
            }}
            transition={{ 
              duration: 4,
              repeat: Infinity,
              ease: "easeInOut"
            }}
          />
          <motion.div 
            className="absolute bottom-32 left-20 w-12 h-12 bg-gradient-to-r from-purple-400 to-pink-400 rounded-xl opacity-30"
            animate={{ 
              y: [0, 15, 0],
              rotate: [0, -5, 0]
            }}
            transition={{ 
              duration: 3,
              repeat: Infinity,
              ease: "easeInOut",
              delay: 1
            }}
          />
        </div>
        
        <div className="max-w-6xl mx-auto text-center relative z-10">
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8 }}
          >
            {/* Social Impact Badge */}
            <div className="inline-flex items-center space-x-2 bg-gradient-to-r from-blue-500/20 to-purple-500/20 backdrop-blur-sm border border-white/20 text-white px-6 py-3 rounded-full text-sm font-medium mb-8">
              <Target size={16} />
              <span>Solving Reading Accessibility Challenges</span>
            </div>
            
            <h1 className="text-6xl md:text-7xl font-bold text-white mb-8 leading-tight">
              Breaking Down <br />
              <span className="bg-gradient-to-r from-blue-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">
                Reading Barriers
              </span>
            </h1>
            
            <p className="text-2xl text-white/80 mb-12 max-w-4xl mx-auto leading-relaxed font-light">
              Empowering <span className="text-blue-300 font-semibold">dyslexic readers</span> through AI-powered intelligence 
              and research-based design.
            </p>
            
            <div className="flex flex-col sm:flex-row gap-6 justify-center mb-12">
              <Link to="/dashboard" className="group inline-flex items-center space-x-3 bg-gradient-to-r from-blue-500 to-purple-500 text-white px-10 py-5 rounded-2xl font-semibold hover:from-blue-600 hover:to-purple-600 transition-all duration-300 shadow-2xl hover:shadow-blue-500/25 transform hover:-translate-y-1">
                <BookOpen size={24} />
                <span>Start Reading</span>
                <ChevronRight size={20} className="group-hover:translate-x-1 transition-transform" />
              </Link>
              <button className="group inline-flex items-center space-x-3 bg-white/10 backdrop-blur-sm text-white px-10 py-5 rounded-2xl font-semibold border border-white/20 hover:bg-white/20 transition-all duration-300 shadow-xl hover:shadow-white/10">
                <Upload size={24} />
                <span>Upload Document</span>
              </button>
            </div>
          </motion.div>
        </div>
      </section>

      {/* Social Impact Section */}
      <section className="py-32 px-4 sm:px-6 lg:px-8 bg-gradient-to-br from-slate-800 via-blue-800 to-indigo-800 relative overflow-hidden">
        {/* 3D Background Elements */}
        <div className="absolute inset-0">
          {/* 3D Geometric Shapes */}
          <motion.div 
            className="absolute top-20 left-20 w-24 h-24 bg-gradient-to-r from-blue-400/20 to-purple-400/20 rounded-2xl transform rotate-45"
            animate={{ 
              rotate: [45, 405, 45],
              scale: [1, 1.1, 1]
            }}
            transition={{ 
              duration: 8,
              repeat: Infinity,
              ease: "easeInOut"
            }}
          />
          <motion.div 
            className="absolute bottom-32 right-32 w-16 h-16 bg-gradient-to-r from-purple-400/30 to-pink-400/30 rounded-full"
            animate={{ 
              y: [0, -30, 0],
              x: [0, 20, 0]
            }}
            transition={{ 
              duration: 6,
              repeat: Infinity,
              ease: "easeInOut",
              delay: 2
            }}
          />
          <motion.div 
            className="absolute top-1/2 right-20 w-20 h-20 bg-gradient-to-r from-indigo-400/20 to-blue-400/20 rounded-lg transform -rotate-12"
            animate={{ 
              rotate: [-12, 348, -12],
              scale: [1, 0.9, 1]
            }}
            transition={{ 
              duration: 5,
              repeat: Infinity,
              ease: "easeInOut",
              delay: 1
            }}
          />
        </div>
        
        <div className="max-w-6xl mx-auto relative z-10">
          <div className="text-center mb-16">
            <motion.div
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.8 }}
            >
              <div className="inline-flex items-center space-x-2 bg-gradient-to-r from-blue-500/20 to-purple-500/20 backdrop-blur-sm border border-white/20 text-white px-6 py-3 rounded-full text-sm font-medium mb-8">
                <Star size={16} />
                <span>Social Impact Mission</span>
              </div>
              <h2 className="text-5xl md:text-6xl font-bold text-white mb-8 leading-tight">
                Empowering <span className="bg-gradient-to-r from-blue-400 via-purple-400 to-pink-400 bg-clip-text text-transparent">Dyslexic Readers</span>
              </h2>
              <p className="text-xl text-white/80 max-w-3xl mx-auto leading-relaxed font-light">
                Making reading accessible for the <span className="text-blue-300 font-semibold">15-20% of people</span> who experience dyslexia 
                through research-based design and AI intelligence.
              </p>
            </motion.div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {dyslexiaFeatures.map((feature, index) => (
              <motion.div
                key={feature.title}
                className="bg-white/10 backdrop-blur-sm p-8 rounded-2xl border border-white/20 hover:bg-white/20 transition-all duration-300 group"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: index * 0.1 }}
                whileHover={{ scale: 1.02, y: -5 }}
              >
                <div className="w-16 h-16 bg-gradient-to-r from-blue-400 to-purple-400 rounded-2xl flex items-center justify-center mb-6 group-hover:shadow-lg group-hover:shadow-blue-400/25 transition-all duration-300">
                  <feature.icon size={28} className="text-white" />
                </div>
                <h3 className="text-xl font-semibold text-white mb-4">{feature.title}</h3>
                <p className="text-white/80 leading-relaxed">{feature.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Preview Cards */}
      <section className="py-32 px-4 sm:px-6 lg:px-8 bg-gradient-to-br from-slate-900 to-slate-800 relative overflow-hidden">
        {/* 3D Floating Cards */}
        <div className="absolute inset-0">
          <motion.div 
            className="absolute top-20 right-20 w-32 h-32 bg-gradient-to-r from-blue-500/10 to-purple-500/10 rounded-3xl transform rotate-12"
            animate={{ 
              rotate: [12, 372, 12],
              y: [0, -20, 0]
            }}
            transition={{ 
              duration: 7,
              repeat: Infinity,
              ease: "easeInOut"
            }}
          />
          <motion.div 
            className="absolute bottom-20 left-20 w-24 h-24 bg-gradient-to-r from-purple-500/15 to-pink-500/15 rounded-2xl transform -rotate-6"
            animate={{ 
              rotate: [-6, 354, -6],
              scale: [1, 1.05, 1]
            }}
            transition={{ 
              duration: 5,
              repeat: Infinity,
              ease: "easeInOut",
              delay: 1
            }}
          />
        </div>
        
        <div className="max-w-6xl mx-auto relative z-10">
          <h2 className="text-4xl font-bold text-center text-white mb-16">Experience LexiFlow</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {previewCards.map((card, index) => (
              <motion.div
                key={card.type}
                className="bg-white/10 backdrop-blur-sm rounded-3xl border border-white/20 overflow-hidden hover:bg-white/20 transition-all duration-300 group"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: index * 0.1 }}
                whileHover={{ scale: 1.02, y: -5 }}
              >
                <div 
                  className="p-8 text-white"
                  style={{ background: card.color }}
                >
                  <div className="flex items-center space-x-4">
                    <card.icon className="w-10 h-10" />
                    <div>
                      <h3 className="text-2xl font-semibold">{card.title}</h3>
                      <p className="text-white/80">{card.subtitle}</p>
                    </div>
                  </div>
                </div>
                <div className="p-8 space-y-4">
                  {card.items.map((item, idx) => (
                    <div key={idx} className="flex items-center space-x-3">
                      <div className="w-2 h-2 bg-blue-400 rounded-full" />
                      <span className="text-white/80">{item}</span>
                    </div>
                  ))}
                </div>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Features Grid */}
      <section className="py-32 px-4 sm:px-6 lg:px-8 bg-gradient-to-br from-indigo-900 via-purple-900 to-pink-900 relative overflow-hidden">
        {/* 3D Background Elements */}
        <div className="absolute inset-0">
          <motion.div 
            className="absolute top-20 right-20 w-64 h-64 bg-purple-500/10 rounded-full blur-3xl"
            animate={{ 
              scale: [1, 1.2, 1],
              opacity: [0.1, 0.2, 0.1]
            }}
            transition={{ 
              duration: 8,
              repeat: Infinity,
              ease: "easeInOut"
            }}
          />
          <motion.div 
            className="absolute bottom-20 left-20 w-80 h-80 bg-pink-500/10 rounded-full blur-3xl"
            animate={{ 
              scale: [1, 0.8, 1],
              opacity: [0.1, 0.15, 0.1]
            }}
            transition={{ 
              duration: 6,
              repeat: Infinity,
              ease: "easeInOut",
              delay: 2
            }}
          />
          
          {/* 3D Floating Icons */}
          <motion.div 
            className="absolute top-1/3 left-10 w-12 h-12 bg-gradient-to-r from-blue-400/20 to-purple-400/20 rounded-xl flex items-center justify-center"
            animate={{ 
              rotate: [0, 360],
              y: [0, -15, 0]
            }}
            transition={{ 
              duration: 10,
              repeat: Infinity,
              ease: "linear"
            }}
          >
            <Brain size={20} className="text-white/60" />
          </motion.div>
          <motion.div 
            className="absolute bottom-1/3 right-10 w-10 h-10 bg-gradient-to-r from-purple-400/20 to-pink-400/20 rounded-lg flex items-center justify-center"
            animate={{ 
              rotate: [0, -360],
              x: [0, 10, 0]
            }}
            transition={{ 
              duration: 8,
              repeat: Infinity,
              ease: "linear",
              delay: 1
            }}
          >
            <Zap size={16} className="text-white/60" />
          </motion.div>
        </div>
        
        <div className="max-w-6xl mx-auto relative z-10">
          <h2 className="text-4xl font-bold text-center text-white mb-16">Powerful Features</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-8">
            {features.map((feature, index) => (
              <motion.div
                key={feature.title}
                className="bg-white/10 backdrop-blur-sm p-8 rounded-2xl border border-white/20 hover:bg-white/20 transition-all duration-300 group"
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: index * 0.1 }}
                whileHover={{ scale: 1.02, y: -5 }}
              >
                <div className="w-16 h-16 bg-gradient-to-r from-blue-400 to-purple-400 rounded-2xl flex items-center justify-center mb-6 group-hover:shadow-lg group-hover:shadow-blue-400/25 transition-all duration-300">
                  <feature.icon size={28} className="text-white" />
                </div>
                <h3 className="text-xl font-semibold text-white mb-4">{feature.title}</h3>
                <p className="text-white/80 leading-relaxed">{feature.description}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* Accessibility Strip */}
      <section className="py-16 px-4 sm:px-6 lg:px-8 bg-gradient-to-r from-slate-900 to-slate-800 border-t border-white/10 relative overflow-hidden">
        {/* 3D Interactive Elements */}
        <div className="absolute inset-0">
          <motion.div 
            className="absolute top-1/2 left-20 w-8 h-8 bg-gradient-to-r from-blue-400/30 to-purple-400/30 rounded-full"
            animate={{ 
              scale: [1, 1.5, 1],
              opacity: [0.3, 0.6, 0.3]
            }}
            transition={{ 
              duration: 3,
              repeat: Infinity,
              ease: "easeInOut"
            }}
          />
          <motion.div 
            className="absolute top-1/2 right-20 w-6 h-6 bg-gradient-to-r from-purple-400/30 to-pink-400/30 rounded-full"
            animate={{ 
              scale: [1, 1.3, 1],
              opacity: [0.3, 0.5, 0.3]
            }}
            transition={{ 
              duration: 2.5,
              repeat: Infinity,
              ease: "easeInOut",
              delay: 1
            }}
          />
        </div>
        
        <div className="max-w-6xl mx-auto relative z-10">
          <h3 className="text-2xl font-semibold text-white mb-8 text-center">Try Our Accessibility Features</h3>
          <div className="flex flex-wrap justify-center gap-8">
            <div className="flex items-center space-x-3">
              <label className="flex items-center space-x-2 text-white font-medium">
                <Type size={16} />
                <span>Dyslexia Mode</span>
              </label>
              <button
                className={`relative w-12 h-6 rounded-full transition-colors ${
                  dyslexiaMode ? 'bg-blue-500' : 'bg-white/20'
                }`}
                onClick={() => setDyslexiaMode(!dyslexiaMode)}
              >
                <div className={`absolute w-5 h-5 bg-white rounded-full top-0.5 transition-transform ${
                  dyslexiaMode ? 'translate-x-6' : 'translate-x-0.5'
                }`} />
              </button>
            </div>

            <div className="flex items-center space-x-3">
              <label className="text-white font-medium">Font Size</label>
              <div className="flex items-center space-x-2">
                <button 
                  className="w-8 h-8 bg-white/10 hover:bg-white/20 rounded-lg flex items-center justify-center disabled:opacity-50 text-white"
                  onClick={decreaseFontSize}
                  disabled={fontSize <= 12}
                >
                  <Minus size={16} />
                </button>
                <span className="w-8 text-center font-semibold text-white" style={{ fontSize: `${fontSize}px` }}>A</span>
                <button 
                  className="w-8 h-8 bg-white/10 hover:bg-white/20 rounded-lg flex items-center justify-center disabled:opacity-50 text-white"
                  onClick={increaseFontSize}
                  disabled={fontSize >= 24}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>

            <div className="flex items-center space-x-3">
              <label className="flex items-center space-x-2 text-white font-medium">
                <Palette size={16} />
                <span>Overlay Color</span>
              </label>
              <div className="flex space-x-2">
                {['#ffffff', '#f0f0f0', '#e8f4f8', '#fff8e1'].map(color => (
                  <button
                    key={color}
                    className={`w-8 h-8 rounded-lg border-2 transition-all ${
                      overlayColor === color ? 'border-blue-400 scale-110' : 'border-white/30'
                    }`}
                    style={{ backgroundColor: color }}
                    onClick={() => setOverlayColor(color)}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="py-16 px-4 sm:px-6 lg:px-8 bg-black text-white relative overflow-hidden">
        {/* 3D Footer Elements */}
        <div className="absolute inset-0">
          <motion.div 
            className="absolute top-10 left-1/4 w-4 h-4 bg-gradient-to-r from-blue-400/20 to-purple-400/20 rounded-full"
            animate={{ 
              y: [0, -10, 0],
              opacity: [0.2, 0.4, 0.2]
            }}
            transition={{ 
              duration: 4,
              repeat: Infinity,
              ease: "easeInOut"
            }}
          />
          <motion.div 
            className="absolute top-10 right-1/4 w-3 h-3 bg-gradient-to-r from-purple-400/20 to-pink-400/20 rounded-full"
            animate={{ 
              y: [0, -8, 0],
              opacity: [0.2, 0.3, 0.2]
            }}
            transition={{ 
              duration: 3,
              repeat: Infinity,
              ease: "easeInOut",
              delay: 1
            }}
          />
        </div>
        
        <div className="max-w-6xl mx-auto text-center relative z-10">
          <div className="flex justify-center space-x-8 mb-8">
            <Link to="/privacy" className="text-white/60 hover:text-white transition-colors">Privacy</Link>
            <Link to="/shortcuts" className="text-white/60 hover:text-white transition-colors">Shortcuts</Link>
            <Link to="/about" className="text-white/60 hover:text-white transition-colors">About</Link>
          </div>
          <div className="flex items-center justify-center space-x-3 mb-6">
            <div className="w-8 h-8 bg-gradient-to-r from-blue-400 to-purple-400 rounded-lg flex items-center justify-center">
              <FileText className="w-5 h-5 text-white" />
            </div>
            <span className="text-xl font-bold">LexiFlow</span>
          </div>
          <p className="text-white/60">
            © 2025 LexiFlow. Making reading accessible for everyone.
          </p>
        </div>
      </footer>
    </div>
  );
};

export default Home;
