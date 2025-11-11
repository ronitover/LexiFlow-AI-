/**
 * Enhanced Text-to-Speech Service
 * Provides reliable TTS functionality with word-level highlighting
 */

class TTSService {
  constructor() {
    this.isSupported = 'speechSynthesis' in window;
    this.isPlaying = false;
    this.isPaused = false;
    this.currentUtterance = null;
    this.currentWordIndex = 0;
    this.currentBlockIndex = 0;
    this.textBlocks = [];
    this.wordOffsets = [];
    this.onWordHighlight = null;
    this.onStatusChange = null;
    this.onComplete = null;
    
    // TTS Settings with better defaults
    this.settings = {
      rate: 1.0,        // Normal rate for sentence-level highlighting
      pitch: 1,
      volume: 1,
      voice: null       // Will be set to best available voice
    };
    
    // Voice preferences (in order of preference)
    this.preferredVoices = [
      /en.*US.*female/i,
      /en.*GB.*female/i,
      /en.*female/i,
      /en.*US/i,
      /en.*GB/i,
      /en/i
    ];
    
    this.initializeVoices();
  }

  /**
   * Initialize and select the best available voice
   */
  initializeVoices() {
    if (!this.isSupported) return;

    const setVoice = () => {
      const voices = speechSynthesis.getVoices();
      if (voices.length === 0) return;

      // Find the best voice based on preferences
      for (const pattern of this.preferredVoices) {
        const voice = voices.find(v => pattern.test(v.name + ' ' + v.lang));
        if (voice) {
          this.settings.voice = voice;
          console.log('Selected TTS voice:', voice.name, voice.lang);
          return;
        }
      }
      
      // Fallback to first English voice or default
      const englishVoice = voices.find(v => v.lang.startsWith('en'));
      this.settings.voice = englishVoice || voices[0];
      console.log('Fallback TTS voice:', this.settings.voice?.name);
    };

    // Voices might not be loaded immediately
    if (speechSynthesis.getVoices().length === 0) {
      speechSynthesis.onvoiceschanged = () => {
        setVoice();
        speechSynthesis.onvoiceschanged = null;
      };
    } else {
      setVoice();
    }
  }

  /**
   * Process text content and prepare for TTS
   */
  processTextBlocks(contentBlocks) {
    if (!contentBlocks) return [];

    this.textBlocks = contentBlocks
      .filter(block => ['paragraph', 'text', 'heading', 'table'].includes(block.type))
      .sort((a, b) => a.order - b.order)
      .map(block => {
        let cleanText = this.cleanTextContent(block.content, block.type);
        const words = this.extractWords(cleanText);
        
        return {
          ...block,
          cleanText,
          words,
          wordCount: words.length
        };
      });

    // Calculate word offsets for global positioning
    this.wordOffsets = [0];
    let totalWords = 0;
    
    this.textBlocks.forEach((block, index) => {
      totalWords += block.wordCount;
      this.wordOffsets.push(totalWords);
    });

    return this.textBlocks;
  }

  /**
   * Clean text content for better TTS pronunciation
   */
  cleanTextContent(content, type) {
    let cleanText = content;

    if (type === 'table') {
      // Convert table HTML to readable text
      cleanText = content
        .replace(/<table[^>]*>/gi, 'Table: ')
        .replace(/<\/table>/gi, '. End of table. ')
        .replace(/<tr[^>]*>/gi, 'Row: ')
        .replace(/<\/tr>/gi, '. ')
        .replace(/<th[^>]*>/gi, 'Header: ')
        .replace(/<\/th>/gi, '. ')
        .replace(/<td[^>]*>/gi, '')
        .replace(/<\/td>/gi, '. ')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
    } else {
      // Remove HTML tags and clean up
      cleanText = content
        .replace(/<[^>]*>/g, ' ')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>')
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/\s+/g, ' ')
        .trim();
    }

    // Improve pronunciation of common patterns
    cleanText = cleanText
      .replace(/(\d+)%/g, '$1 percent')
      .replace(/(\d+)\$/, '$1 dollars')
      .replace(/\$/g, 'dollars ')
      .replace(/&/g, ' and ')
      .replace(/\b(vs\.?|v\.?)\b/gi, 'versus')
      .replace(/\be\.g\./gi, 'for example')
      .replace(/\bi\.e\./gi, 'that is')
      .replace(/\betc\./gi, 'etcetera')
      .replace(/\b(Dr|Mr|Mrs|Ms)\.(\s)/g, '$1$2')
      .replace(/(\w)\.(\w)/g, '$1 point $2'); // Handle decimals

    return cleanText;
  }

  /**
   * Extract words for precise tracking
   */
  extractWords(text) {
    // More precise word extraction that preserves original spacing
    const words = [];
    const wordRegex = /\S+/g;
    let match;
    
    while ((match = wordRegex.exec(text)) !== null) {
      words.push({
        text: match[0],
        index: words.length,
        startIndex: match.index,
        endIndex: match.index + match[0].length,
        // Remove punctuation for cleaner word matching
        cleanWord: match[0].replace(/[^\w\s]/g, '').toLowerCase()
      });
    }
    
    return words;
  }

  /**
   * Start TTS playback
   */
  async startReading(contentBlocks, options = {}) {
    if (!this.isSupported) {
      throw new Error('Text-to-speech is not supported in this browser');
    }

    // Stop any current playback
    this.stop();

    // Process content blocks
    this.processTextBlocks(contentBlocks);
    
    if (this.textBlocks.length === 0) {
      throw new Error('No readable content found');
    }

    // Apply settings
    Object.assign(this.settings, options);

    // Start with first block
    this.currentBlockIndex = 0;
    this.currentWordIndex = 0;
    this.isPlaying = true;
    this.isPaused = false;

    if (this.onStatusChange) {
      this.onStatusChange({ isPlaying: true, isPaused: false });
    }

    return this.readCurrentBlock();
  }

  /**
   * Read the current block
   */
  readCurrentBlock() {
    return new Promise((resolve, reject) => {
      if (this.currentBlockIndex >= this.textBlocks.length) {
        this.complete();
        resolve();
        return;
      }

      const block = this.textBlocks[this.currentBlockIndex];
      if (!block.cleanText.trim()) {
        // Skip empty blocks
        this.currentBlockIndex++;
        this.currentWordIndex = 0;
        return this.readCurrentBlock();
      }

      this.currentUtterance = new SpeechSynthesisUtterance(block.cleanText);
      
      // Apply settings
      this.currentUtterance.rate = this.settings.rate;
      this.currentUtterance.pitch = this.settings.pitch;
      this.currentUtterance.volume = this.settings.volume;
      
      if (this.settings.voice) {
        this.currentUtterance.voice = this.settings.voice;
      }

      // Set up event handlers
      this.currentUtterance.onstart = () => {
        console.log('TTS started for block:', this.currentBlockIndex);
      };

      this.currentUtterance.onboundary = (event) => {
        this.handleWordBoundary(event, block);
      };

      this.currentUtterance.onend = () => {
        console.log('TTS completed block:', this.currentBlockIndex);
        this.currentBlockIndex++;
        this.currentWordIndex = 0;
        
        if (this.isPlaying && this.currentBlockIndex < this.textBlocks.length) {
          // Continue with next block after a brief pause
          setTimeout(() => {
            this.readCurrentBlock().then(resolve).catch(reject);
          }, 100);
        } else {
          this.complete();
          resolve();
        }
      };

      this.currentUtterance.onerror = (event) => {
        console.error('TTS error:', event.error);
        this.handleError(event.error);
        reject(new Error(`TTS Error: ${event.error}`));
      };

      // Start speaking
      try {
        speechSynthesis.speak(this.currentUtterance);
      } catch (error) {
        console.error('Failed to start TTS:', error);
        this.handleError(error.message);
        reject(error);
      }
    });
  }

  /**
   * Handle word boundary events for highlighting
   */
  handleWordBoundary(event, block) {
    if (event.name !== 'word') return;

    try {
      // More accurate word index calculation using the word positions we tracked
      let localWordIndex = 0;
      
      // Find the word that contains or comes after the current character position
      for (let i = 0; i < block.words.length; i++) {
        if (block.words[i].startIndex <= event.charIndex) {
          localWordIndex = i;
        } else {
          break;
        }
      }
      
      // Ensure we don't exceed the word count
      localWordIndex = Math.min(localWordIndex, block.words.length - 1);

      this.currentWordIndex = localWordIndex;

      // Calculate global word position
      const globalWordOffset = this.wordOffsets[this.currentBlockIndex] || 0;
      const globalWordIndex = globalWordOffset + localWordIndex;

      // Get the current word being spoken
      const currentWordText = block.words[localWordIndex]?.text || '';
      
      // Calculate more accurate timing
      const wordsPerSecond = this.settings.rate * 3; // Approximate words per second
      const estimatedTimePerWord = 1 / wordsPerSecond;
      
      // Notify listeners for highlighting with enhanced data
      if (this.onWordHighlight) {
        this.onWordHighlight({
          blockIndex: this.currentBlockIndex,
          blockOrder: block.order,
          localWordIndex,
          globalWordIndex,
          totalWords: this.wordOffsets[this.wordOffsets.length - 1] || 0,
          currentBlock: block,
          currentWord: currentWordText,
          progress: globalWordIndex / (this.wordOffsets[this.wordOffsets.length - 1] || 1),
          charIndex: event.charIndex,
          estimatedTimePerWord,
          timestamp: Date.now()
        });
      }
    } catch (error) {
      console.warn('Error in word boundary handling:', error);
    }
  }

  /**
   * Pause TTS playback
   */
  pause() {
    if (!this.isPlaying) return;

    speechSynthesis.pause();
    this.isPaused = true;

    if (this.onStatusChange) {
      this.onStatusChange({ isPlaying: true, isPaused: true });
    }
  }

  /**
   * Resume TTS playback
   */
  resume() {
    if (!this.isPaused) return;

    speechSynthesis.resume();
    this.isPaused = false;

    if (this.onStatusChange) {
      this.onStatusChange({ isPlaying: true, isPaused: false });
    }
  }

  /**
   * Stop TTS playback
   */
  stop() {
    speechSynthesis.cancel();
    this.isPlaying = false;
    this.isPaused = false;
    this.currentUtterance = null;
    this.currentWordIndex = 0;
    this.currentBlockIndex = 0;

    if (this.onStatusChange) {
      this.onStatusChange({ isPlaying: false, isPaused: false });
    }

    if (this.onWordHighlight) {
      this.onWordHighlight(null); // Clear highlighting
    }
  }

  /**
   * Skip to next block/paragraph
   */
  skipForward() {
    if (!this.isPlaying) return;

    speechSynthesis.cancel();
    
    if (this.currentBlockIndex < this.textBlocks.length - 1) {
      this.currentBlockIndex++;
      this.currentWordIndex = 0;
      
      setTimeout(() => {
        this.readCurrentBlock().catch(error => {
          console.error('Error skipping forward:', error);
          this.handleError(error.message);
        });
      }, 100);
    } else {
      // At last block - complete
      this.complete();
    }
  }

  /**
   * Skip to previous block/paragraph
   */
  skipBackward() {
    if (!this.isPlaying) return;

    speechSynthesis.cancel();
    
    if (this.currentBlockIndex > 0) {
      this.currentBlockIndex--;
      this.currentWordIndex = 0;
      
      setTimeout(() => {
        this.readCurrentBlock().catch(error => {
          console.error('Error skipping backward:', error);
          this.handleError(error.message);
        });
      }, 100);
    } else {
      // At first block - restart current block
      this.currentWordIndex = 0;
      
      setTimeout(() => {
        this.readCurrentBlock().catch(error => {
          console.error('Error restarting block:', error);
          this.handleError(error.message);
        });
      }, 100);
    }
  }

  /**
   * Update TTS settings
   */
  updateSettings(newSettings) {
    Object.assign(this.settings, newSettings);
    
    // If currently playing, apply settings to current utterance
    if (this.currentUtterance && this.isPlaying) {
      // Note: Settings can't be changed mid-utterance, 
      // they'll apply to the next block
      console.log('Settings updated - will apply to next block');
    }
  }

  /**
   * Get available voices
   */
  getAvailableVoices() {
    if (!this.isSupported) return [];
    
    return speechSynthesis.getVoices()
      .filter(voice => voice.lang.startsWith('en'))
      .map(voice => ({
        name: voice.name,
        lang: voice.lang,
        gender: voice.name.toLowerCase().includes('female') ? 'female' : 
                voice.name.toLowerCase().includes('male') ? 'male' : 'unknown'
      }));
  }

  /**
   * Handle completion
   */
  complete() {
    this.isPlaying = false;
    this.isPaused = false;
    this.currentUtterance = null;
    this.currentWordIndex = 0;
    this.currentBlockIndex = 0;

    if (this.onStatusChange) {
      this.onStatusChange({ isPlaying: false, isPaused: false });
    }

    if (this.onWordHighlight) {
      this.onWordHighlight(null); // Clear highlighting
    }

    if (this.onComplete) {
      this.onComplete();
    }
  }

  /**
   * Handle errors
   */
  handleError(error) {
    console.error('TTS Service Error:', error);
    this.stop();
    
    if (this.onStatusChange) {
      this.onStatusChange({ 
        isPlaying: false, 
        isPaused: false, 
        error: error 
      });
    }
  }

  /**
   * Get current status
   */
  getStatus() {
    return {
      isSupported: this.isSupported,
      isPlaying: this.isPlaying,
      isPaused: this.isPaused,
      currentBlockIndex: this.currentBlockIndex,
      currentWordIndex: this.currentWordIndex,
      totalBlocks: this.textBlocks.length,
      settings: { ...this.settings }
    };
  }

  /**
   * Cleanup resources
   */
  destroy() {
    this.stop();
    this.onWordHighlight = null;
    this.onStatusChange = null;
    this.onComplete = null;
    this.textBlocks = [];
    this.wordOffsets = [];
  }
}

// Export singleton instance
export default new TTSService();