import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  ArrowLeft,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Volume2,
  Settings,
  BookmarkPlus,
  Bookmark,
  RotateCcw,
  List,
  Type,
  Mic,
  Waves,
  Clock,
  Eye,
  EyeOff,
  Shuffle,
  Repeat,
  Download
} from 'lucide-react';
import ttsService from '../services/ttsService';
import { pdfAPI } from '../services/api';
import './AudioReader.css';

const AudioReader = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const canvasRef = useRef(null);
  const audioContextRef = useRef(null);
  const animationRef = useRef(null);

  // Document and content state
  const [documentData, setDocumentData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(0);

  // Audio player state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [totalTime, setTotalTime] = useState(0);
  const [progress, setProgress] = useState(0);

  // Content and highlighting state
  const [currentSentence, setCurrentSentence] = useState(0);
  const [sentences, setSentences] = useState([]);
  const [showText, setShowText] = useState(true);

  // Playlist and bookmarks
  const [playlist, setPlaylist] = useState([]);
  const [currentPlaylistIndex, setCurrentPlaylistIndex] = useState(0);
  const [bookmarks, setBookmarks] = useState([]);
  const [showPlaylist, setShowPlaylist] = useState(false);

  // Settings
  const [audioSettings, setAudioSettings] = useState({
    rate: 1.0,
    pitch: 1.0,
    volume: 0.8,
    voice: null
  });
  const [showSettings, setShowSettings] = useState(false);
  const [availableVoices, setAvailableVoices] = useState([]);

  // Waveform visualization
  const [waveformData, setWaveformData] = useState([]);
  const [isVisualizationActive, setIsVisualizationActive] = useState(true);

  // Initialize component
  useEffect(() => {
    initializeAudioReader();
    initializeWaveformVisualization();
    
    return () => {
      cleanup();
    };
  }, [id]);

  // Handle playlist item changes
  useEffect(() => {
    const currentItem = playlist[currentPlaylistIndex];
    if (currentItem) {
      processPageContent(currentItem.content);
      setCurrentPage(currentItem.pageNumber);
      if (!isPlaying) {
        setTotalTime(currentItem.duration);
        setCurrentTime(0);
        setProgress(0);
      }
    }
  }, [currentPlaylistIndex, playlist]);

  const initializeAudioReader = async () => {
    try {
      setLoading(true);
      
      // Fetch document data
      const data = await pdfAPI.getDocument(id);
      setDocumentData(data);
      setTotalPages(data.pages?.length || 0);
      
      // Build playlist from pages
      const playlistItems = data.pages?.map((page, index) => {
        const pageContent = extractPageContent(page);
        return {
          id: `page-${page.page_number}`,
          title: `Page ${page.page_number}`,
          type: 'page',
          pageNumber: page.page_number,
          content: pageContent.text,
          contentBlocks: pageContent.blocks,
          duration: estimateDuration(pageContent.text)
        };
      }) || [];
      
      setPlaylist(playlistItems);
      
      // Process first page content
      if (playlistItems.length > 0) {
        processPageContent(playlistItems[0].content);
      }
      
      // Get available voices
      const voices = ttsService.getAvailableVoices();
      setAvailableVoices(voices);
      
    } catch (error) {
      console.error('Failed to initialize audio reader:', error);
    } finally {
      setLoading(false);
    }
  };

  const extractPageContent = (page) => {
    if (!page.content_blocks) return { text: '', blocks: [] };
    
    const blocks = page.content_blocks
      .filter(block => ['paragraph', 'text', 'heading'].includes(block.type))
      .sort((a, b) => a.order - b.order);
    
    const text = blocks.map(block => cleanText(block.content)).join(' ');
    
    return { text, blocks };
  };

  const cleanText = (html) => {
    return html
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const estimateDuration = (text) => {
    const wordsPerMinute = 180; // Average reading speed
    const wordCount = text.split(/\s+/).length;
    return Math.ceil((wordCount / wordsPerMinute) * 60); // in seconds
  };

  const processPageContent = (content) => {
    // Split content into sentences for better highlighting
    const sentenceArray = content
      .split(/[.!?]+/)
      .map(s => s.trim())
      .filter(s => s.length > 0);
    
    setSentences(sentenceArray);
    setCurrentSentence(0);
  };

  // Initialize waveform visualization
  const initializeWaveformVisualization = () => {
    try {
      audioContextRef.current = new (window.AudioContext || window.webkitAudioContext)();
      generateWaveformData();
    } catch (error) {
      console.warn('Web Audio API not supported:', error);
      setIsVisualizationActive(false);
    }
  };

  const generateWaveformData = () => {
    // Generate animated waveform data
    const data = Array.from({ length: 128 }, (_, i) => ({
      frequency: i,
      amplitude: Math.random() * 100,
      phase: Math.random() * Math.PI * 2
    }));
    setWaveformData(data);
  };

  const animateWaveform = useCallback(() => {
    if (!canvasRef.current || !isPlaying) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    const { width, height } = canvas;

    // Clear canvas
    ctx.clearRect(0, 0, width, height);

    // Create gradient (cache this for better performance)
    if (!canvas._cachedGradient) {
      const gradient = ctx.createLinearGradient(0, 0, width, 0);
      gradient.addColorStop(0, '#3b82f6');
      gradient.addColorStop(0.5, '#8b5cf6');
      gradient.addColorStop(1, '#06b6d4');
      canvas._cachedGradient = gradient;
    }

    // Draw animated waveform with reduced calculations
    ctx.fillStyle = canvas._cachedGradient;
    const barWidth = width / waveformData.length;
    const time = Date.now() * 0.002; // Slower animation for smoother feel

    for (let i = 0; i < waveformData.length; i += 2) { // Skip every other bar for performance
      const data = waveformData[i];
      const amplitude = Math.abs(Math.sin(time + data.phase)) * 
                       (0.4 + Math.sin(time * 0.5 + i * 0.1) * 0.3) * 
                       (isPlaying ? 1 : 0.1);
      
      const barHeight = amplitude * height * 0.8;
      const x = i * barWidth;
      const y = (height - barHeight) / 2;

      ctx.fillRect(x, y, barWidth * 2 - 1, barHeight);
    }

    animationRef.current = requestAnimationFrame(animateWaveform);
  }, [waveformData, isPlaying]);

  // TTS Service Integration
  useEffect(() => {
    ttsService.onWordHighlight = (data) => {
      if (data) {
        setProgress(data.progress);
        setCurrentTime(data.progress * totalTime);
        
        // Update current sentence based on word position
        const allWords = sentences.join(' ').split(' ');
        let wordCount = 0;
        let targetSentence = 0;
        
        for (let i = 0; i < sentences.length; i++) {
          const sentenceWords = sentences[i].split(' ').length;
          if (data.globalWordIndex < wordCount + sentenceWords) {
            targetSentence = i;
            break;
          }
          wordCount += sentenceWords;
        }
        
        setCurrentSentence(Math.min(targetSentence, sentences.length - 1));
      }
    };

    ttsService.onStatusChange = (status) => {
      setIsPlaying(status.isPlaying && !status.isPaused);
      setIsPaused(status.isPaused);
      
      if (status.error) {
        console.error('TTS Error:', status.error);
      }
    };

    ttsService.onComplete = () => {
      handleTrackComplete();
    };

    return () => {
      ttsService.onWordHighlight = null;
      ttsService.onStatusChange = null;
      ttsService.onComplete = null;
    };
  }, [totalTime, sentences]);

  // Waveform animation control
  useEffect(() => {
    if (isPlaying && isVisualizationActive) {
      animateWaveform();
    } else {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    }

    return () => {
      if (animationRef.current) {
        cancelAnimationFrame(animationRef.current);
      }
    };
  }, [isPlaying, isVisualizationActive, animateWaveform]);



  // Time tracking for playing state
  useEffect(() => {
    let timeInterval;
    
    if (isPlaying && !isPaused && totalTime > 0) {
      timeInterval = setInterval(() => {
        setCurrentTime(prev => {
          const newTime = prev + 1;
          const newProgress = Math.min(newTime / totalTime, 1);
          setProgress(newProgress);
          return Math.min(newTime, totalTime);
        });
      }, 1000);
    }

    return () => {
      if (timeInterval) {
        clearInterval(timeInterval);
      }
    };
  }, [isPlaying, isPaused, totalTime]);

  // Audio controls
  const handlePlayPause = async () => {
    try {
      if (isPaused) {
        ttsService.resume();
      } else if (isPlaying) {
        ttsService.pause();
      } else {
        // Start playing current playlist item
        const currentItem = playlist[currentPlaylistIndex];
        if (currentItem && currentItem.contentBlocks) {
          // Use the actual content blocks for proper word highlighting
          await ttsService.startReading(currentItem.contentBlocks, audioSettings);
          setTotalTime(currentItem.duration);
        }
      }
    } catch (error) {
      console.error('Playbook error:', error);
    }
  };

  const handlePrevious = () => {
    if (currentPlaylistIndex > 0) {
      ttsService.stop();
      const newIndex = currentPlaylistIndex - 1;
      setCurrentPlaylistIndex(newIndex);
      
      // Update content for new page
      const newItem = playlist[newIndex];
      if (newItem) {
        processPageContent(newItem.content);
        setTotalTime(newItem.duration);
        setCurrentTime(0);
        setProgress(0);
      }
    } else {
      // Skip to beginning of current track
      ttsService.stop();
      setCurrentTime(0);
      setProgress(0);
      setCurrentSentence(0);
    }
  };

  const handleNext = () => {
    if (currentPlaylistIndex < playlist.length - 1) {
      ttsService.stop();
      const newIndex = currentPlaylistIndex + 1;
      setCurrentPlaylistIndex(newIndex);
      
      // Update content for new page
      const newItem = playlist[newIndex];
      if (newItem) {
        processPageContent(newItem.content);
        setTotalTime(newItem.duration);
        setCurrentTime(0);
        setProgress(0);
      }
    }
  };

  const handleTrackComplete = () => {
    if (currentPlaylistIndex < playlist.length - 1) {
      // Auto-advance to next page
      setTimeout(() => {
        handleNext();
        // Auto-play next track if we were playing
        if (isPlaying) {
          setTimeout(() => {
            handlePlayPause();
          }, 500);
        }
      }, 1000);
    } else {
      // End of playlist
      setIsPlaying(false);
      setProgress(1);
      setCurrentTime(totalTime);
      setCurrentSentence(sentences.length - 1);
    }
  };

  const handleSeek = (seekProgress) => {
    const newTime = seekProgress * totalTime;
    setCurrentTime(newTime);
    setProgress(seekProgress);
    // Note: Seeking within TTS is limited, this is more for visual feedback
  };

  // Bookmark functionality
  const addBookmark = () => {
    const currentItem = playlist[currentPlaylistIndex];
    const bookmark = {
      id: Date.now(),
      title: `Bookmark at ${formatTime(currentTime)}`,
      pageNumber: currentItem?.pageNumber || currentPage,
      sentenceIndex: currentSentence,
      timestamp: currentTime,
      text: sentences[currentSentence] || '',
      createdAt: new Date().toISOString()
    };
    
    setBookmarks([...bookmarks, bookmark]);
  };

  const jumpToBookmark = (bookmark) => {
    setCurrentPage(bookmark.pageNumber);
    setCurrentSentence(bookmark.sentenceIndex);
    // Navigate to the bookmarked position
  };

  // Utility functions
  const formatTime = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const cleanup = () => {
    ttsService.stop();
    if (animationRef.current) {
      cancelAnimationFrame(animationRef.current);
    }
    if (audioContextRef.current) {
      audioContextRef.current.close();
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-32 w-32 border-b-2 border-blue-400 mb-4"></div>
          <p className="text-white text-lg">Loading Audio Reader...</p>
        </div>
      </div>
    );
  }

  const currentItem = playlist[currentPlaylistIndex];
  const currentSentenceText = sentences[currentSentence] || '';

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-purple-900 to-slate-900 text-white">
      {/* Header */}
      <div className="flex items-center justify-between p-6 border-b border-white/10">
        <div className="flex items-center space-x-4">
          <button
            onClick={() => navigate(-1)}
            className="p-2 rounded-full bg-white/10 hover:bg-white/20 transition-colors"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-2xl font-bold">Audio Reader</h1>
            <p className="text-white/70">{documentData?.title}</p>
          </div>
        </div>
        
        <div className="flex items-center space-x-2">
          <button
            onClick={() => setShowText(!showText)}
            className={`p-2 rounded-full transition-colors duration-200 ${
              showText ? 'bg-blue-500 text-white' : 'bg-white/10 hover:bg-white/20'
            }`}
          >
            {showText ? <Eye size={20} /> : <EyeOff size={20} />}
          </button>
          <button
            onClick={() => setShowPlaylist(!showPlaylist)}
            className={`p-2 rounded-full transition-colors duration-200 ${
              showPlaylist ? 'bg-blue-500 text-white' : 'bg-white/10 hover:bg-white/20'
            }`}
          >
            <List size={20} />
          </button>
          <button
            onClick={() => setShowSettings(!showSettings)}
            className={`p-2 rounded-full transition-colors duration-200 ${
              showSettings ? 'bg-blue-500 text-white' : 'bg-white/10 hover:bg-white/20'
            }`}
          >
            <Settings size={20} />
          </button>
        </div>
      </div>

      <div className="flex flex-1 h-[calc(100vh-88px)]">
        {/* Main Content */}
        <div className="flex-1 flex flex-col">
          {/* Waveform Visualization */}
          <div className="h-48 bg-black/20 border-b border-white/10 relative overflow-hidden">
            {isVisualizationActive ? (
              <canvas
                ref={canvasRef}
                width={800}
                height={192}
                className="w-full h-full"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center">
                <Waves size={48} className="text-white/30" />
                <span className="ml-4 text-white/50">Waveform visualization unavailable</span>
              </div>
            )}
            
            {/* Progress overlay */}
            <div 
              className="absolute bottom-0 left-0 h-1 bg-gradient-to-r from-blue-400 to-purple-400 transition-all duration-300"
              style={{ width: `${progress * 100}%` }}
            />
          </div>

          {/* Current Playing Info */}
          <div className="p-6 border-b border-white/10">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <h2 className="text-xl font-semibold mb-2">{currentItem?.title}</h2>
                <div className="flex items-center space-x-4 text-sm text-white/70">
                  <span className="flex items-center">
                    <Clock size={16} className="mr-1" />
                    {formatTime(currentTime)} / {formatTime(totalTime)}
                  </span>
                  <span>Sentence {currentSentence + 1} of {sentences.length}</span>
                </div>
              </div>
              
              <button
                onClick={addBookmark}
                className="p-3 rounded-full bg-amber-500/20 hover:bg-amber-500/30 transition-colors"
                disabled={!isPlaying}
              >
                <BookmarkPlus size={20} className="text-amber-400" />
              </button>
            </div>

            {/* Progress Bar */}
            <div className="mt-4">
              <div 
                className="w-full h-2 bg-white/10 rounded-full cursor-pointer"
                onClick={(e) => {
                  const rect = e.currentTarget.getBoundingClientRect();
                  const clickX = e.clientX - rect.left;
                  const width = rect.width;
                  const seekProgress = clickX / width;
                  handleSeek(seekProgress);
                }}
              >
                <div 
                  className="h-full bg-gradient-to-r from-blue-400 to-purple-400 rounded-full transition-all duration-300"
                  style={{ width: `${progress * 100}%` }}
                />
              </div>
            </div>
          </div>

          {/* Text Display */}
          <AnimatePresence mode="wait">
            {showText && (
              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                transition={{ 
                  duration: 0.3,
                  ease: "easeOut"
                }}
                className="flex-1 p-6 overflow-y-auto"
              >
                <div className="max-w-4xl mx-auto">
                  <div className="space-y-4">
                    {sentences.map((sentence, index) => {
                      const isCurrentSentence = index === currentSentence;
                      const isPastSentence = index < currentSentence;
                      
                      return (
                        <motion.p
                          key={index}
                          className={`text-lg leading-relaxed cursor-pointer p-4 rounded-lg transition-colors duration-300 ${
                            isCurrentSentence
                              ? 'bg-gradient-to-r from-blue-500/25 to-purple-500/25 text-white shadow-xl border border-blue-400/40 font-medium'
                              : isPastSentence
                              ? 'text-white/40'
                              : 'text-white/60 hover:text-white/80'
                          }`}
                          initial={{ opacity: 0, x: -20 }}
                          animate={{ 
                            opacity: 1, 
                            x: 0,
                            scale: isCurrentSentence ? 1.02 : 1
                          }}
                          transition={{ 
                            delay: index * 0.05,
                            duration: 0.3,
                            ease: "easeOut",
                            scale: {
                              type: "spring",
                              stiffness: 200,
                              damping: 20
                            }
                          }}
                          style={{
                            boxShadow: isCurrentSentence 
                              ? '0 0 20px rgba(59, 130, 246, 0.3), 0 0 40px rgba(139, 92, 246, 0.2)' 
                              : 'none'
                          }}
                          onClick={() => setCurrentSentence(index)}
                        >
                          {isCurrentSentence && isPlaying && (
                            <motion.span
                              className="inline-block w-2 h-6 bg-blue-400 mr-3 rounded"
                              animate={{ opacity: [1, 0.3, 1] }}
                              transition={{ duration: 1, repeat: Infinity }}
                            />
                          )}
                          {sentence}
                        </motion.p>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Audio Controls */}
          <div className="bg-black/30 border-t border-white/10 p-6">
            <div className="flex items-center justify-center space-x-6">
              <button
                onClick={handlePrevious}
                disabled={currentPlaylistIndex === 0}
                className="p-3 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <SkipBack size={24} />
              </button>

              <button
                onClick={handlePlayPause}
                className="p-4 rounded-full bg-gradient-to-r from-blue-500 to-purple-500 hover:from-blue-600 hover:to-purple-600 transition-all transform hover:scale-105 shadow-lg"
              >
                {isPlaying ? <Pause size={32} /> : <Play size={32} />}
              </button>

              <button
                onClick={handleNext}
                disabled={currentPlaylistIndex === playlist.length - 1}
                className="p-3 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
              >
                <SkipForward size={24} />
              </button>
            </div>

            <div className="flex items-center justify-center mt-4 space-x-4 text-sm text-white/70">
              <span>{currentPlaylistIndex + 1} of {playlist.length}</span>
              <span>•</span>
              <span>{currentItem?.type === 'page' ? 'Page' : 'Paragraph'}</span>
            </div>
          </div>
        </div>

        {/* Sidebar */}
        <AnimatePresence mode="wait">
          {(showPlaylist || showSettings) && (
            <motion.div
              initial={{ x: 400, opacity: 0 }}
              animate={{ x: 0, opacity: 1 }}
              exit={{ x: 400, opacity: 0 }}
              transition={{ 
                type: "spring", 
                stiffness: 300, 
                damping: 30,
                mass: 0.8
              }}
              className="w-96 bg-black/20 border-l border-white/10 backdrop-blur-sm"
              style={{ willChange: 'transform, opacity' }}
            >
              {showPlaylist && (
                <motion.div 
                  className="p-6"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: 0.1 }}
                >
                  <h3 className="text-lg font-semibold mb-4 flex items-center">
                    <List size={20} className="mr-2" />
                    Playlist
                  </h3>
                  <div className="space-y-2 max-h-96 overflow-y-auto">
                    {playlist.map((item, index) => (
                      <div
                        key={item.id}
                        className={`p-3 rounded-lg cursor-pointer transition-colors ${
                          index === currentPlaylistIndex
                            ? 'bg-blue-500/30 border border-blue-400/50'
                            : 'bg-white/5 hover:bg-white/10'
                        }`}
                        onClick={() => setCurrentPlaylistIndex(index)}
                      >
                        <div className="font-medium">{item.title}</div>
                        <div className="text-sm text-white/60">
                          {formatTime(item.duration)} • {item.content.split(' ').length} words
                        </div>
                      </div>
                    ))}
                  </div>

                  {bookmarks.length > 0 && (
                    <>
                      <h4 className="text-md font-semibold mt-6 mb-3 flex items-center">
                        <Bookmark size={16} className="mr-2" />
                        Bookmarks ({bookmarks.length})
                      </h4>
                      <div className="space-y-2 max-h-48 overflow-y-auto">
                        {bookmarks.map((bookmark) => (
                          <div
                            key={bookmark.id}
                            className="p-3 rounded-lg bg-amber-500/10 border border-amber-400/20 cursor-pointer hover:bg-amber-500/20"
                            onClick={() => jumpToBookmark(bookmark)}
                          >
                            <div className="font-medium text-amber-200">{bookmark.title}</div>
                            <div className="text-sm text-white/60 truncate">
                              "{bookmark.text.substring(0, 50)}..."
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </motion.div>
              )}

              {showSettings && (
                <motion.div 
                  className="p-6"
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, delay: 0.1 }}
                >
                  <h3 className="text-lg font-semibold mb-4 flex items-center">
                    <Settings size={20} className="mr-2" />
                    Audio Settings
                  </h3>
                  
                  <div className="space-y-6">
                    <div>
                      <label className="block text-sm font-medium mb-2">Speed</label>
                      <input
                        type="range"
                        min="0.5"
                        max="2"
                        step="0.1"
                        value={audioSettings.rate}
                        onChange={(e) => {
                          const rate = parseFloat(e.target.value);
                          setAudioSettings(prev => ({ ...prev, rate }));
                          ttsService.updateSettings({ rate });
                        }}
                        className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer slider"
                      />
                      <span className="text-sm text-white/70">{audioSettings.rate}x</span>
                    </div>

                    <div>
                      <label className="block text-sm font-medium mb-2">Pitch</label>
                      <input
                        type="range"
                        min="0.5"
                        max="2"
                        step="0.1"
                        value={audioSettings.pitch}
                        onChange={(e) => {
                          const pitch = parseFloat(e.target.value);
                          setAudioSettings(prev => ({ ...prev, pitch }));
                          ttsService.updateSettings({ pitch });
                        }}
                        className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer slider"
                      />
                      <span className="text-sm text-white/70">{audioSettings.pitch}</span>
                    </div>

                    <div>
                      <label className="block text-sm font-medium mb-2">Volume</label>
                      <input
                        type="range"
                        min="0"
                        max="1"
                        step="0.1"
                        value={audioSettings.volume}
                        onChange={(e) => {
                          const volume = parseFloat(e.target.value);
                          setAudioSettings(prev => ({ ...prev, volume }));
                          ttsService.updateSettings({ volume });
                        }}
                        className="w-full h-2 bg-white/10 rounded-lg appearance-none cursor-pointer slider"
                      />
                      <span className="text-sm text-white/70">{Math.round(audioSettings.volume * 100)}%</span>
                    </div>

                    {availableVoices.length > 0 && (
                      <div>
                        <label className="block text-sm font-medium mb-2">Voice</label>
                        <select
                          value={audioSettings.voice?.name || ''}
                          onChange={(e) => {
                            const voice = availableVoices.find(v => v.name === e.target.value);
                            setAudioSettings(prev => ({ ...prev, voice }));
                            ttsService.updateSettings({ voice });
                          }}
                          className="w-full p-2 bg-white/10 rounded-lg border border-white/20 text-white"
                        >
                          <option value="">Default Voice</option>
                          {availableVoices.map((voice) => (
                            <option key={voice.name} value={voice.name}>
                              {voice.name} ({voice.lang}) - {voice.gender}
                            </option>
                          ))}
                        </select>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
};

export default AudioReader;