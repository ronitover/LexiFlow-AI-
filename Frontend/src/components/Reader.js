import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useParams, useLocation, useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  ArrowLeft, 
  FileText, 
  ZoomIn, 
  ZoomOut, 
  Search, 
  Bookmark, 
  MessageSquare, 
  Type,
  Minus,
  Plus,
  Target,
  Loader2,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  X,
  BarChart,
  Grid,
  Image
} from 'lucide-react';
import PDFChatbot from './PDFChatbot';
import { pdfAPI } from '../services/api';
import './Reader.css';

const Reader = () => {
  const { id } = useParams();
  const location = useLocation();
  const navigate = useNavigate();
  
  const pdfData = useMemo(() => location.state?.pdf || {
    id: id,
    title: 'Document.pdf',
    pages: 12,
    size: '4.2 MB'
  }, [location.state?.pdf, id]);
  
  const initialMode = location.state?.mode || 'original';
  const ocrComplete = location.state?.ocrComplete || false;

  // State management
  const [viewMode, setViewMode] = useState(initialMode);
  const [currentPage, setCurrentPage] = useState(1);
  const [zoomLevel, setZoomLevel] = useState(100);
  const [leftSidebarOpen, setLeftSidebarOpen] = useState(false);
  const [rightDrawerOpen, setRightDrawerOpen] = useState(false);
  const [activeLeftTab, setActiveLeftTab] = useState('search');
  const [floatingSearchOpen, setFloatingSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [currentSearchIndex, setCurrentSearchIndex] = useState(0);
  const [showSearchPopup, setShowSearchPopup] = useState(false);
  const [backgroundTheme, setBackgroundTheme] = useState('default'); // default, beige, sepia, dark-blue, mint
  const [fontFamily, setFontFamily] = useState('default'); // default, dyslexic, serif, mono
  
  const [fontSize, setFontSize] = useState(16);
  const [theme, setTheme] = useState('light');
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const [showFontMenu, setShowFontMenu] = useState(false);
  const [chatbotOpen, setChatbotOpen] = useState(false);
  const [documentData, setDocumentData] = useState(null);
  const [loadingDocument, setLoadingDocument] = useState(true);
  const [selectedWord, setSelectedWord] = useState(null);
  const [wordSynonyms, setWordSynonyms] = useState(null);
  const [synonymPopupPosition, setSynonymPopupPosition] = useState({ x: 0, y: 0 });
  const [loadingSynonyms, setLoadingSynonyms] = useState(false);
  
  // Focus mode states
  const [focusMode, setFocusMode] = useState(false);
  const [focusedLineIndex, setFocusedLineIndex] = useState(0);
  const [focusSettings, setFocusSettings] = useState({
    linesAtTime: 1, // 1, 2, or 'paragraph'
    blurIntensity: 2,
    dimIntensity: 0.3
  });

  // Fetch document data from backend
  useEffect(() => {
    const fetchDocument = async () => {
      try {
        setLoadingDocument(true);
        const docId = id;
        const data = await pdfAPI.getDocument(docId);
        setDocumentData(data);
      } catch (error) {
        console.error('Failed to load document:', error);
        // If fails, will show empty state
      } finally {
        setLoadingDocument(false);
      }
    };

    if (id) {
      fetchDocument();
    } else {
      setLoadingDocument(false);
    }
  }, [id]);

  // Get PDF content from real data
  const pdfContent = useMemo(() => {
    if (documentData && documentData.pages) {
      return documentData.pages;
    }
    
    // Return empty array if no real data available
    // This ensures the app doesn't show fake content
    return [];
  }, [documentData]);

  // Search functionality
  // Helper function to count words consistently
  const countWords = useCallback((text) => {
    if (!text || typeof text !== 'string') return 0;
    // Remove HTML tags and normalize whitespace, then count words
    const cleanText = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    return cleanText.split(/\s+/).filter(w => w.length > 0).length;
  }, []);



  const performSearch = useCallback(() => {
    if (!searchQuery.trim() || !pdfContent?.length) {
      setSearchResults([]);
      return;
    }

    const results = [];
    const query = searchQuery.toLowerCase();

    pdfContent.forEach(page => {
      page.content_blocks?.forEach(block => {
        if (block.type === 'paragraph' || block.type === 'text' || block.type === 'heading' || block.type === 'table') {
          let searchContent = block.content;
          
          // For tables, extract text content from HTML
          if (block.type === 'table') {
            // Remove HTML tags for searching
            searchContent = block.content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ');
          }
          
          const content = searchContent.toLowerCase();
          let index = content.indexOf(query);
          
          while (index !== -1) {
            results.push({
              pageNumber: page.page_number,
              blockOrder: block.order,
              matchIndex: index,
              matchLength: searchQuery.length,
              fullContent: block.content,
              context: searchContent.substring(Math.max(0, index - 40), Math.min(searchContent.length, index + query.length + 40)),
              blockType: block.type
            });
            index = content.indexOf(query, index + 1);
          }
        }
      });
    });

    setSearchResults(results);
    setCurrentSearchIndex(0);
    
    // Jump to first result
    if (results.length > 0) {
      setCurrentPage(results[0].pageNumber);
    }
  }, [searchQuery, pdfContent]);

  // Auto-trigger search when query changes
  useEffect(() => {
    if (searchQuery.trim()) {
      performSearch();
    } else {
      setSearchResults([]);
      setCurrentSearchIndex(0);
    }
  }, [searchQuery, performSearch]);

  // Clear highlights when floating search is closed
  useEffect(() => {
    if (!floatingSearchOpen && !searchQuery.trim()) {
      // Clear search results and highlights when search is closed
      setSearchResults([]);
      setCurrentSearchIndex(0);
    }
  }, [floatingSearchOpen, searchQuery]);

  // Helper function to highlight search text in content
  const highlightSearchText = useCallback((text, blockOrder, pageNumber) => {
    if (!searchQuery || searchResults.length === 0) {
      return text;
    }

    // Find if this block has matches on the current page
    const blockMatches = searchResults.filter(
      result => result.pageNumber === pageNumber && result.blockOrder === blockOrder
    );

    if (blockMatches.length === 0) {
      return text;
    }

    // Sort matches by index in reverse to avoid offset issues
    const sortedMatches = [...blockMatches].sort((a, b) => b.matchIndex - a.matchIndex);
    
    let highlightedText = text;
    sortedMatches.forEach((match, idx) => {
      const isCurrentMatch = searchResults[currentSearchIndex]?.pageNumber === pageNumber && 
                             searchResults[currentSearchIndex]?.blockOrder === blockOrder &&
                             searchResults[currentSearchIndex]?.matchIndex === match.matchIndex;
      
      
      const before = highlightedText.substring(0, match.matchIndex);
      const matchText = highlightedText.substring(match.matchIndex, match.matchIndex + match.matchLength);
      const after = highlightedText.substring(match.matchIndex + match.matchLength);
      
      const highlightClass = isCurrentMatch ? 'highlight-current' : 'highlight-match';
      highlightedText = `${before}<mark class="${highlightClass}">${matchText}</mark>${after}`;
    });

    return highlightedText;
  }, [searchQuery, searchResults, currentSearchIndex]);

  // Navigate search results
  const goToNextResult = useCallback(() => {
    if (searchResults.length > 0) {
      const nextIndex = (currentSearchIndex + 1) % searchResults.length;
      setCurrentSearchIndex(nextIndex);
      setCurrentPage(searchResults[nextIndex].pageNumber);
      
      // Scroll to the highlighted result after page change
      setTimeout(() => {
        const currentHighlight = document.querySelector('.highlight-current');
        if (currentHighlight) {
          currentHighlight.scrollIntoView({ 
            behavior: 'smooth', 
            block: 'center',
            inline: 'nearest'
          });
        }
      }, 300);
    }
  }, [searchResults, currentSearchIndex]);

  const goToPrevResult = useCallback(() => {
    if (searchResults.length > 0) {
      const prevIndex = currentSearchIndex === 0 ? searchResults.length - 1 : currentSearchIndex - 1;
      setCurrentSearchIndex(prevIndex);
      setCurrentPage(searchResults[prevIndex].pageNumber);
      
      // Scroll to the highlighted result after page change
      setTimeout(() => {
        const currentHighlight = document.querySelector('.highlight-current');
        if (currentHighlight) {
          currentHighlight.scrollIntoView({ 
            behavior: 'smooth', 
            block: 'center',
            inline: 'nearest'
          });
        }
      }, 300);
    }
  }, [searchResults, currentSearchIndex]);

  // Auto-scroll to current highlight
  useEffect(() => {
    if (searchResults.length > 0 && currentSearchIndex >= 0) {
      setTimeout(() => {
        const currentHighlight = document.querySelector('.highlight-current');
        if (currentHighlight) {
          currentHighlight.scrollIntoView({ 
            behavior: 'smooth', 
            block: 'center',
            inline: 'nearest'
          });
        }
      }, 300); // Small delay to allow page change animation
    }
  }, [currentSearchIndex, searchResults, currentPage]);

  // Derived state - moved before focus handlers to avoid initialization errors
  const currentPageData = pdfContent[currentPage - 1];
  const hasContent = currentPageData?.content_blocks && currentPageData.content_blocks.length > 0;
  const canShowReflow = viewMode === 'reflow' && hasContent;
  const needsOcr = viewMode === 'reflow' && !hasContent;

  // Helpers used by Focus Mode and rendering to normalize ordering across processors/OCR
  const getBlockOrder = useCallback((block) => {
    if (!block) return 0;
    if (typeof block.order === 'number') return block.order;
    if (typeof block.reading_order === 'number') return block.reading_order;
    return 0;
  }, []);
  const isTextLikeBlock = useCallback((block) => {
    if (!block) return false;
    const type = block.type;
    const ctype = block.content_type;
    const textTypes = ['paragraph', 'text', 'heading', 'header'];
    return textTypes.includes(type) || textTypes.includes(ctype);
  }, []);

  // Utilities to support one-line-at-a-time focus like Audio Reader
  const cleanHtmlToText = useCallback((html) => {
    if (!html || typeof html !== 'string') return '';
    return html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  }, []);

  const splitIntoSentences = useCallback((text) => {
    if (!text) return [];
    return text
      .split(/[.!?]+/)
      .map(s => s.trim())
      .filter(s => s.length > 0);
  }, []);

  // Build index of focusable lines (sentences) across the page when Focus Mode is active
  const focusLineIndex = useMemo(() => {
    if (!focusMode || !currentPageData?.content_blocks) {
      return { total: 0, byOrder: {} };
    }
    const textBlocks = (currentPageData.content_blocks || [])
      .filter(b => isTextLikeBlock(b))
      .sort((a, b) => getBlockOrder(a) - getBlockOrder(b));

    const byOrder = {};
    let cursor = 0;
    for (const block of textBlocks) {
      const plain = cleanHtmlToText(block.content || block.text || '');
      const sentences = splitIntoSentences(plain);
      const count = Math.max(1, sentences.length);
      const order = getBlockOrder(block);
      byOrder[order] = { start: cursor, count };
      cursor += count;
    }
    return { total: cursor, byOrder };
  }, [focusMode, currentPageData, isTextLikeBlock, getBlockOrder, cleanHtmlToText, splitIntoSentences]);

  // Focus mode handlers
  const handleFocusModeToggle = useCallback(() => {
    // Focus mode works only in reflow view with extracted content
    if (!focusMode) {
      if (!hasContent) {
        // No reflow content yet; keep original view and do not enable
        // You can replace alert with a toast if desired
        alert('Focus mode requires reflow text. Please wait for OCR or switch to a processed page.');
        return;
      }
      if (viewMode !== 'reflow') {
        setViewMode('reflow');
      }
      setFocusedLineIndex(0);
      setFocusMode(true);
    } else {
      setFocusMode(false);
    }
  }, [focusMode, hasContent, viewMode]);

  const handleFocusNext = useCallback(() => {
    if (!focusMode) return;
    const totalLines = focusLineIndex.total;
    if (totalLines <= 0) return;
    const step = 1; // sentence-by-sentence
    setFocusedLineIndex(prev => {
      const newIndex = Math.min(totalLines - 1, prev + step);
      // Auto-scroll to focused element
      setTimeout(() => {
        const focusedElement = document.querySelector('.focus-active');
        if (focusedElement) {
          focusedElement.scrollIntoView({ 
            behavior: 'smooth', 
            block: 'center',
            inline: 'nearest'
          });
        }
      }, 100);
      return newIndex;
    });
  }, [focusMode, focusLineIndex.total]);

  const handleFocusPrevious = useCallback(() => {
    if (!focusMode) return;
    const step = 1;
    setFocusedLineIndex(prev => {
      const newIndex = Math.max(0, prev - step);
      // Auto-scroll to focused element
      setTimeout(() => {
        const focusedElement = document.querySelector('.focus-active');
        if (focusedElement) {
          focusedElement.scrollIntoView({ 
            behavior: 'smooth', 
            block: 'center',
            inline: 'nearest'
          });
        }
      }, 100);
      return newIndex;
    });
  }, [focusMode]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      
      switch (e.key) {
        case 'PageUp':
        case 'k':
        case 'K':
          if (focusMode) {
            e.preventDefault();
            handleFocusPrevious();
          } else {
            e.preventDefault();
            setCurrentPage(prev => Math.max(1, prev - 1));
          }
          break;
        case 'PageDown':
        case 'j':
        case 'J':
          if (focusMode) {
            e.preventDefault();
            handleFocusNext();
          } else {
            e.preventDefault();
            setCurrentPage(prev => Math.min(pdfData.pages, prev + 1));
          }
          break;
        case '/':
          e.preventDefault();
          setFloatingSearchOpen(true);
          setTimeout(() => {
            const searchInput = document.querySelector('.floating-search-input');
            if (searchInput) searchInput.focus();
          }, 100);
          break;
        case 'ArrowUp':
          if (floatingSearchOpen && searchResults.length > 0) {
            e.preventDefault();
            goToPrevResult();
          } else if (focusMode) {
            e.preventDefault();
            handleFocusPrevious();
          }
          break;
        case 'ArrowDown':
          if (floatingSearchOpen && searchResults.length > 0) {
            e.preventDefault();
            goToNextResult();
          } else if (focusMode) {
            e.preventDefault();
            handleFocusNext();
          }
          break;
        case 'Escape':
          e.preventDefault();
          if (focusMode) {
            setFocusMode(false);
          } else if (e.ctrlKey || e.metaKey) {
            // Ctrl+Escape or Cmd+Escape: Clear highlights
            setSearchResults([]);
            setCurrentSearchIndex(0);
            setSearchQuery('');
          } else {
            // Regular Escape: Close search
            setFloatingSearchOpen(false);
            setShowSearchPopup(false);
            setLeftSidebarOpen(false);
            setRightDrawerOpen(false);
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pdfData.pages, floatingSearchOpen, searchResults.length, focusMode, goToNextResult, goToPrevResult, handleFocusNext, handleFocusPrevious]);

  const handleBack = useCallback(() => {
    navigate('/dashboard');
  }, [navigate]);

  const handleZoomIn = useCallback(() => {
    setZoomLevel(prev => Math.min(200, prev + 25));
  }, []);

  const handleZoomOut = useCallback(() => {
    setZoomLevel(prev => Math.max(50, prev - 25));
  }, []);

  const handlePageChange = useCallback((newPage) => {
    setCurrentPage(Math.max(1, Math.min(pdfData.pages, newPage)));
  }, [pdfData.pages]);

  const handleFontSizeIncrease = useCallback(() => {
    setFontSize(prev => Math.min(24, prev + 2));
  }, []);

  const handleFontSizeDecrease = useCallback(() => {
    setFontSize(prev => Math.max(12, prev - 2));
  }, []);

  // Fetch synonyms for a word using Free Dictionary API
  const fetchSynonyms = useCallback(async (word) => {
    if (!word || word.trim() === '') return;
    
    setLoadingSynonyms(true);
    try {
      // Use Free Dictionary API (free, no API key required)
      const response = await fetch(`https://api.dictionaryapi.dev/api/v2/entries/en/${encodeURIComponent(word.toLowerCase())}`);
      
      if (response.ok) {
        const data = await response.json();
        if (data && data.length > 0) {
          const entry = data[0];
          
          // Extract synonyms from meanings
          const synonyms = [];
          if (entry.meanings) {
            entry.meanings.forEach(meaning => {
              if (meaning.synonyms && meaning.synonyms.length > 0) {
                synonyms.push(...meaning.synonyms);
              }
            });
          }
          
          // Remove duplicates
          const uniqueSynonyms = [...new Set(synonyms)];
          
          setWordSynonyms({
            word: word,
            definition: entry.meanings?.[0]?.definitions?.[0]?.definition || 'No definition available',
            synonyms: uniqueSynonyms.slice(0, 8), // Limit to 8 synonyms
            phonetic: entry.phonetic || ''
          });
        } else {
          setWordSynonyms({
            word: word,
            definition: 'No definition found',
            synonyms: [],
            phonetic: ''
          });
        }
      } else {
        setWordSynonyms({
          word: word,
          definition: 'Word not found in dictionary',
          synonyms: [],
          phonetic: ''
        });
      }
    } catch (error) {
      console.error('Error fetching synonyms:', error);
      setWordSynonyms({
        word: word,
        definition: 'Error fetching definition',
        synonyms: [],
        phonetic: ''
      });
    } finally {
      setLoadingSynonyms(false);
    }
  }, []);

  // Handle word double-click to show synonyms
  useEffect(() => {
    const handleDoubleClick = (e) => {
      const selection = window.getSelection();
      const selectedText = selection.toString().trim();
      
      if (selectedText && selectedText.split(/\s+/).length === 1) {
        // Single word selected
        const range = selection.getRangeAt(0);
        const rect = range.getBoundingClientRect();
        
        setSynonymPopupPosition({
          x: rect.left + rect.width / 2,
          y: rect.top - 10
        });
        
        setSelectedWord(selectedText);
        fetchSynonyms(selectedText);
      } else if (selectedText) {
        // Multiple words selected - clear
        setSelectedWord(null);
        setWordSynonyms(null);
      }
    };
    
    document.addEventListener('dblclick', handleDoubleClick);
    
    return () => {
      document.removeEventListener('dblclick', handleDoubleClick);
    };
  }, [fetchSynonyms]);





  return (
    <div className={`reader ${theme}`}>
      <div className="reader-container">
        {/* Unified Header */}
        <header className="reader-header">
          <div className="header-left">
            <button className="back-button" onClick={handleBack} title="Back to Dashboard">
              <ArrowLeft size={18} />
            </button>
            <div className="document-info">
              <FileText size={18} />
              <span className="document-title">{pdfData.title}</span>
            </div>
          </div>

          <div className="header-center">
            <div className="page-controls">
              <button 
                className="page-nav-button" 
                onClick={() => handlePageChange(currentPage - 1)}
                disabled={currentPage === 1}
                title="Previous page (K)"
              >
                <ChevronLeft size={16} />
              </button>
              <div className="page-indicator">
                <input 
                  type="number" 
                  value={currentPage} 
                  onChange={(e) => handlePageChange(parseInt(e.target.value) || 1)}
                  min="1" 
                  max={pdfData.pages}
                  className="page-input"
                />
                <span className="page-total">of {pdfData.pages}</span>
              </div>
              <button 
                className="page-nav-button" 
                onClick={() => handlePageChange(currentPage + 1)}
                disabled={currentPage === pdfData.pages}
                title="Next page (J)"
              >
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="zoom-controls">
              <button className="zoom-button" onClick={handleZoomOut} title="Zoom out">
                <ZoomOut size={16} />
              </button>
              <span className="zoom-level">{zoomLevel}%</span>
              <button className="zoom-button" onClick={handleZoomIn} title="Zoom in">
                <ZoomIn size={16} />
              </button>
            </div>
          </div>

          <div className="header-right">
            {/* Audio Reader Button */}
            <button 
              className="audio-reader-button"
              onClick={() => navigate(`/audio-reader/${id}`, {
                state: {
                  pdf: pdfData,
                  documentData: documentData
                }
              })}
              title="Open Audio Reader (Accessibility Mode)"
            >
              🎧
              <span>Audio Reader</span>
            </button>

            {/* Segmented Control for Original/Reflow */}
            <div className="mode-segmented-control">
              <button 
                className={`mode-button ${viewMode === 'original' ? 'active' : ''}`}
                onClick={() => setViewMode('original')}
              >
                Original
              </button>
              <button 
                className={`mode-button ${viewMode === 'reflow' ? 'active' : ''}`}
                onClick={() => setViewMode('reflow')}
              >
                Reflow
              </button>
            </div>
          </div>
        </header>

        {/* Quick Settings Strip */}
        <div className="quick-settings">
          <div className="settings-group">
            {/* Font Family Selector */}
            <div className="setting-dropdown">
              <button 
                className={`setting-button ${fontFamily !== 'default' ? 'active' : ''}`}
                onClick={() => setShowFontMenu(!showFontMenu)}
                title="Font family"
              >
                <Type size={14} />
                Font
              </button>
              {showFontMenu && (
                <div className="dropdown-menu">
                  <button 
                    className={fontFamily === 'default' ? 'active' : ''}
                    onClick={() => { setFontFamily('default'); setShowFontMenu(false); }}
                  >
                    Default
                  </button>
                  <button 
                    className={fontFamily === 'dyslexic' ? 'active' : ''}
                    onClick={() => { setFontFamily('dyslexic'); setShowFontMenu(false); }}
                  >
                    OpenDyslexic
                  </button>
                  <button 
                    className={fontFamily === 'serif' ? 'active' : ''}
                    onClick={() => { setFontFamily('serif'); setShowFontMenu(false); }}
                  >
                    Serif
                  </button>
                  <button 
                    className={fontFamily === 'mono' ? 'active' : ''}
                    onClick={() => { setFontFamily('mono'); setShowFontMenu(false); }}
                  >
                    Monospace
                  </button>
                </div>
              )}
            </div>
            
            <div className="font-size-controls">
              <button className="setting-button" onClick={handleFontSizeDecrease} title="Decrease font size">
                <Minus size={14} />
                A−
              </button>
              <button className="setting-button" onClick={handleFontSizeIncrease} title="Increase font size">
                <Plus size={14} />
                A+
              </button>
            </div>

            {/* Background Theme Selector */}
            <div className="setting-dropdown">
              <button 
                className={`setting-button ${backgroundTheme !== 'default' ? 'active' : ''}`}
                onClick={() => setShowThemeMenu(!showThemeMenu)}
                title="Background theme"
              >
                {backgroundTheme === 'default' ? '🎨' : '🌈'}
                Theme
              </button>
              {showThemeMenu && (
                <div className="dropdown-menu">
                  <button 
                    className={backgroundTheme === 'default' ? 'active' : ''}
                    onClick={() => { setBackgroundTheme('default'); setShowThemeMenu(false); }}
                  >
                    <span className="theme-dot" style={{background: '#ffffff'}}></span>
                    Default
                  </button>
                  <button 
                    className={backgroundTheme === 'beige' ? 'active' : ''}
                    onClick={() => { setBackgroundTheme('beige'); setShowThemeMenu(false); }}
                  >
                    <span className="theme-dot" style={{background: '#fdfbf7'}}></span>
                    Beige
                  </button>
                  <button 
                    className={backgroundTheme === 'sepia' ? 'active' : ''}
                    onClick={() => { setBackgroundTheme('sepia'); setShowThemeMenu(false); }}
                  >
                    <span className="theme-dot" style={{background: '#f4ecd8'}}></span>
                    Sepia
                  </button>
                  <button 
                    className={backgroundTheme === 'mint' ? 'active' : ''}
                    onClick={() => { setBackgroundTheme('mint'); setShowThemeMenu(false); }}
                  >
                    <span className="theme-dot" style={{background: '#e8f5f1'}}></span>
                    Mint
                  </button>
                  <button 
                    className={backgroundTheme === 'dark-blue' ? 'active' : ''}
                    onClick={() => { setBackgroundTheme('dark-blue'); setShowThemeMenu(false); }}
                  >
                    <span className="theme-dot" style={{background: '#1e2a3a'}}></span>
                    Night Blue
                  </button>
                </div>
              )}
            </div>



            <button 
              className={`setting-button ${theme === 'dark' ? 'active' : ''}`}
              onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
              title="Toggle dark mode"
            >
              {theme === 'dark' ? '☀️' : '🌙'}
            </button>

            <button 
              className={`setting-button ${focusMode ? 'active' : ''}`}
              onClick={handleFocusModeToggle}
              title="Focus mode - line-by-line reading (Use arrow keys to navigate)"
            >
              <Target size={14} />
              Focus
            </button>

            <button 
              className="setting-button"
              onClick={() => setRightDrawerOpen(!rightDrawerOpen)}
              title="Toggle annotations"
            >
              <MessageSquare size={16} />
            </button>
            
            <button 
              className="setting-button"
              onClick={() => setChatbotOpen(!chatbotOpen)}
              title="AI Assistant"
            >
              <MessageCircle size={16} />
            </button>
          </div>
        </div>

        {/* Main Content Area */}
        <div className="reader-main">
          {/* Left Sidebar */}
          <AnimatePresence>
            {leftSidebarOpen && (
              <motion.aside 
                className="left-sidebar"
                initial={{ x: -300, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: -300, opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <div className="sidebar-tabs">
                  <button 
                    className={`tab-button ${activeLeftTab === 'bookmarks' ? 'active' : ''}`}
                    onClick={() => setActiveLeftTab('bookmarks')}
                  >
                    <Bookmark size={16} />
                    Bookmarks
                  </button>
                </div>

                <div className="sidebar-content">
                  {activeLeftTab === 'bookmarks' && (
                    <div className="bookmarks-panel">
                      <div className="bookmark-item">
                        <Bookmark size={14} />
                        <span>Page 1 - Introduction</span>
                      </div>
                      <div className="bookmark-item">
                        <Bookmark size={14} />
                        <span>Page 5 - Key Concepts</span>
                      </div>
                      <div className="no-bookmarks">No bookmarks yet</div>
                    </div>
                  )}
                </div>
              </motion.aside>
            )}
          </AnimatePresence>

          {/* Content Area */}
          <main className={`content-area theme-${backgroundTheme} font-${fontFamily} ${focusMode ? 'focus-mode-active' : ''}`}>
            {/* Focus Mode Indicator */}
            {focusMode && (
              <motion.div
                className="focus-mode-indicator"
                initial={{ opacity: 0, y: -20 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -20 }}
                style={{
                  position: 'fixed',
                  top: '80px',
                  right: '20px',
                  background: 'rgba(59, 130, 246, 0.9)',
                  color: 'white',
                  padding: '8px 16px',
                  borderRadius: '20px',
                  fontSize: '12px',
                  fontWeight: '500',
                  zIndex: 1000,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  backdropFilter: 'blur(8px)',
                  border: '1px solid rgba(255, 255, 255, 0.2)'
                }}
              >
                <Target size={12} />
                Focus Mode Active
                <span style={{ opacity: 0.7, fontSize: '10px' }}>
                  (↑↓ or j/k to navigate, Esc to exit)
                </span>
              </motion.div>
            )}

            
            <div className="content-wrapper" style={{ fontSize: `${fontSize}px` }}>
              {needsOcr && (
                <motion.div 
                  className="ocr-banner"
                  initial={{ opacity: 0, y: -20 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3 }}
                >
                  <div className="banner-content">
                    <Loader2 size={16} className="spinner" />
                    <span>Reflow not available yet — OCR in progress</span>
                    <button 
                      className="view-original-button"
                      onClick={() => setViewMode('original')}
                    >
                      View Original
                    </button>
                  </div>
                </motion.div>
              )}

              <div className={`page-content ${viewMode}`}>
                {loadingDocument ? (
                  <div className="loading-content">
                    <Loader2 size={48} className="spinner" />
                    <p>Loading document...</p>
                  </div>
                ) : viewMode === 'original' ? (
                  <div className="original-page" style={{ transform: `scale(${zoomLevel / 100})` }}>
                    {currentPageData?.original_image ? (
                      <img 
                        src={currentPageData.original_image} 
                        alt={`Page ${currentPage}`}
                        className="page-image-render"
                      />
                    ) : (
                      <div className="page-image">
                        <div className="page-placeholder">
                          <FileText size={48} />
                          <p>Original Page {currentPage}</p>
                          <p className="page-description">PDF page rendering</p>
                        </div>
                      </div>
                    )}
                  </div>
                ) : canShowReflow ? (
                  <div className="reflow-content">
                    {currentPageData.content_blocks && Array.isArray(currentPageData.content_blocks) && (() => {
                      const textBlocks = (currentPageData.content_blocks || [])
                        .filter((block) => isTextLikeBlock(block))
                        .sort((a, b) => getBlockOrder(a) - getBlockOrder(b));
                      
                      return currentPageData.content_blocks
                        .sort((a, b) => getBlockOrder(a) - getBlockOrder(b))
                        .map((block, index) => {
                          if (!block) return null;
                          
                          // Determine per-block focus state based on sentence index
                          const textBlockIndex = textBlocks.findIndex(textBlock => getBlockOrder(textBlock) === getBlockOrder(block));
                          const isTextBlock = textBlockIndex !== -1;
                          const blockOrder = getBlockOrder(block);
                          const blockFocusInfo = focusLineIndex.byOrder[blockOrder];
                          const blockHasFocusedSentence = !!(focusMode && blockFocusInfo && focusedLineIndex >= blockFocusInfo.start && focusedLineIndex < (blockFocusInfo.start + blockFocusInfo.count));
                          const isFocused = focusMode && isTextBlock && blockHasFocusedSentence;
                          const shouldDim = focusMode && isTextBlock && !blockHasFocusedSentence;

                          // Render text blocks (paragraph, text, heading, header, caption, formula)
                          if (block.type === 'paragraph' || block.type === 'text' || block.type === 'heading' || 
                              block.content_type === 'text' || block.content_type === 'header' || 
                              block.content_type === 'caption' || block.content_type === 'formula') {
                            return (
                      <motion.div
                        key={`${block.page_number}-${block.order}`}
                        className={`content-block ${block.type} ${shouldDim ? 'focus-dimmed' : ''}`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ 
                          opacity: shouldDim ? focusSettings.dimIntensity : 1, 
                          y: 0,
                          scale: isFocused ? 1.02 : 1
                        }}
                        transition={{ duration: 0.3, delay: focusMode ? 0 : index * 0.05 }}
                        style={{
                          // Do not blur the whole block if it contains the focused sentence
                          filter: shouldDim ? `blur(${focusSettings.blurIntensity}px)` : 'none',
                          transition: 'all 0.3s ease',
                          transform: isFocused ? 'translateZ(0)' : 'none',
                          position: 'relative',
                          zIndex: isFocused ? 10 : 1
                        }}
                      >
                        {/* Enhanced content rendering based on content type */}
                        {block.content_type === 'formula' ? (
                          <div className="formula-content">
                            <code className="mathematical-formula">
                              {block.content || block.text}
                            </code>
                          </div>
                        ) : block.content_type === 'header' ? (
                          <h2 className="document-header">
                            {block.content || block.text}
                          </h2>
                        ) : block.content_type === 'caption' ? (
                          <figcaption className="image-caption">
                            {block.content || block.text}
                          </figcaption>
                        ) : (
                          <>
                            {focusMode ? (
                              (() => {
                                const plain = cleanHtmlToText(block.content || block.text || '');
                                const sentences = splitIntoSentences(plain);
                                const info = focusLineIndex.byOrder[getBlockOrder(block)] || { start: 0 };
                                // Render each sentence as a separate focusable line
                                return (
                                  <div className={`content-text ${block.content_type || block.type}`}>
                                    { (sentences.length > 0 ? sentences : [plain]).map((s, si) => {
                                      const globalIndex = info.start + si;
                                      const isSentenceFocused = focusMode && globalIndex === focusedLineIndex;
                                      const sentenceDim = focusMode && globalIndex !== focusedLineIndex;
                                      return (
                                        <div
                                          key={`s-${block.page_number}-${block.order}-${si}`}
                                          className={`focus-sentence ${isSentenceFocused ? 'focus-active' : ''} ${sentenceDim ? 'focus-dimmed' : ''}`}
                                          style={{
                                            filter: sentenceDim ? `blur(${focusSettings.blurIntensity}px)` : 'none',
                                            opacity: sentenceDim ? focusSettings.dimIntensity : 1,
                                            transition: 'all 0.3s ease',
                                            padding: '6px 0'
                                          }}
                                        >
                                          {s}
                                        </div>
                                      );
                                    })}
                                  </div>
                                );
                              })()
                            ) : (
                              <div 
                                className={`content-text ${block.content_type || block.type}`}
                                dangerouslySetInnerHTML={{
                                  __html: highlightSearchText(block.content || block.text, block.order || block.reading_order, currentPage)
                                }}
                              />
                            )}
                          </>
                        )}
                        
                        {/* Content type and confidence badges */}
                        <div className="content-badges">
                          {block.metadata?.layout_enhanced && (
                            <span className="layout-badge" title="Layout-aware extraction">
                              Layout
                            </span>
                          )}
                          
                          {block.metadata?.pdf_confidence !== undefined && (
                            <span className={`confidence-badge ${
                              block.metadata.pdf_confidence > 0.8 ? 'high' :
                              block.metadata.pdf_confidence > 0.6 ? 'medium' : 'low'
                            }`} title={`Processing confidence: ${(block.metadata.pdf_confidence * 100).toFixed(0)}%`}>
                              {block.metadata.pdf_confidence > 0.8 ? 'High' :
                               block.metadata.pdf_confidence > 0.6 ? 'Med' : 'Low'}
                            </span>
                          )}
                          
                          {block.metadata?.grouped && (
                            <span className="grouped-badge" title="Text grouped from multiple lines">
                              Grouped
                            </span>
                          )}
                          
                          {block.metadata?.specialized_processing && (
                            <span className="specialized-badge" title={`Processed with ${block.metadata.specialized_model}`}>
                              {block.metadata.specialized_model}
                            </span>
                          )}
                          
                          {block.metadata?.ocr && (
                            <span className="ocr-badge" title={`OCR Confidence: ${(block.metadata.confidence || 0).toFixed(0)}%`}>
                              OCR
                            </span>
                          )}
                          
                          {(() => {
                            const contentType = block.content_type || block.type;
                            // Only show badges for special content types, not regular text
                            const specialTypes = ['header', 'heading', 'caption', 'formula', 'image', 'diagram', 'chart', 'table'];
                            
                            if (specialTypes.includes(contentType)) {
                              const typeLabels = {
                                'header': 'Header',
                                'heading': 'Header', 
                                'caption': 'Caption',
                                'formula': 'Formula',
                                'image': 'Image',
                                'diagram': 'Diagram', 
                                'chart': 'Chart',
                                'table': 'Table'
                              };
                              
                              return (
                                <span className={`type-badge ${contentType}`} 
                                      title={`Content type: ${contentType}`}>
                                  {typeLabels[contentType] || contentType.charAt(0).toUpperCase() + contentType.slice(1)}
                                </span>
                              );
                            }
                            return null;
                          })()}
                        </div>
                      </motion.div>
                          );
                        }
                        
                        // Render table blocks
                        if (block.type === 'table') {
                          return (
                            <motion.div
                              key={`${block.page_number}-${block.order}`}
                              className="content-block table"
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ 
                                opacity: 1, 
                                y: 0,
                                scale: 1
                              }}
                              transition={{ duration: 0.3, delay: index * 0.05 }}
                            >
                              <div 
                                className="reflow-table"
                                dangerouslySetInnerHTML={{
                                  __html: highlightSearchText(block.content, block.order, currentPage)
                                }}
                              />
                              {block.metadata?.table_type && (
                                <span className="table-badge" title={`Table with ${block.metadata.rows || 0} rows`}>
                                  TABLE
                                </span>
                              )}
                            </motion.div>
                          );
                        }
                        
                        // Render image blocks with enhanced layout
                        if (block.type === 'image') {
                          const isNonTextContent = block.metadata?.is_non_text;
                          const contentType = block.metadata?.content_type || 'image';
                          const associatedRegions = block.metadata?.associated_regions || [];
                          
                          // Find associated caption if any
                          const associatedCaption = associatedRegions.length > 0 ? 
                            currentPageData.content_blocks?.find(b => 
                              associatedRegions.includes(b.order) && 
                              (b.metadata?.content_type === 'caption' || b.type === 'caption')
                            ) : null;
                          
                          return (
                            <motion.div
                              key={`${block.page_number}-${block.order}`}
                              className={`content-block image ${contentType} ${shouldDim ? 'focus-dimmed' : ''}`}
                              initial={{ opacity: 0, scale: 0.95 }}
                              animate={{ 
                                opacity: shouldDim ? focusSettings.dimIntensity : 1, 
                                scale: 1 
                              }}
                              transition={{ duration: 0.3, delay: index * 0.05 }}
                              style={{
                                filter: shouldDim ? `blur(${focusSettings.blurIntensity}px)` : 'none',
                                position: 'relative'
                              }}
                            >
                              {!isNonTextContent ? (
                                <img 
                                  src={block.content} 
                                  alt={`Page ${block.page_number} content`}
                                  className="content-image"
                                />
                              ) : (
                                <div className={`placeholder-content ${contentType}`}>
                                  <div className="placeholder-icon">
                                    {contentType === 'diagram' && <Target size={32} />}
                                    {contentType === 'chart' && <BarChart size={32} />} 
                                    {contentType === 'table' && <Grid size={32} />}
                                    {contentType === 'image' && <Image size={32} />}
                                  </div>
                                  <span className="placeholder-label">
                                    {contentType.toUpperCase()}
                                  </span>
                                </div>
                              )}
                              
                              {/* Content type badge */}
                              <span className={`content-badge ${contentType}`} 
                                    title={`${contentType} content (confidence: ${(block.metadata?.confidence || 0).toFixed(0)}%)`}>
                                {contentType.charAt(0).toUpperCase() + contentType.slice(1)}
                              </span>
                              
                              {/* Associated caption */}
                              {associatedCaption && (
                                <div className="associated-caption">
                                  <small>{associatedCaption.content}</small>
                                </div>
                              )}
                            </motion.div>
                          );
                        }
                        
                        return null;
                      });
                    })()}
                  </div>
                ) : null}
              </div>
            </div>
          </main>

          {/* Right Drawer */}
          <AnimatePresence>
            {rightDrawerOpen && (
              <motion.aside 
                className="right-drawer"
                initial={{ x: 300, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 300, opacity: 0 }}
                transition={{ duration: 0.3 }}
              >
                <div className="drawer-header">
                  <h3>Annotations</h3>
                  <button 
                    className="close-drawer"
                    onClick={() => setRightDrawerOpen(false)}
                  >
                    ×
                  </button>
                </div>
                <div className="drawer-content">
                  <div className="no-annotations">
                    <MessageSquare size={24} />
                    <p>No annotations yet</p>
                    <p className="annotation-hint">Add annotations by selecting text</p>
                  </div>
                </div>
              </motion.aside>
            )}
          </AnimatePresence>
        </div>



        {/* PDF Chatbot */}
        <PDFChatbot 
          pdfData={pdfData}
          currentPage={currentPage}
          isOpen={chatbotOpen}
          onToggle={() => setChatbotOpen(!chatbotOpen)}
        />

        {/* Floating Search */}
        {floatingSearchOpen && !chatbotOpen && (
          <motion.div 
            className="floating-search-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setFloatingSearchOpen(false)}
          >
            <motion.div 
              className="floating-search-container"
              initial={{ scale: 0.9, opacity: 0, y: -20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: -20 }}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Search Input */}
              <div className="floating-search-input-container">
                <Search size={20} className="floating-search-icon" />
                <input
                  type="text"
                  className="floating-search-input"
                  placeholder="Search in document..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      performSearch();
                    }
                    if (e.key === 'Escape') {
                      setFloatingSearchOpen(false);
                    }
                  }}
                />
                {searchQuery && (
                  <button 
                    className="floating-search-clear"
                    onClick={() => {
                      setSearchQuery('');
                      setSearchResults([]);
                    }}
                  >
                    <X size={16} />
                  </button>
                )}
              </div>

              {/* Search Results */}
              {searchQuery && (
                <div className="floating-search-results">
                  {searchResults.length > 0 ? (
                    <>
                      {/* Results Header */}
                      <div className="floating-search-header">
                        <div className="floating-search-count">
                          {searchResults.length} result{searchResults.length !== 1 ? 's' : ''} found
                        </div>
                        <div className="floating-search-nav">
                          <button 
                            className="floating-nav-btn"
                            onClick={goToPrevResult}
                            disabled={searchResults.length === 0}
                            title="Previous result (↑)"
                          >
                            <ChevronLeft size={16} />
                          </button>
                          <span className="floating-nav-indicator">
                            {currentSearchIndex + 1} / {searchResults.length}
                          </span>
                          <button 
                            className="floating-nav-btn"
                            onClick={goToNextResult}
                            disabled={searchResults.length === 0}
                            title="Next result (↓)"
                          >
                            <ChevronRight size={16} />
                          </button>
                          {searchResults.length > 0 && (
                            <button 
                              className="floating-nav-btn clear-highlights-btn"
                              onClick={() => {
                                setSearchResults([]);
                                setCurrentSearchIndex(0);
                                setSearchQuery('');
                              }}
                              title="Clear highlights"
                            >
                              <X size={16} />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Results List */}
                      <div className="floating-search-results-list">
                        {searchResults.map((result, index) => (
                          <div 
                            key={index}
                            className={`floating-search-result-item ${index === currentSearchIndex ? 'active' : ''}`}
                            onClick={() => {
                              setCurrentSearchIndex(index);
                              setCurrentPage(result.pageNumber);
                              // Scroll to the highlighted result after a short delay
                              setTimeout(() => {
                                const currentHighlight = document.querySelector('.highlight-current');
                                if (currentHighlight) {
                                  currentHighlight.scrollIntoView({ 
                                    behavior: 'smooth', 
                                    block: 'center',
                                    inline: 'nearest'
                                  });
                                }
                              }, 300);
                            }}
                          >
                            <div className="floating-result-page">Page {result.pageNumber}</div>
                            <div className="floating-result-context">
                              ...{result.context}...
                            </div>
                          </div>
                        ))}
                      </div>
                    </>
                  ) : (
                    <div className="floating-no-results">
                      <Search size={32} />
                      <p>No results found for "{searchQuery}"</p>
                    </div>
                  )}
                </div>
              )}

              {/* Action Icons */}
              <div className="floating-search-actions">
                <button 
                  className="action-icon-btn"
                  onClick={() => setFloatingSearchOpen(false)}
                  title="Close search (Esc)"
                >
                  <X size={14} />
                </button>
                <button 
                  className="action-icon-btn"
                  onClick={goToPrevResult}
                  disabled={searchResults.length === 0}
                  title="Previous result (↑)"
                >
                  <ChevronLeft size={14} />
                </button>
                <button 
                  className="action-icon-btn"
                  onClick={goToNextResult}
                  disabled={searchResults.length === 0}
                  title="Next result (↓)"
                >
                  <ChevronRight size={14} />
                </button>
                {searchResults.length > 0 && (
                  <button 
                    className="action-icon-btn clear-action-btn"
                    onClick={() => {
                      setSearchResults([]);
                      setCurrentSearchIndex(0);
                      setSearchQuery('');
                    }}
                    title="Clear highlights (Ctrl+Esc)"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}

        {/* Search Popup */}
        {showSearchPopup && (
          <motion.div 
            className="search-popup-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setShowSearchPopup(false)}
          >
            <motion.div 
              className="search-popup"
              initial={{ scale: 0.9, opacity: 0, y: -20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: -20 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="search-popup-header">
                <Search size={20} />
                <h3>Search in Document</h3>
                <button 
                  className="search-popup-close"
                  onClick={() => setShowSearchPopup(false)}
                >
                  <X size={20} />
                </button>
              </div>

              <div className="search-popup-body">
                <div className="search-input-wrapper">
                  <Search size={16} className="search-icon-input" />
                  <input
                    type="text"
                    className="search-popup-input"
                    placeholder="Type to search..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        performSearch();
                      }
                    }}
                  />
                  {searchQuery && (
                    <button 
                      className="clear-search-btn"
                      onClick={() => {
                        setSearchQuery('');
                        setSearchResults([]);
                      }}
                    >
                      <X size={16} />
                    </button>
                  )}
                </div>

                <button 
                  className="search-btn"
                  onClick={performSearch}
                  disabled={!searchQuery.trim()}
                >
                  Search
                </button>
              </div>

              {searchResults.length > 0 && (
                <div className="search-results-section">
                  <div className="search-results-header">
                    <span className="results-count">
                      {searchResults.length} result{searchResults.length !== 1 ? 's' : ''} found
                    </span>
                    <div className="search-navigation">
                      <span className="current-result">
                        {currentSearchIndex + 1} / {searchResults.length}
                      </span>
                      <button 
                        className="nav-btn"
                        onClick={goToPrevResult}
                        title="Previous result"
                      >
                        <ChevronLeft size={16} />
                      </button>
                      <button 
                        className="nav-btn"
                        onClick={goToNextResult}
                        title="Next result"
                      >
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="search-results-list">
                    {searchResults.map((result, index) => (
                      <div 
                        key={index}
                        className={`search-result-item ${index === currentSearchIndex ? 'active' : ''}`}
                        onClick={() => {
                          setCurrentSearchIndex(index);
                          setCurrentPage(result.pageNumber);
                        }}
                      >
                        <div className="result-page-number">Page {result.pageNumber}</div>
                        <div className="result-context">
                          ...{result.context}...
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {searchQuery && searchResults.length === 0 && (
                <div className="no-results">
                  <Search size={32} />
                  <p>No results found for "{searchQuery}"</p>
                </div>
              )}

              <div className="search-popup-footer">
                <span className="shortcut-hint">Press <kbd>/</kbd> to search • <kbd>Esc</kbd> to close</span>
              </div>
            </motion.div>
          </motion.div>
        )}

        {/* Synonym Popup */}
        {wordSynonyms && (
          <motion.div
            className="synonym-popup-overlay"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => {
              setWordSynonyms(null);
              setSelectedWord(null);
            }}
          >
            <motion.div
              className="synonym-popup"
              initial={{ scale: 0.9, opacity: 0, y: -20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 0.9, opacity: 0, y: -20 }}
              onClick={(e) => e.stopPropagation()}
              style={{
                left: synonymPopupPosition.x,
                top: synonymPopupPosition.y,
                transform: 'translate(-50%, -100%)'
              }}
            >
              <div className="synonym-popup-header">
                <Type size={16} />
                <span className="synonym-word">{wordSynonyms.word}</span>
                {wordSynonyms.phonetic && (
                  <span className="synonym-phonetic">{wordSynonyms.phonetic}</span>
                )}
                <button
                  className="synonym-close"
                  onClick={() => {
                    setWordSynonyms(null);
                    setSelectedWord(null);
                  }}
                >
                  <X size={16} />
                </button>
              </div>

              <div className="synonym-content">
                <div className="synonym-definition">
                  <strong>Definition:</strong> {wordSynonyms.definition}
                </div>

                {wordSynonyms.synonyms && wordSynonyms.synonyms.length > 0 && (
                  <div className="synonym-list">
                    <strong>Synonyms:</strong>
                    <div className="synonym-tags">
                      {wordSynonyms.synonyms.map((synonym, idx) => (
                        <span key={idx} className="synonym-tag">
                          {synonym}
                        </span>
                      ))}
                    </div>
                  </div>
                )}

                {loadingSynonyms && (
                  <div className="synonym-loading">
                    <Loader2 size={16} className="spinner" />
                    <span>Loading...</span>
                  </div>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}

        {/* Floating Search Button - hidden while chatbot open */}
        {!chatbotOpen && (
          <button 
            className="floating-search-button"
            onClick={() => setFloatingSearchOpen(true)}
            title="Search in document (Press /)"
          >
            <Search size={20} />
          </button>
        )}
      </div>
    </div>
  );
};

export default Reader;
