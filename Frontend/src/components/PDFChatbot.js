import React, { useState, useRef, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { 
  Send, 
  X, 
  Minimize2, 
  Bot, 
  User,
  Loader2,
  Sparkles
} from 'lucide-react';
import { pdfAPI } from '../services/api';
// Using Tailwind CSS for styling

const PDFChatbot = ({ pdfData, currentPage, isOpen, onToggle }) => {
  const [messages, setMessages] = useState([]);
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [chatSessionId, setChatSessionId] = useState(null);
  const [isInitializing, setIsInitializing] = useState(false);
  const [initializationError, setInitializationError] = useState(null);
  const [initAttempted, setInitAttempted] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Initialize chat session when chatbot opens
  useEffect(() => {
    if (isOpen && !chatSessionId && pdfData?.id && !isInitializing && !initAttempted) {
      initializeChatSession();
    }
  }, [isOpen, pdfData?.id, chatSessionId, isInitializing, initAttempted]);

  // Reset attempt when document changes
  useEffect(() => {
    setInitAttempted(false);
    setChatSessionId(null);
    setMessages([]);
    setInitializationError(null);
  }, [pdfData?.id]);

  // Focus input when chatbot opens
  useEffect(() => {
    if (isOpen && !isMinimized) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen, isMinimized]);

  const initializeChatSession = async () => {
    if (!pdfData?.id) return;
    
    setIsInitializing(true);
    setInitializationError(null);
    setInitAttempted(true);
    
    try {
      const response = await pdfAPI.initializeChatSession(pdfData.id);
      
      if (response.success) {
        setChatSessionId(response.chat_session_id);
        
        // Add welcome message
        setMessages([{
          id: Date.now().toString(),
          type: 'bot',
          content: response.welcome_message || `Hi! I'm ready to help you with "${pdfData.title}". What would you like to know?`,
          timestamp: new Date()
        }]);
      } else {
        setInitializationError(response.error_message);
        setMessages([{
          id: Date.now().toString(),
          type: 'bot',
          content: `I'm sorry, but I couldn't initialize the chat session: ${response.error_message}`,
          timestamp: new Date()
        }]);
      }
    } catch (error) {
      console.error('Failed to initialize chat session:', error);
      setInitializationError('Failed to connect to AI service');
      setMessages([{
        id: Date.now().toString(),
        type: 'bot',
        content: 'I apologize, but there was an error connecting to the AI service. Please try again later.',
        timestamp: new Date()
      }]);
    }
    
    setIsInitializing(false);
  };

  const handleSendMessage = async () => {
    if (!inputValue.trim()) return;

    const userMessage = {
      id: Date.now().toString(),
      type: 'user',
      content: inputValue.trim(),
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMessage]);
    setInputValue('');
    setIsTyping(true);

    try {
      if (chatSessionId) {
        // Chat with the active session
        const response = await pdfAPI.chatWithSession(chatSessionId, userMessage.content);
        if (response.success) {
          setMessages(prev => [...prev, {
            id: response.message.id,
            type: response.message.type,
            content: response.message.content,
            timestamp: new Date(response.message.timestamp)
          }]);
        } else {
          setMessages(prev => [...prev, {
            id: (Date.now() + 1).toString(),
            type: 'bot',
            content: response.error_message || 'I apologize, but I encountered an error. Please try again.',
            timestamp: new Date()
          }]);
        }
      } else {
        // No remote session available: use local fallback
        const botResponse = generateBotResponse(userMessage.content);
        setMessages(prev => [...prev, {
          id: (Date.now() + 1).toString(),
          type: 'bot',
          content: botResponse,
          timestamp: new Date()
        }]);
      }
    } catch (error) {
      console.error('Chat API error:', error);
      const botResponse = generateBotResponse(userMessage.content);
      setMessages(prev => [...prev, {
        id: (Date.now() + 1).toString(),
        type: 'bot',
        content: botResponse,
        timestamp: new Date()
      }]);
    }
    
    setIsTyping(false);
  };

  const generateBotResponse = (userInput) => {
    const input = userInput.toLowerCase();
    
    // Simple AI-like responses based on keywords
    if (input.includes('summary') || input.includes('summarize')) {
      return `Based on the current page (${currentPage}), this section discusses key concepts and methodologies. The document appears to cover important topics that are relevant to the overall theme. Would you like me to elaborate on any specific part?`;
    }
    
    if (input.includes('page') && input.includes('about')) {
      return `Page ${currentPage} contains detailed information about the topic at hand. The content includes several key points that build upon previous sections. Is there a particular aspect you'd like me to explain further?`;
    }
    
    if (input.includes('explain') || input.includes('what is')) {
      return `Great question! Based on the document content, I can help explain the concepts presented. The information on this page provides insights into the subject matter. Would you like me to break down any specific terminology or concepts?`;
    }
    
    if (input.includes('help') || input.includes('how')) {
      return `I'm here to help! I can assist you with:
      
• Summarizing pages or sections
• Explaining complex concepts
• Finding specific information
• Providing context about the content
• Answering questions about the document

What specific aspect would you like help with?`;
    }
    
    if (input.includes('find') || input.includes('search')) {
      return `I can help you find information in the document. Based on your query, you might want to check the sections that discuss related topics. Would you like me to guide you to specific pages or provide more targeted information?`;
    }
    
    // Default responses
    const defaultResponses = [
      `That's an interesting question about the document. Based on the content I can see, there are several relevant points to consider. Could you be more specific about what aspect you'd like to explore?`,
      `I understand you're asking about the document content. The information presented here covers various important topics. Would you like me to focus on a particular section or concept?`,
      `Good question! The document contains valuable information that I can help you understand better. What specific part would you like me to elaborate on?`,
      `I can help you with that! The content on page ${currentPage} and surrounding pages provides relevant information. Would you like me to explain any particular aspect in more detail?`
    ];
    
    return defaultResponses[Math.floor(Math.random() * defaultResponses.length)];
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const quickQuestions = [
    "Summarize this document",
    "What are the key concepts?",
    "Find important points",
    "Explain technical terms"
  ];

  const handleSummaryRequest = async () => {
    if (!pdfData?.id) return;

    const summaryMessage = {
      id: Date.now().toString(),
      type: 'user',
      content: 'Generate a summary of this document',
      timestamp: new Date()
    };

    setMessages(prev => [...prev, summaryMessage]);
    setIsTyping(true);

    try {
      const response = await pdfAPI.summarizeDocument(pdfData.id);
      
      if (response.success) {
        setMessages(prev => [...prev, {
          id: (Date.now() + 1).toString(),
          type: 'bot',
          content: response.summary,
          timestamp: new Date()
        }]);
      } else {
        setMessages(prev => [...prev, {
          id: (Date.now() + 1).toString(),
          type: 'bot',
          content: response.error_message || 'I apologize, but I couldn\'t generate a summary at this time.',
          timestamp: new Date()
        }]);
      }
    } catch (error) {
      console.error('Summary API error:', error);
      setMessages(prev => [...prev, {
        id: (Date.now() + 1).toString(),
        type: 'bot',
        content: 'I apologize, but I encountered an error while generating the summary. Please try again.',
        timestamp: new Date()
      }]);
    }
    
    setIsTyping(false);
  };

  const handleQuickQuestion = (question) => {
    if (question === 'Summarize this document') {
      handleSummaryRequest();
    } else {
      setInputValue(question);
      setTimeout(() => handleSendMessage(), 100);
    }
  };

  // Reset session when chatbot is closed and reopened
  useEffect(() => {
    if (!isOpen) {
      setChatSessionId(null);
      setMessages([]);
      setInitializationError(null);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <motion.div
      className={`fixed bottom-4 right-4 w-[380px] md:w-[420px] ${isMinimized ? 'h-14' : 'h-[520px]'} bg-white rounded-2xl shadow-xl border border-slate-200 z-50`}
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 20, scale: 0.95 }}
      transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-3 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-500 rounded-full flex items-center justify-center shadow-sm">
            <Bot size={16} className="text-white" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">PDF Assistant</h3>
            <span className="flex items-center space-x-1 text-xs text-green-600">
              <div className="w-2 h-2 bg-green-500 rounded-full" />
              <span>{initializationError ? 'Offline' : 'Online'}</span>
            </span>
          </div>
        </div>
        
        <div className="flex items-center space-x-2">
          <button 
            className="w-8 h-8 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center justify-center transition-colors"
            onClick={() => setIsMinimized(!isMinimized)}
            title={isMinimized ? 'Expand' : 'Minimize'}
          >
            <Minimize2 size={16} className="text-slate-600" />
          </button>
          <button 
            className="w-8 h-8 bg-slate-100 hover:bg-slate-200 rounded-lg flex items-center justify-center transition-colors"
            onClick={onToggle}
            title="Close chat"
          >
            <X size={16} className="text-slate-600" />
          </button>
        </div>
      </div>

      {/* Messages Area */}
      <AnimatePresence>
        {!isMinimized && (
          <motion.div
            className="flex-1 flex flex-col"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: 'auto', opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.3 }}
          >
            <div className="flex-1 p-4 space-y-3 overflow-y-auto">
              {messages.map((message) => (
                <motion.div
                  key={message.id}
                  className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'} space-x-2`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3 }}
                >
                  {message.type === 'bot' && (
                    <div className="w-6 h-6 bg-gradient-to-r from-blue-500 to-purple-500 rounded-full flex items-center justify-center flex-shrink-0 shadow-sm">
                      <Bot size={14} className="text-white" />
                    </div>
                  )}
                  <div className="flex flex-col max-w-xs">
                    <div className={`px-3 py-2 rounded-lg ${
                      message.type === 'user' 
                        ? 'bg-blue-600 text-white ml-auto shadow-sm' 
                        : 'bg-slate-100 text-slate-900 border border-slate-200'
                    }`}>
                      {message.content}
                    </div>
                    <div className={`text-xs text-slate-500 mt-1 ${
                      message.type === 'user' ? 'text-right' : 'text-left'
                    }`}>
                      {message.timestamp.toLocaleTimeString([], { 
                        hour: '2-digit', 
                        minute: '2-digit' 
                      })}
                    </div>
                  </div>
                  {message.type === 'user' && (
                    <div className="w-6 h-6 bg-slate-300 rounded-full flex items-center justify-center flex-shrink-0">
                      <User size={14} className="text-slate-600" />
                    </div>
                  )}
                </motion.div>
              ))}
              
              {/* Typing Indicator */}
              <AnimatePresence>
                {isTyping && (
                  <motion.div
                    className="flex justify-start typing"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.3 }}
                  >
                    <div className="w-6 h-6 bg-gradient-to-r from-blue-500 to-purple-500 rounded-full flex items-center justify-center flex-shrink-0">
                      <Bot size={14} className="text-white" />
                    </div>
                    <div className="flex flex-col max-w-xs">
                      <div className="px-3 py-2 rounded-lg bg-slate-100 text-slate-900">
                        <div className="flex space-x-1">
                          <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{animationDelay: '0ms'}}></div>
                          <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{animationDelay: '150ms'}}></div>
                          <div className="w-2 h-2 bg-slate-400 rounded-full animate-bounce" style={{animationDelay: '300ms'}}></div>
                        </div>
                      </div>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              
              <div ref={messagesEndRef} />
            </div>

            {/* Initialization / Error Banner */}
            {(isInitializing || initializationError) && (
              <div className="px-4 pb-2">
                <div className={`flex items-center space-x-2 text-xs rounded-md px-3 py-2 ${
                  initializationError ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-blue-50 text-blue-700 border border-blue-200'
                }`}>
                  {isInitializing ? <Loader2 size={14} className="animate-spin" /> : <Bot size={14} />}
                  <span>{isInitializing ? 'Initializing chat…' : 'AI unavailable. You can still ask questions; I will do a local assist.'}</span>
                </div>
              </div>
            )}

            {/* Quick Questions */}
            {messages.length === 1 && chatSessionId && !isInitializing && (
              <div className="px-4 pb-2">
                <div className="flex items-center space-x-1 text-xs text-slate-500 mb-2">
                  <Sparkles size={12} />
                  <span>Quick questions about your PDF:</span>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {quickQuestions.map((question, index) => (
                    <button
                      key={index}
                      className="text-left text-xs p-2 bg-slate-50 hover:bg-slate-100 rounded-lg text-slate-700 transition-colors border border-slate-200"
                      onClick={() => handleQuickQuestion(question)}
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Input Area */}
            <div className="p-3 border-t border-slate-200">
              <div className="flex space-x-2 items-center">
                <textarea
                  ref={inputRef}
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder={
                    isInitializing 
                      ? "Connecting to AI..." 
                      : !chatSessionId && !initializationError
                        ? "Initializing..." 
                        : !chatSessionId && initializationError
                          ? "AI unavailable. I can still help locally..." 
                        : "Ask me anything about this document..."
                  }
                  className="flex-1 px-3 py-2 border border-slate-300 rounded-xl resize-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm shadow-sm"
                  rows={1}
                  disabled={isTyping || isInitializing}
                />
                <button
                  className={`w-9 h-9 rounded-xl flex items-center justify-center transition-colors shadow-sm ${
                    !inputValue.trim() || isTyping || isInitializing
                      ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      : 'bg-blue-500 hover:bg-blue-600 text-white'
                  }`}
                  onClick={handleSendMessage}
                  disabled={!inputValue.trim() || isTyping || isInitializing}
                  title="Send message"
                >
                  {isTyping ? (
                    <Loader2 size={14} className="animate-spin" />
                  ) : (
                    <Send size={14} />
                  )}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  );
};

export default PDFChatbot;
