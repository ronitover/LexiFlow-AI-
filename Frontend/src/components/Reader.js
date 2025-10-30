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
  Volume2, 
  Play, 
  Pause, 
  SkipBack, 
  SkipForward,
  Type,
  Minus,
  Plus,
  Focus,
  Loader2,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  X,
  Eye,
  Target,
  Zap,
  Settings,
  RotateCcw,
  Play as PlayIcon,
  Pause as PauseIcon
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
  const [ttsPlaying, setTtsPlaying] = useState(false);
  const [backgroundTheme, setBackgroundTheme] = useState('default'); // default, beige, sepia, dark-blue, mint
  const [fontFamily, setFontFamily] = useState('default'); // default, dyslexic, serif, mono
  const [focusMode, setFocusMode] = useState(false);
  const [focusHighlightType, setFocusHighlightType] = useState('line'); // line, paragraph, sentence
  const [focusProgress, setFocusProgress] = useState(0);
  const [autoScroll, setAutoScroll] = useState(false);
  const [readingSpeed, setReadingSpeed] = useState(200); // words per minute
  const [fontSize, setFontSize] = useState(16);
  const [theme, setTheme] = useState('light');
  const [showThemeMenu, setShowThemeMenu] = useState(false);
  const [showFontMenu, setShowFontMenu] = useState(false);
  const [chatbotOpen, setChatbotOpen] = useState(false);
  const [documentData, setDocumentData] = useState(null);
  const [loadingDocument, setLoadingDocument] = useState(true);
  const [ttsWordIndex, setTtsWordIndex] = useState(null);
  const [ttsParagraphIndex, setTtsParagraphIndex] = useState(null);
  const [ttsSupported, setTtsSupported] = useState(true);
  const [ttsCurrentUtterance, setTtsCurrentUtterance] = useState(null);
  const [ttsTotalWords, setTtsTotalWords] = useState(0);
  const [ttsCurrentBlockIndex, setTtsCurrentBlockIndex] = useState(0);
  const [selectedWord, setSelectedWord] = useState(null);
  const [wordSynonyms, setWordSynonyms] = useState(null);
  const [synonymPopupPosition, setSynonymPopupPosition] = useState({ x: 0, y: 0 });
  const [loadingSynonyms, setLoadingSynonyms] = useState(false);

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

  // Helper function to add word-level spans for TTS highlighting
  const addTTSWordSpans = useCallback((htmlText, blockIndex) => {
    if (!htmlText || typeof htmlText !== 'string') return htmlText;
    
    // Check if this block is being read
    const isBeingRead = ttsParagraphIndex === blockIndex && ttsPlaying;
    
    
    if (!isBeingRead) {
      // For non-TTS blocks, return HTML as-is to preserve search highlights
      return htmlText;
    }
    
    // This block is being read - wrap words with spans
    // First, extract text content and preserve HTML structure
    let wordCount = 0;
    let result = htmlText;
    
    // Process text nodes only, avoiding HTML tags
    result = result.replace(/>([^<]+)</g, (match, textContent) => {
      // Process only the text content between tags
      const processedText = textContent.replace(/([^\s]+)(\s*)/g, (wordMatch, word, space) => {
        const currentWordIndex = wordCount++;
        const isCurrentWord = currentWordIndex === ttsWordIndex;
        const className = isCurrentWord ? 'tts-word-highlight' : 'tts-word';
        return `<span class="${className}" data-word-index="${currentWordIndex}">${word}</span>${space}`;
      });
      return `>${processedText}<`;
    });
    
    // Also handle text at the beginning or end of the string
    result = result.replace(/^([^<]+)/, (match, textContent) => {
      const processedText = textContent.replace(/([^\s]+)(\s*)/g, (wordMatch, word, space) => {
        const currentWordIndex = wordCount++;
        const isCurrentWord = currentWordIndex === ttsWordIndex;
        const className = isCurrentWord ? 'tts-word-highlight' : 'tts-word';
        return `<span class="${className}" data-word-index="${currentWordIndex}">${word}</span>${space}`;
      });
      return processedText;
    });
    
    return result;
  }, [ttsParagraphIndex, ttsWordIndex, ttsPlaying]);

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

  // Auto-scroll functionality for focus mode
  useEffect(() => {
    let interval;
    if (autoScroll && focusMode) {
      const scrollInterval = focusHighlightType === 'line' ? 3000 : 
                           focusHighlightType === 'sentence' ? 5000 : 8000;
      
      interval = setInterval(() => {
        setFocusProgress(prev => {
          const newProgress = prev + 0.05;
          if (newProgress >= 1) {
            // Move to next page or stop
            if (currentPage < pdfData.pages) {
              setCurrentPage(currentPage + 1);
              return 0;
            } else {
              setAutoScroll(false);
              return 1;
            }
          }
          return newProgress;
        });
        
        // Also scroll the content to keep the focused content in view
        const focusedElements = document.querySelectorAll('.focus-active');
        if (focusedElements.length > 0) {
          focusedElements[0].scrollIntoView({ 
            behavior: 'smooth', 
            block: 'center',
            inline: 'nearest'
          });
        }
      }, scrollInterval / 20); // Smooth progress updates
    }
    
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [autoScroll, focusMode, readingSpeed, focusHighlightType, currentPage, pdfData.pages]);

  // Reset focus progress when page changes
  useEffect(() => {
    setFocusProgress(0);
  }, [currentPage]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      
      switch (e.key) {
        case 'PageUp':
        case 'k':
        case 'K':
          e.preventDefault();
          setCurrentPage(prev => Math.max(1, prev - 1));
          break;
        case 'PageDown':
        case 'j':
        case 'J':
          e.preventDefault();
          setCurrentPage(prev => Math.min(pdfData.pages, prev + 1));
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
          }
          break;
        case 'ArrowDown':
          if (floatingSearchOpen && searchResults.length > 0) {
            e.preventDefault();
            goToNextResult();
          }
          break;
        case 'Escape':
          e.preventDefault();
          if (e.ctrlKey || e.metaKey) {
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
  }, [pdfData.pages]);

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

  const currentPageData = pdfContent[currentPage - 1];
  const hasContent = currentPageData?.content_blocks && currentPageData.content_blocks.length > 0;
  const canShowReflow = viewMode === 'reflow' && hasContent;
  const needsOcr = viewMode === 'reflow' && !hasContent;

  // TTS Functionality with word-by-word highlighting
  const handleTTSToggle = useCallback(() => {
    // Check browser support
    if (!('speechSynthesis' in window)) {
      console.error('Text-to-speech is not supported in this browser');
      setTtsSupported(false);
      return;
    }

    if (ttsPlaying) {
      // Stop speech
      window.speechSynthesis.cancel();
      setTtsPlaying(false);
      setTtsWordIndex(null);
      setTtsParagraphIndex(null);
    } else {
      // Start speech
      if (currentPageData?.content_blocks) {
        const textBlocks = currentPageData.content_blocks
          .filter(block => block.type === 'paragraph' || block.type === 'text' || block.type === 'heading' || block.type === 'table')
          .sort((a, b) => a.order - b.order);
        
        // Process text blocks consistently
        const processedBlocks = textBlocks.map(block => {
          let cleanText = block.content;
          if (block.type === 'table') {
            // Convert table HTML to readable text
            cleanText = block.content
              .replace(/<table>/g, 'Table: ')
              .replace(/<\/table>/g, '. End of table.')
              .replace(/<tr>/g, 'Row: ')
              .replace(/<\/tr>/g, '. ')
              .replace(/<th>/g, 'Header: ')
              .replace(/<\/th>/g, '. ')
              .replace(/<td>/g, '')
              .replace(/<\/td>/g, '. ')
              .replace(/\s+/g, ' ')
              .trim();
          } else {
            // Remove HTML tags from other content types
            cleanText = block.content.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
          }
          return {
            ...block,
            cleanText,
            wordCount: countWords(cleanText)
          };
        });
        
        const fullText = processedBlocks.map(block => block.cleanText).join('. ');
        
        // Calculate word offsets for each block
        const blockWordOffsets = [0];
        for (let i = 0; i < processedBlocks.length; i++) {
          blockWordOffsets.push(blockWordOffsets[i] + processedBlocks[i].wordCount);
        }
        
        const utterance = new SpeechSynthesisUtterance(fullText);
        utterance.rate = 0.9;
        utterance.pitch = 1;
        utterance.volume = 1;
        
        // Add error handling
        utterance.onerror = (event) => {
          console.error('TTS Error:', event.error);
          setTtsPlaying(false);
          setTtsWordIndex(null);
          setTtsParagraphIndex(null);
        };
        
        // Check if onboundary is supported
        let boundarySupported = false;
        
        utterance.onboundary = (event) => {
          boundarySupported = true;
          if (event.name === 'word') {
            // Get the text before the boundary
            const beforeBoundary = fullText.substring(0, event.charIndex);
            
            // Count words using the same logic as countWords function
            const words = beforeBoundary.replace(/\s+/g, ' ').trim().split(/\s+/).filter(w => w.length > 0);
            const globalWordIndex = words.length - 1;
            
            // Find which block this word is in
            let paraIndex = 0;
            for (let i = 0; i < blockWordOffsets.length - 1; i++) {
              if (globalWordIndex < blockWordOffsets[i + 1]) {
                paraIndex = i;
                break;
              }
            }
            
            // Calculate word index within the current block
            const localWordIndex = globalWordIndex - blockWordOffsets[paraIndex];
            
            
            setTtsParagraphIndex(processedBlocks[paraIndex]?.order || paraIndex);
            setTtsWordIndex(localWordIndex);
            
            // Scroll the highlighted word into view after a short delay
            setTimeout(() => {
              const highlightedElements = document.querySelectorAll('.tts-word-highlight');
              if (highlightedElements.length > 0) {
                highlightedElements[0].scrollIntoView({ 
                  behavior: 'smooth', 
                  block: 'center',
                  inline: 'nearest'
                });
              }
            }, 50);
          }
        };
        
        utterance.onstart = () => {
          setTtsPlaying(true);
          
          // If onboundary is not supported, show a warning
          setTimeout(() => {
            if (!boundarySupported) {
              console.warn('Word highlighting not supported in this browser');
              // Set a general highlighting state
              setTtsParagraphIndex(0);
              setTtsWordIndex(0);
            }
          }, 100);
        };
        
        utterance.onend = () => {
          setTtsPlaying(false);
          setTtsWordIndex(null);
          setTtsParagraphIndex(null);
        };
        
        // Start with the first block
        const firstBlock = processedBlocks[0];
        setTtsCurrentBlockIndex(0);
        setTtsParagraphIndex(firstBlock.order);
        setTtsWordIndex(0);
        
        const firstUtterance = new SpeechSynthesisUtterance(firstBlock.cleanText);
        firstUtterance.rate = 0.9;
        firstUtterance.pitch = 1;
        firstUtterance.volume = 1;
        
        firstUtterance.onboundary = (event) => {
          if (event.name === 'word') {
            const beforeBoundary = firstBlock.cleanText.substring(0, event.charIndex);
            const words = beforeBoundary.replace(/\s+/g, ' ').trim().split(/\s+/).filter(w => w.length > 0);
            setTtsWordIndex(words.length - 1);
          }
        };
        
        firstUtterance.onend = () => {
          // Auto-advance to next block or stop
          if (processedBlocks.length > 1) {
            // Move to next block and continue
            const nextBlockIndex = 1;
            setTtsCurrentBlockIndex(nextBlockIndex);
            setTtsParagraphIndex(processedBlocks[nextBlockIndex].order);
            setTtsWordIndex(0);
            
            // Start reading the next block
            setTimeout(() => {
              const nextBlock = processedBlocks[nextBlockIndex];
              const nextUtterance = new SpeechSynthesisUtterance(nextBlock.cleanText);
              nextUtterance.rate = 0.9;
              nextUtterance.pitch = 1;
              nextUtterance.volume = 1;
              
              nextUtterance.onboundary = (event) => {
                if (event.name === 'word') {
                  const beforeBoundary = nextBlock.cleanText.substring(0, event.charIndex);
                  const words = beforeBoundary.replace(/\s+/g, ' ').trim().split(/\s+/).filter(w => w.length > 0);
                  setTtsWordIndex(words.length - 1);
                }
              };
              
              nextUtterance.onend = () => {
                setTtsPlaying(false);
                setTtsWordIndex(null);
                setTtsParagraphIndex(null);
                setTtsCurrentBlockIndex(0);
              };
              
              nextUtterance.onerror = (event) => {
                console.error('TTS Error:', event.error);
                setTtsPlaying(false);
              };
              
              window.speechSynthesis.speak(nextUtterance);
            }, 100);
          } else {
            setTtsPlaying(false);
            setTtsWordIndex(null);
            setTtsParagraphIndex(null);
            setTtsCurrentBlockIndex(0);
          }
        };
        
        firstUtterance.onerror = (event) => {
          console.error('TTS Error:', event.error);
          setTtsPlaying(false);
        };
        
        window.speechSynthesis.speak(firstUtterance);
      }
    }
  }, [ttsPlaying, currentPageData, countWords]);

  // TTS Skip Forward - Skip to next paragraph
  const handleTTSSkipForward = useCallback(() => {
    if (!ttsPlaying || !currentPageData?.content_blocks) return;
    
    const textBlocks = currentPageData.content_blocks
      .filter(block => block.type === 'paragraph' || block.type === 'text' || block.type === 'heading' || block.type === 'table')
      .sort((a, b) => a.order - b.order);
    
    if (ttsCurrentBlockIndex < textBlocks.length - 1) {
      // Skip to next block
      const nextBlockIndex = ttsCurrentBlockIndex + 1;
      setTtsCurrentBlockIndex(nextBlockIndex);
      setTtsParagraphIndex(textBlocks[nextBlockIndex].order);
      setTtsWordIndex(0);
      
      // Cancel current speech and start next block
      window.speechSynthesis.cancel();
      
      // Start reading the next block
      setTimeout(() => {
        const nextBlock = textBlocks[nextBlockIndex];
        const utterance = new SpeechSynthesisUtterance(nextBlock.content);
        utterance.rate = 0.9;
        utterance.pitch = 1;
        utterance.volume = 1;
        
        utterance.onboundary = (event) => {
          if (event.name === 'word') {
            const beforeBoundary = nextBlock.content.substring(0, event.charIndex);
            const words = beforeBoundary.replace(/\s+/g, ' ').trim().split(/\s+/).filter(w => w.length > 0);
            setTtsWordIndex(words.length - 1);
          }
        };
        
        utterance.onend = () => {
          // Auto-advance to next block or stop
          if (nextBlockIndex < textBlocks.length - 1) {
            // Move to next block
            const nextNextBlockIndex = nextBlockIndex + 1;
            setTtsCurrentBlockIndex(nextNextBlockIndex);
            setTtsParagraphIndex(textBlocks[nextNextBlockIndex].order);
            setTtsWordIndex(0);
            
            // Start reading the next block
            setTimeout(() => {
              const nextNextBlock = textBlocks[nextNextBlockIndex];
              const nextNextUtterance = new SpeechSynthesisUtterance(nextNextBlock.content);
              nextNextUtterance.rate = 0.9;
              nextNextUtterance.pitch = 1;
              nextNextUtterance.volume = 1;
              
              nextNextUtterance.onboundary = (event) => {
                if (event.name === 'word') {
                  const beforeBoundary = nextNextBlock.content.substring(0, event.charIndex);
                  const words = beforeBoundary.replace(/\s+/g, ' ').trim().split(/\s+/).filter(w => w.length > 0);
                  setTtsWordIndex(words.length - 1);
                }
              };
              
              nextNextUtterance.onend = () => {
                setTtsPlaying(false);
                setTtsWordIndex(null);
                setTtsParagraphIndex(null);
                setTtsCurrentBlockIndex(0);
              };
              
              nextNextUtterance.onerror = (event) => {
                console.error('TTS Error:', event.error);
                setTtsPlaying(false);
              };
              
              window.speechSynthesis.speak(nextNextUtterance);
            }, 100);
          } else {
            setTtsPlaying(false);
            setTtsWordIndex(null);
            setTtsParagraphIndex(null);
            setTtsCurrentBlockIndex(0);
          }
        };
        
        utterance.onerror = (event) => {
          console.error('TTS Error:', event.error);
          setTtsPlaying(false);
        };
        
        window.speechSynthesis.speak(utterance);
      }, 100);
    } else {
      // If at last block, go to next page
      if (currentPage < pdfData.pages) {
        setCurrentPage(currentPage + 1);
        setTtsParagraphIndex(null);
        setTtsWordIndex(null);
        setTtsCurrentBlockIndex(0);
        
        window.speechSynthesis.cancel();
        setTimeout(() => {
          handleTTSToggle();
        }, 100);
      }
    }
  }, [ttsPlaying, ttsCurrentBlockIndex, currentPageData, currentPage, pdfData.pages, handleTTSToggle]);

  // TTS Skip Backward - Skip to previous paragraph
  const handleTTSSkipBackward = useCallback(() => {
    if (!ttsPlaying || !currentPageData?.content_blocks) return;
    
    const textBlocks = currentPageData.content_blocks
      .filter(block => block.type === 'paragraph' || block.type === 'text' || block.type === 'heading' || block.type === 'table')
      .sort((a, b) => a.order - b.order);
    
    if (ttsCurrentBlockIndex > 0) {
      // Skip to previous block
      const prevBlockIndex = ttsCurrentBlockIndex - 1;
      setTtsCurrentBlockIndex(prevBlockIndex);
      setTtsParagraphIndex(textBlocks[prevBlockIndex].order);
      setTtsWordIndex(0);
      
      // Cancel current speech and start previous block
      window.speechSynthesis.cancel();
      
      // Start reading the previous block
      setTimeout(() => {
        const prevBlock = textBlocks[prevBlockIndex];
        const utterance = new SpeechSynthesisUtterance(prevBlock.content);
        utterance.rate = 0.9;
        utterance.pitch = 1;
        utterance.volume = 1;
        
        utterance.onboundary = (event) => {
          if (event.name === 'word') {
            const beforeBoundary = prevBlock.content.substring(0, event.charIndex);
            const words = beforeBoundary.replace(/\s+/g, ' ').trim().split(/\s+/).filter(w => w.length > 0);
            setTtsWordIndex(words.length - 1);
          }
        };
        
        utterance.onend = () => {
          // Stop after reading the previous block
          setTtsPlaying(false);
          setTtsWordIndex(null);
          setTtsParagraphIndex(null);
          setTtsCurrentBlockIndex(0);
        };
        
        utterance.onerror = (event) => {
          console.error('TTS Error:', event.error);
          setTtsPlaying(false);
        };
        
        window.speechSynthesis.speak(utterance);
      }, 100);
    } else {
      // If at first block, go to previous page
      if (currentPage > 1) {
        setCurrentPage(currentPage - 1);
        setTtsParagraphIndex(null);
        setTtsWordIndex(null);
        setTtsCurrentBlockIndex(0);
        
        window.speechSynthesis.cancel();
        setTimeout(() => {
          handleTTSToggle();
        }, 100);
      }
    }
  }, [ttsPlaying, ttsCurrentBlockIndex, currentPageData, currentPage, handleTTSToggle]);

  // TTS Keyboard shortcuts
  useEffect(() => {
    const handleTTSKeyDown = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      
      switch (e.key) {
        case 'ArrowLeft':
          if (e.ctrlKey && ttsPlaying) {
            e.preventDefault();
            handleTTSSkipBackward();
          }
          break;
        case 'ArrowRight':
          if (e.ctrlKey && ttsPlaying) {
            e.preventDefault();
            handleTTSSkipForward();
          }
          break;
        case ' ':
          if (e.ctrlKey) {
            e.preventDefault();
            handleTTSToggle();
          }
          break;
        default:
          break;
      }
    };

    window.addEventListener('keydown', handleTTSKeyDown);
    return () => window.removeEventListener('keydown', handleTTSKeyDown);
  }, [ttsPlaying, handleTTSToggle, handleTTSSkipBackward, handleTTSSkipForward]);

  return (
    <div className={`reader ${theme} ${focusMode ? 'focus-mode' : ''}`}>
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

            {/* Focus Mode with Dropdown */}
            <div className={`setting-dropdown ${focusMode ? 'focus-active' : ''}`}>
              <button 
                className={`setting-button ${focusMode ? 'active' : ''}`}
                onClick={() => setFocusMode(!focusMode)}
                title="Focus mode"
              >
                <Focus size={14} />
                Focus
              </button>
              {focusMode && (
                <div className="focus-controls-dropdown">
                  <div className="focus-control-group">
                    <label>Highlight Type:</label>
                    <select 
                      value={focusHighlightType} 
                      onChange={(e) => setFocusHighlightType(e.target.value)}
                      className="focus-select"
                    >
                      <option value="line">Line by Line</option>
                      <option value="sentence">Sentence</option>
                      <option value="paragraph">Paragraph</option>
                    </select>
                  </div>
                  <div className="focus-control-group">
                    <label>Auto-scroll:</label>
                    <button 
                      className={`focus-toggle ${autoScroll ? 'active' : ''}`}
                      onClick={() => setAutoScroll(!autoScroll)}
                    >
                      {autoScroll ? <PauseIcon size={12} /> : <PlayIcon size={12} />}
                    </button>
                  </div>
                  {autoScroll && (
                    <div className="focus-control-group">
                      <label>Speed (WPM):</label>
                      <input 
                        type="range" 
                        min="100" 
                        max="400" 
                        value={readingSpeed}
                        onChange={(e) => setReadingSpeed(parseInt(e.target.value))}
                        className="speed-slider"
                      />
                      <span className="speed-value">{readingSpeed}</span>
                    </div>
                  )}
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
          <main className={`content-area theme-${backgroundTheme} font-${fontFamily}`}>
            {/* Enhanced Focus Mode */}
            {focusMode && (
              <div className={`focus-overlay focus-${focusHighlightType}`}>
                <div className="focus-dimmer focus-top"></div>
                <div className="focus-highlight-area">
                  <div className="focus-highlight-border"></div>
                  <div className="focus-progress-indicator">
                    <div className="progress-dots">
                      {[...Array(6)].map((_, i) => (
                        <div 
                          key={i} 
                          className={`progress-dot ${i <= Math.floor(focusProgress * 5) ? 'active' : ''}`}
                        />
                      ))}
                    </div>
                    <div className="progress-text">
                      {focusHighlightType === 'line' ? 'Line Focus' : 
                       focusHighlightType === 'sentence' ? 'Sentence Focus' : 'Paragraph Focus'}
                    </div>
                  </div>
                  {autoScroll && (
                    <div className="auto-scroll-indicator">
                      <div className="scroll-icon">
                        <Zap size={16} />
                      </div>
                      <div className="scroll-progress">
                        <div 
                          className="scroll-progress-bar" 
                          style={{ width: `${focusProgress * 100}%` }}
                        />
                      </div>
                    </div>
                  )}
                </div>
                <div className="focus-dimmer focus-bottom"></div>
                
                {/* Focus Mode Controls Overlay */}
                <div className="focus-controls-overlay">
                  <button 
                    className="focus-control-btn"
                    onClick={() => setFocusProgress(Math.max(0, focusProgress - 0.1))}
                    title="Previous section"
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <button 
                    className="focus-control-btn primary"
                    onClick={() => setAutoScroll(!autoScroll)}
                    title={autoScroll ? 'Pause auto-scroll' : 'Start auto-scroll'}
                  >
                    {autoScroll ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
                  </button>
                  <button 
                    className="focus-control-btn"
                    onClick={() => setFocusProgress(Math.min(1, focusProgress + 0.1))}
                    title="Next section"
                  >
                    <ChevronRight size={20} />
                  </button>
                  <button 
                    className="focus-control-btn reset"
                    onClick={() => {
                      setFocusProgress(0);
                      setAutoScroll(false);
                    }}
                    title="Reset focus"
                  >
                    <RotateCcw size={20} />
                  </button>
                  <button 
                    className="focus-control-btn focus-toggle"
                    onClick={() => setFocusMode(false)}
                    title="Exit focus mode"
                  >
                    <Focus size={20} />
                  </button>
                </div>
              </div>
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
                    {currentPageData.content_blocks && currentPageData.content_blocks
                      .sort((a, b) => a.order - b.order)
                      .map((block, index) => {
                        // Calculate if this block should be highlighted in focus mode
                        const totalBlocks = currentPageData.content_blocks.length;
                        const blockProgress = index / totalBlocks;
                        const isInFocus = focusMode && 
                          blockProgress >= focusProgress - 0.1 && 
                          blockProgress <= focusProgress + 0.1;
                        
                        // Render text blocks (paragraph, text, heading)
                        if (block.type === 'paragraph' || block.type === 'text' || block.type === 'heading') {
                          return (
                    <motion.div
                      key={`${block.page_number}-${block.order}`}
                      className={`content-block ${block.type} ${isInFocus ? 'focus-highlighted' : ''}`}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ 
                        opacity: focusMode ? (isInFocus ? 1 : 0.3) : 1, 
                        y: 0,
                        scale: isInFocus ? 1.02 : 1
                      }}
                      transition={{ duration: 0.3, delay: index * 0.05 }}
                    >
                      <p 
                        className={`reflow-paragraph ${isInFocus ? 'focus-active' : ''}`}
                        dangerouslySetInnerHTML={{
                          __html: addTTSWordSpans(
                            highlightSearchText(block.content, block.order, currentPage),
                            block.order
                          )
                        }}
                      />
                      {block.metadata?.ocr && (
                        <span className="ocr-badge" title={`OCR Confidence: ${(block.metadata.confidence || 0).toFixed(0)}%`}>
                          OCR
                        </span>
                      )}
                      {isInFocus && focusMode && (
                        <div className="focus-highlight-glow"></div>
                      )}
                    </motion.div>
                          );
                        }
                        
                        // Render table blocks
                        if (block.type === 'table') {
                          return (
                            <motion.div
                              key={`${block.page_number}-${block.order}`}
                              className={`content-block table ${isInFocus ? 'focus-highlighted' : ''}`}
                              initial={{ opacity: 0, y: 10 }}
                              animate={{ 
                                opacity: focusMode ? (isInFocus ? 1 : 0.3) : 1, 
                                y: 0,
                                scale: isInFocus ? 1.02 : 1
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
                        
                        // Render image blocks
                        if (block.type === 'image') {
                          return (
                            <motion.div
                              key={`${block.page_number}-${block.order}`}
                              className="content-block image"
                              initial={{ opacity: 0, scale: 0.95 }}
                              animate={{ opacity: 1, scale: 1 }}
                              transition={{ duration: 0.3, delay: index * 0.05 }}
                            >
                              <img 
                                src={block.content} 
                                alt={`Page ${block.page_number} content`}
                                className="content-image"
                              />
                            </motion.div>
                          );
                        }
                        
                        return null;
                      })}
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

        {/* Bottom TTS Bar */}
        <div className="tts-bar">
          <div className="tts-controls">
            <button 
              className="tts-button" 
              onClick={handleTTSSkipBackward}
              disabled={!ttsPlaying}
              title="Skip to Previous Paragraph"
            >
              <SkipBack size={16} />
            </button>
            <button 
              className={`tts-button ${ttsSupported ? 'primary' : 'disabled'}`}
              onClick={handleTTSToggle}
              disabled={!ttsSupported}
              title={!ttsSupported ? 'Text-to-speech not supported in this browser' : (ttsPlaying ? 'Stop Reading' : 'Read Aloud')}
            >
              {ttsPlaying ? <Pause size={16} /> : <Play size={16} />}
            </button>
            <button 
              className="tts-button" 
              onClick={handleTTSSkipForward}
              disabled={!ttsPlaying}
              title="Skip to Next Paragraph"
            >
              <SkipForward size={16} />
            </button>
          </div>
          
          <div className="tts-info">
            <Volume2 size={16} />
            <span className="tts-text">
              {!ttsSupported ? 'TTS not supported in this browser' : 
               ttsPlaying ? `Reading paragraph ${(ttsParagraphIndex || 0) + 1}...` : 'Text-to-Speech ready'}
            </span>
          </div>

          <div className="tts-actions">
            <button 
              className="toggle-button"
              onClick={() => setRightDrawerOpen(!rightDrawerOpen)}
              title="Toggle annotations"
            >
              <MessageSquare size={16} />
            </button>
            <button 
              className="toggle-button"
              onClick={() => setChatbotOpen(!chatbotOpen)}
              title="AI Assistant"
            >
              <MessageCircle size={16} />
            </button>
          </div>
        </div>

        {/* PDF Chatbot */}
        <PDFChatbot 
          pdfData={pdfData}
          currentPage={currentPage}
          isOpen={chatbotOpen}
          onToggle={() => setChatbotOpen(!chatbotOpen)}
        />

        {/* Floating Search */}
        {floatingSearchOpen && (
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

        {/* Floating Search Button */}
        <button 
          className="floating-search-button"
          onClick={() => setFloatingSearchOpen(true)}
          title="Search in document (Press /)"
        >
          <Search size={20} />
        </button>
      </div>
    </div>
  );
};

export default Reader;
