"""
Comprehensive Error Handling System
Provides user-friendly error messages and proper error categorization
"""
from typing import Dict, Any, Optional, Tuple
from enum import Enum
import logging
import traceback
from datetime import datetime


logger = logging.getLogger(__name__)


class ErrorCategory(Enum):
    """Error categories for better user experience"""
    FILE_FORMAT = "file_format"
    FILE_SIZE = "file_size"
    PROCESSING = "processing"
    OCR = "ocr"
    NETWORK = "network"
    AUTHENTICATION = "authentication"
    PERMISSION = "permission"
    SYSTEM = "system"
    VALIDATION = "validation"


class LexiFlowError(Exception):
    """Base exception class for LexiFlow errors"""
    
    def __init__(self, 
                 message: str, 
                 category: ErrorCategory, 
                 user_message: str = None,
                 details: Dict[str, Any] = None,
                 suggestions: list = None):
        self.message = message
        self.category = category
        self.user_message = user_message or message
        self.details = details or {}
        self.suggestions = suggestions or []
        self.timestamp = datetime.utcnow()
        super().__init__(self.message)
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert error to dictionary for API responses"""
        return {
            "error": True,
            "category": self.category.value,
            "message": self.user_message,
            "technical_message": self.message,
            "details": self.details,
            "suggestions": self.suggestions,
            "timestamp": self.timestamp.isoformat()
        }


class FileFormatError(LexiFlowError):
    """Error for unsupported file formats"""
    
    def __init__(self, filename: str, mime_type: str, supported_formats: list):
        super().__init__(
            message=f"Unsupported file format: {filename} ({mime_type})",
            category=ErrorCategory.FILE_FORMAT,
            user_message=f"The file '{filename}' is not supported.",
            details={
                "filename": filename,
                "mime_type": mime_type,
                "supported_formats": supported_formats
            },
            suggestions=[
                "Try converting your file to PDF, Word, or image format",
                "Check our supported formats list",
                "Contact support if you believe this format should be supported"
            ]
        )


class FileSizeError(LexiFlowError):
    """Error for files that are too large"""
    
    def __init__(self, filename: str, file_size: int, max_size: int):
        super().__init__(
            message=f"File too large: {filename} ({file_size} bytes, max: {max_size})",
            category=ErrorCategory.FILE_SIZE,
            user_message=f"The file '{filename}' is too large to process.",
            details={
                "filename": filename,
                "file_size": file_size,
                "max_size": max_size,
                "file_size_mb": round(file_size / (1024 * 1024), 2),
                "max_size_mb": round(max_size / (1024 * 1024), 2)
            },
            suggestions=[
                f"Try reducing the file size to under {round(max_size / (1024 * 1024))} MB",
                "Compress images or reduce document quality",
                "Split large documents into smaller parts"
            ]
        )


class ProcessingError(LexiFlowError):
    """Error during document processing"""
    
    def __init__(self, filename: str, stage: str, original_error: str):
        super().__init__(
            message=f"Processing failed for {filename} at stage '{stage}': {original_error}",
            category=ErrorCategory.PROCESSING,
            user_message=f"We couldn't process '{filename}'. The document might be corrupted or in an unusual format.",
            details={
                "filename": filename,
                "stage": stage,
                "original_error": original_error
            },
            suggestions=[
                "Try re-saving the document in the same format",
                "Check if the document opens correctly in its native application",
                "Try a different file if possible",
                "Contact support if the problem persists"
            ]
        )


class OCRError(LexiFlowError):
    """Error during OCR processing"""
    
    def __init__(self, filename: str, confidence: float, original_error: str = None):
        if confidence < 30:
            user_msg = f"The text in '{filename}' is difficult to read. OCR confidence is very low ({confidence:.1f}%)."
            suggestions = [
                "Try using a higher resolution image",
                "Ensure the text is clear and not blurry",
                "Check that the image has good contrast",
                "Try a different scan or photo of the document"
            ]
        elif confidence < 60:
            user_msg = f"Some text in '{filename}' might not be accurate. OCR confidence is low ({confidence:.1f}%)."
            suggestions = [
                "Review the extracted text for accuracy",
                "Try improving image quality if possible",
                "Consider manual correction of important text"
            ]
        else:
            user_msg = f"OCR processing failed for '{filename}'."
            suggestions = [
                "Try a different image format",
                "Ensure the image contains readable text",
                "Contact support if the problem persists"
            ]
        
        super().__init__(
            message=f"OCR failed for {filename}: confidence={confidence}, error={original_error}",
            category=ErrorCategory.OCR,
            user_message=user_msg,
            details={
                "filename": filename,
                "confidence": confidence,
                "original_error": original_error
            },
            suggestions=suggestions
        )


class ValidationError(LexiFlowError):
    """Error for validation failures"""
    
    def __init__(self, field: str, value: Any, constraint: str):
        super().__init__(
            message=f"Validation failed for {field}: {value} does not meet constraint: {constraint}",
            category=ErrorCategory.VALIDATION,
            user_message=f"Invalid {field}: {constraint}",
            details={
                "field": field,
                "value": str(value),
                "constraint": constraint
            },
            suggestions=[
                f"Please check the {field} and try again",
                "Ensure all required fields are filled correctly"
            ]
        )


class ErrorHandler:
    """Central error handling system"""
    
    def __init__(self):
        self.max_file_size = 50 * 1024 * 1024  # 50MB default
        self.error_counts = {}
    
    def handle_exception(self, 
                        exception: Exception, 
                        context: Dict[str, Any] = None) -> LexiFlowError:
        """
        Convert any exception to a LexiFlowError with user-friendly message
        
        Args:
            exception: The original exception
            context: Additional context about where the error occurred
            
        Returns:
            LexiFlowError with appropriate category and user message
        """
        context = context or {}
        
        # If it's already a LexiFlowError, return as-is
        if isinstance(exception, LexiFlowError):
            return exception
        
        # Log the original exception
        logger.error(f"Handling exception: {type(exception).__name__}: {str(exception)}")
        if context:
            logger.error(f"Context: {context}")
        
        # Categorize common exceptions
        error_type = type(exception).__name__
        error_message = str(exception)
        
        if "UnicodeDecodeError" in error_type:
            return ProcessingError(
                filename=context.get("filename", "unknown"),
                stage="text_encoding",
                original_error="File contains unsupported text encoding"
            )
        
        elif "MemoryError" in error_type:
            return LexiFlowError(
                message=f"Out of memory processing file: {error_message}",
                category=ErrorCategory.SYSTEM,
                user_message="The file is too complex to process. Try a smaller or simpler document.",
                details=context,
                suggestions=[
                    "Try processing a smaller document",
                    "Reduce image resolution if applicable",
                    "Contact support for large document processing"
                ]
            )
        
        elif "TimeoutError" in error_type or "timeout" in error_message.lower():
            return LexiFlowError(
                message=f"Processing timeout: {error_message}",
                category=ErrorCategory.PROCESSING,
                user_message="Processing is taking too long. The document might be very complex.",
                details=context,
                suggestions=[
                    "Try again with a simpler document",
                    "Check your internet connection",
                    "Contact support if the problem persists"
                ]
            )
        
        elif "permission" in error_message.lower() or "access" in error_message.lower():
            return LexiFlowError(
                message=f"Permission error: {error_message}",
                category=ErrorCategory.PERMISSION,
                user_message="Access denied. You don't have permission to perform this action.",
                details=context,
                suggestions=[
                    "Check your login status",
                    "Ensure you have the necessary permissions",
                    "Contact an administrator if needed"
                ]
            )
        
        elif "network" in error_message.lower() or "connection" in error_message.lower():
            return LexiFlowError(
                message=f"Network error: {error_message}",
                category=ErrorCategory.NETWORK,
                user_message="Network connection problem. Please check your internet connection.",
                details=context,
                suggestions=[
                    "Check your internet connection",
                    "Try again in a few moments",
                    "Contact support if the problem persists"
                ]
            )
        
        # Generic system error
        return LexiFlowError(
            message=f"System error: {error_type}: {error_message}",
            category=ErrorCategory.SYSTEM,
            user_message="An unexpected error occurred. Our team has been notified.",
            details={
                "error_type": error_type,
                "error_message": error_message,
                **context
            },
            suggestions=[
                "Try again in a few moments",
                "Contact support if the problem persists",
                "Include the error details when contacting support"
            ]
        )
    
    def validate_file(self, filename: str, file_size: int, mime_type: str, supported_formats: list) -> Optional[LexiFlowError]:
        """
        Validate file before processing
        
        Args:
            filename: Original filename
            file_size: File size in bytes
            mime_type: MIME type
            supported_formats: List of supported formats
            
        Returns:
            LexiFlowError if validation fails, None if valid
        """
        # Check file size
        if file_size > self.max_file_size:
            return FileSizeError(filename, file_size, self.max_file_size)
        
        # Check if filename is empty
        if not filename or filename.strip() == "":
            return ValidationError("filename", filename, "Filename cannot be empty")
        
        # Check for suspicious file extensions
        suspicious_extensions = ['.exe', '.bat', '.cmd', '.scr', '.com', '.pif']
        for ext in suspicious_extensions:
            if filename.lower().endswith(ext):
                return FileFormatError(filename, mime_type, supported_formats)
        
        return None
    
    def log_error(self, error: LexiFlowError, user_id: Optional[int] = None):
        """Log error for monitoring and debugging"""
        error_key = f"{error.category.value}:{type(error).__name__}"
        self.error_counts[error_key] = self.error_counts.get(error_key, 0) + 1
        
        log_data = {
            "category": error.category.value,
            "message": error.message,
            "user_message": error.user_message,
            "details": error.details,
            "user_id": user_id,
            "count": self.error_counts[error_key]
        }
        
        logger.error(f"LexiFlow Error: {log_data}")
    
    def get_error_stats(self) -> Dict[str, int]:
        """Get error statistics for monitoring"""
        return self.error_counts.copy()


# Global error handler instance
error_handler = ErrorHandler()
