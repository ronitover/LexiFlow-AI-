"""
Gemini AI Service for PDF Chatbot functionality
Handles communication with Google's Gemini API for document Q&A
"""
import os
import io
import logging
import uuid
from typing import Dict, List, Optional, Tuple
from datetime import datetime, timedelta
from google import genai
from google.genai import types
import httpx
from config import settings

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class ChatSession:
    """Represents an active chat session with a PDF"""
    def __init__(self, session_id: str, document_id: str, file_uri: Optional[str], pdf_bytes: Optional[bytes], filename: str):
        self.session_id = session_id
        self.document_id = document_id
        self.file_uri = file_uri  # For large files
        self.pdf_bytes = pdf_bytes  # For small files
        self.filename = filename
        self.created_at = datetime.utcnow()
        self.last_used = datetime.utcnow()
        self.message_history = []
    
    def add_message(self, message_type: str, content: str) -> str:
        """Add a message to session history"""
        message_id = str(uuid.uuid4())
        message = {
            'id': message_id,
            'type': message_type,
            'content': content,
            'timestamp': datetime.utcnow()
        }
        self.message_history.append(message)
        self.last_used = datetime.utcnow()
        return message_id
    
    def get_recent_history(self, limit: int = 10) -> List[Dict]:
        """Get recent message history for context"""
        return self.message_history[-limit:] if self.message_history else []
    
    def is_expired(self, timeout_hours: int = 2) -> bool:
        """Check if session is expired"""
        return datetime.utcnow() - self.last_used > timedelta(hours=timeout_hours)


class GeminiService:
    """
    Service class to handle Gemini AI interactions for PDF chatbot
    """
    
    def __init__(self):
        """Initialize Gemini client"""
        self.client = None
        self.api_key = settings.GEMINI_API_KEY
        self.active_sessions: Dict[str, ChatSession] = {}
        
        if not self.api_key:
            logger.warning("GEMINI_API_KEY not found in environment variables")
            return
            
        try:
            self.client = genai.Client(api_key=self.api_key)
            logger.info("Gemini client initialized successfully")
        except Exception as e:
            logger.error(f"Failed to initialize Gemini client: {e}")
            self.client = None
    
    def is_available(self) -> bool:
        """Check if Gemini service is available"""
        return self.client is not None
    
    def cleanup_expired_sessions(self):
        """Remove expired chat sessions"""
        expired_sessions = [
            session_id for session_id, session in self.active_sessions.items()
            if session.is_expired()
        ]
        for session_id in expired_sessions:
            del self.active_sessions[session_id]
            logger.info(f"Cleaned up expired session: {session_id}")
    
    async def initialize_chat_session(self, document_id: str, pdf_bytes: bytes, filename: str) -> Tuple[Optional[str], Optional[str]]:
        """
        Initialize a new chat session with PDF upload
        
        Args:
            document_id: Document ID from database
            pdf_bytes: PDF file content as bytes
            filename: Original filename of the PDF
            
        Returns:
            Tuple of (session_id, welcome_message) or (None, error_message)
        """
        if not self.is_available():
            return None, "Gemini service not available"
        
        try:
            # Clean up expired sessions first
            self.cleanup_expired_sessions()
            
            file_size_mb = len(pdf_bytes) / (1024 * 1024)
            logger.info(f"Initializing chat session for {filename} ({file_size_mb:.2f} MB)")
            
            session_id = str(uuid.uuid4())
            file_uri = None
            
            # Handle file based on size
            if file_size_mb >= 20:
                # Upload large file to Gemini
                file_uri = await self.upload_pdf_for_chat(pdf_bytes, filename)
                if not file_uri:
                    return None, "Failed to upload PDF to Gemini"
                pdf_bytes_to_store = None  # Don't store large files in memory
            else:
                # Keep small files in memory for inline processing
                pdf_bytes_to_store = pdf_bytes
            
            # Create chat session
            session = ChatSession(
                session_id=session_id,
                document_id=document_id,
                file_uri=file_uri,
                pdf_bytes=pdf_bytes_to_store,
                filename=filename
            )
            
            # Store session
            self.active_sessions[session_id] = session
            
            # Generate welcome message
            welcome_prompt = f"""I have access to the PDF document "{filename}". I can help you with:
            
• Answering questions about the content
• Finding specific information
• Explaining concepts or terms
• Summarizing sections or the entire document
• Defining words or phrases in context

What would you like to know about this document?"""
            
            logger.info(f"Created chat session {session_id} for document {document_id}")
            return session_id, welcome_prompt
            
        except Exception as e:
            logger.error(f"Failed to initialize chat session: {e}")
            return None, f"Failed to initialize chat: {str(e)}"
    
    async def chat_with_session(self, session_id: str, user_message: str) -> Tuple[Optional[str], Optional[str]]:
        """
        Chat with PDF using an active session
        
        Args:
            session_id: Active chat session ID
            user_message: User's message/question
            
        Returns:
            Tuple of (response_message, message_id) or (None, error_message)
        """
        if not self.is_available():
            return None, "Gemini service not available"
        
        # Get session
        session = self.active_sessions.get(session_id)
        if not session:
            return None, "Chat session not found or expired"
        
        try:
            # Add user message to history
            session.add_message('user', user_message)
            
            # Build conversation context
            recent_history = session.get_recent_history(8)  # Last 8 messages for context
            conversation_context = ""
            for msg in recent_history[:-1]:  # Exclude the current message
                role = "User" if msg['type'] == 'user' else "Assistant"
                conversation_context += f"{role}: {msg['content']}\n"
            
            # Create enhanced prompt
            enhanced_prompt = f"""You are an AI assistant analyzing the PDF document "{session.filename}". 
            
Previous conversation:
{conversation_context}

Current user question: {user_message}

Please provide a helpful, accurate response based ONLY on the document content. If the question cannot be answered from the document, clearly state that the information is not available in this document. Be specific and reference relevant sections when possible.

Focus on:
- Answering questions about document content
- Explaining concepts found in the document  
- Finding synonyms or definitions of terms used in the document
- Summarizing relevant sections
- Providing context from the document"""
            
            # Generate response based on file size
            if session.file_uri:
                # Use uploaded file for large PDFs
                content = types.Content(
                    parts=[
                        types.Part(text=enhanced_prompt),
                        types.Part(file_data=types.FileData(mime_type="application/pdf", uri=session.file_uri)),
                    ]
                )
            elif session.pdf_bytes:
                # Use inline data for small PDFs
                content = types.Content(
                    parts=[
                        types.Part(text=enhanced_prompt),
                        types.Part(inline_data=types.InlineData(
                            mime_type="application/pdf", 
                            data=session.pdf_bytes
                        )),
                    ]
                )
            else:
                return None, "PDF data not available in session"
            
            # Generate response
            response = self.client.models.generate_content(
                model=os.getenv("GEMINI_MODEL", "gemini-1.5-flash"),
                contents=[content]
            )
            
            if response and response.text:
                ai_response = response.text.strip()
                # Add AI response to history
                message_id = session.add_message('bot', ai_response)
                logger.info(f"Generated response for session {session_id}")
                return ai_response, message_id
            else:
                logger.warning("Empty response from Gemini")
                return "I apologize, but I couldn't generate a response. Please try rephrasing your question.", None
                
        except Exception as e:
            logger.error(f"Failed to chat with session {session_id}: {e}")
            return None, f"Error processing your question: {str(e)}"
    
    async def upload_pdf_for_chat(self, pdf_bytes: bytes, filename: str) -> Optional[str]:
        """
        Upload PDF to Gemini for chat functionality
        
        Args:
            pdf_bytes: PDF file content as bytes
            filename: Original filename of the PDF
            
        Returns:
            File URI if successful, None if failed
        """
        if not self.is_available():
            logger.error("Gemini service not available")
            return None
            
        try:
            file_size_mb = len(pdf_bytes) / (1024 * 1024)
            logger.info(f"Uploading PDF {filename} ({file_size_mb:.2f} MB) to Gemini")
            
            # Create BytesIO object from PDF bytes
            pdf_io = io.BytesIO(pdf_bytes)
            
            # Upload file to Gemini
            uploaded_file = self.client.files.upload(
                pdf_io, 
                display_name=filename
            )
            
            logger.info(f"PDF uploaded successfully. URI: {uploaded_file.uri}")
            return uploaded_file.uri
            
        except Exception as e:
            logger.error(f"Failed to upload PDF to Gemini: {e}")
            return None
    
    async def chat_with_pdf(self, file_uri: str, user_message: str, chat_history: List[Dict] = None) -> Optional[str]:
        """
        Chat with PDF using Gemini API
        
        Args:
            file_uri: Gemini file URI for the uploaded PDF
            user_message: User's question or message
            chat_history: Previous chat messages for context
            
        Returns:
            Gemini's response text or None if failed
        """
        if not self.is_available():
            logger.error("Gemini service not available")
            return None
            
        try:
            # Build conversation context
            conversation_context = ""
            if chat_history:
                for msg in chat_history[-10:]:  # Last 10 messages for context
                    role = "User" if msg.get('type') == 'user' else "Assistant"
                    conversation_context += f"{role}: {msg.get('content', '')}\n"
            
            # Create the prompt with context
            prompt = f"""You are an AI assistant helping users understand and analyze PDF documents. 
            
Previous conversation:
{conversation_context}

Current question: {user_message}

Please provide a helpful, accurate response based on the document content. If the question cannot be answered from the document, please say so clearly."""
            
            # Create content with both text prompt and PDF file
            content = types.Content(
                parts=[
                    types.Part(text=prompt),
                    types.Part(file_data=types.FileData(mime_type="application/pdf", uri=file_uri)),
                ]
            )
            
            # Generate response
            response = self.client.models.generate_content(
                model=os.getenv("GEMINI_MODEL", "gemini-1.5-flash"),
                contents=[content]
            )
            
            if response and response.text:
                logger.info(f"Generated response of {len(response.text)} characters")
                return response.text.strip()
            else:
                logger.warning("Empty response from Gemini")
                return "I apologize, but I couldn't generate a response. Please try rephrasing your question."
                
        except Exception as e:
            logger.error(f"Failed to chat with PDF: {e}")
            return None
    
    async def chat_with_pdf_inline(self, pdf_bytes: bytes, user_message: str, chat_history: List[Dict] = None) -> Optional[str]:
        """
        Chat with PDF using inline data (for PDFs under 20MB)
        
        Args:
            pdf_bytes: PDF file content as bytes
            user_message: User's question or message  
            chat_history: Previous chat messages for context
            
        Returns:
            Gemini's response text or None if failed
        """
        if not self.is_available():
            logger.error("Gemini service not available")
            return None
            
        try:
            file_size_mb = len(pdf_bytes) / (1024 * 1024)
            logger.info(f"Processing PDF inline ({file_size_mb:.2f} MB)")
            
            # Build conversation context
            conversation_context = ""
            if chat_history:
                for msg in chat_history[-10:]:  # Last 10 messages for context
                    role = "User" if msg.get('type') == 'user' else "Assistant"
                    conversation_context += f"{role}: {msg.get('content', '')}\n"
            
            # Create the prompt with context
            prompt = f"""You are an AI assistant helping users understand and analyze PDF documents. 
            
Previous conversation:
{conversation_context}

Current question: {user_message}

Please provide a helpful, accurate response based on the document content. If the question cannot be answered from the document, please say so clearly."""
            
            # Create content with both text prompt and inline PDF data
            content = types.Content(
                parts=[
                    types.Part(text=prompt),
                    types.Part(inline_data=types.InlineData(
                        mime_type="application/pdf", 
                        data=pdf_bytes
                    )),
                ]
            )
            
            # Generate response
            response = self.client.models.generate_content(
                model=os.getenv("GEMINI_MODEL", "gemini-1.5-flash"),
                contents=[content]
            )
            
            if response and response.text:
                logger.info(f"Generated response of {len(response.text)} characters")
                return response.text.strip()
            else:
                logger.warning("Empty response from Gemini")
                return "I apologize, but I couldn't generate a response. Please try rephrasing your question."
                
        except Exception as e:
            logger.error(f"Failed to chat with PDF inline: {e}")
            return None
    
    async def summarize_pdf(self, pdf_bytes: bytes, filename: str) -> Optional[str]:
        """
        Generate a summary of the PDF document
        
        Args:
            pdf_bytes: PDF file content as bytes
            filename: Original filename of the PDF
            
        Returns:
            Summary text or None if failed
        """
        if not self.is_available():
            logger.error("Gemini service not available")
            return None
            
        try:
            file_size_mb = len(pdf_bytes) / (1024 * 1024)
            
            # Choose method based on file size
            if file_size_mb < 20:
                # Use inline data for smaller files
                content = types.Content(
                    parts=[
                        types.Part(text="Please provide a comprehensive summary of this document, highlighting the main topics, key points, and important conclusions."),
                        types.Part(inline_data=types.InlineData(
                            mime_type="application/pdf", 
                            data=pdf_bytes
                        )),
                    ]
                )
            else:
                # Upload file for larger documents
                file_uri = await self.upload_pdf_for_chat(pdf_bytes, filename)
                if not file_uri:
                    return None
                    
                content = types.Content(
                    parts=[
                        types.Part(text="Please provide a comprehensive summary of this document, highlighting the main topics, key points, and important conclusions."),
                        types.Part(file_data=types.FileData(mime_type="application/pdf", uri=file_uri)),
                    ]
                )
            
            # Generate summary
            response = self.client.models.generate_content(
                model="gemini-pro",
                contents=[content]
            )
            
            if response and response.text:
                logger.info(f"Generated summary of {len(response.text)} characters")
                return response.text.strip()
            else:
                logger.warning("Empty summary response from Gemini")
                return "I apologize, but I couldn't generate a summary for this document."
                
        except Exception as e:
            logger.error(f"Failed to summarize PDF: {e}")
            return None


# Global instance
gemini_service = GeminiService()
