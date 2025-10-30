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
// Using Tailwind CSS for styling

const PDFChatbot = ({ pdfData, currentPage, isOpen, onToggle }) => {
  const [messages, setMessages] = useState([
    {
      id: 1,
      type: 'bot',
      content: `Hi! I'm your AI assistant for "${pdfData?.title || 'this document'}". I can help you understand the content, answer questions, and provide summaries. What would you like to know?`,
      timestamp: new Date()
    }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isTyping, setIsTyping] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  // Auto-scroll to bottom when new messages arrive
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // Focus input when chatbot opens
  useEffect(() => {
    if (isOpen && !isMinimized) {
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [isOpen, isMinimized]);

  const handleSendMessage = async () => {
    if (!inputValue.trim()) return;

    const userMessage = {
      id: Date.now(),
      type: 'user',
      content: inputValue.trim(),
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMessage]);
    setInputValue('');
    setIsTyping(true);

    // Simulate AI response
    setTimeout(() => {
      const botResponse = generateBotResponse(userMessage.content);
      setMessages(prev => [...prev, {
        id: Date.now() + 1,
        type: 'bot',
        content: botResponse,
        timestamp: new Date()
      }]);
      setIsTyping(false);
    }, 1500 + Math.random() * 1000);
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
    "Summarize this page",
    "What's the main topic?",
    "Explain key concepts",
    "Find important points"
  ];

  const handleQuickQuestion = (question) => {
    setInputValue(question);
    setTimeout(() => handleSendMessage(), 100);
  };

  if (!isOpen) return null;

  return (
    <motion.div
      className={`fixed bottom-4 right-4 w-96 h-96 bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 ${isMinimized ? 'h-16' : ''}`}
      initial={{ opacity: 0, y: 20, scale: 0.95 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      exit={{ opacity: 0, y: 20, scale: 0.95 }}
      transition={{ duration: 0.3, ease: [0.4, 0, 0.2, 1] }}
    >
      {/* Header */}
      <div className="flex items-center justify-between p-4 border-b border-slate-200">
        <div className="flex items-center space-x-3">
          <div className="w-8 h-8 bg-gradient-to-r from-blue-500 to-purple-500 rounded-full flex items-center justify-center">
            <Bot size={16} className="text-white" />
          </div>
          <div>
            <h3 className="font-semibold text-slate-900">PDF Assistant</h3>
            <span className="flex items-center space-x-1 text-xs text-green-600">
              <div className="w-2 h-2 bg-green-500 rounded-full" />
              <span>Online</span>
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
            <div className="flex-1 p-4 space-y-4 overflow-y-auto max-h-64">
              {messages.map((message) => (
                <motion.div
                  key={message.id}
                  className={`flex ${message.type === 'user' ? 'justify-end' : 'justify-start'} space-x-2`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.3 }}
                >
                  {message.type === 'bot' && (
                    <div className="w-6 h-6 bg-gradient-to-r from-blue-500 to-purple-500 rounded-full flex items-center justify-center flex-shrink-0">
                      <Bot size={14} className="text-white" />
                    </div>
                  )}
                  <div className="flex flex-col max-w-xs">
                    <div className={`px-3 py-2 rounded-lg ${
                      message.type === 'user' 
                        ? 'bg-blue-500 text-white ml-auto' 
                        : 'bg-slate-100 text-slate-900'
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

            {/* Quick Questions */}
            {messages.length === 1 && (
              <div className="px-4 pb-2">
                <div className="flex items-center space-x-1 text-xs text-slate-500 mb-2">
                  <Sparkles size={12} />
                  <span>Quick questions:</span>
                </div>
                <div className="grid grid-cols-1 gap-2">
                  {quickQuestions.map((question, index) => (
                    <button
                      key={index}
                      className="text-left text-xs p-2 bg-slate-50 hover:bg-slate-100 rounded-lg text-slate-700 transition-colors"
                      onClick={() => handleQuickQuestion(question)}
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Input Area */}
            <div className="p-4 border-t border-slate-200">
              <div className="flex space-x-2">
                <textarea
                  ref={inputRef}
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder="Ask me anything about this document..."
                  className="flex-1 px-3 py-2 border border-slate-300 rounded-lg resize-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
                  rows={1}
                  disabled={isTyping}
                />
                <button
                  className={`w-8 h-8 rounded-lg flex items-center justify-center transition-colors ${
                    !inputValue.trim() || isTyping
                      ? 'bg-slate-100 text-slate-400 cursor-not-allowed'
                      : 'bg-blue-500 hover:bg-blue-600 text-white'
                  }`}
                  onClick={handleSendMessage}
                  disabled={!inputValue.trim() || isTyping}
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
