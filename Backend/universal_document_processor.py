"""
Universal Document Processor
Handles multiple document formats by routing to appropriate processors
"""
from typing import List, Dict, Any, Tuple, Optional, Callable
import logging
from pathlib import Path

from models import PDFPage
from document_processors.pdf_processor import PDFProcessor
from document_processors.word_processor import WordProcessor
from document_processors.image_processor import ImageProcessor
from document_processors.text_processor import TextProcessor
from document_processors.base_processor import BaseDocumentProcessor
from error_handler import error_handler, FileFormatError, ProcessingError
from performance_optimizer import performance_optimizer


logger = logging.getLogger(__name__)


class UnsupportedFormatError(Exception):
    """Raised when document format is not supported"""
    def __init__(self, filename: str, mime_type: str, supported_formats: List[str]):
        self.filename = filename
        self.mime_type = mime_type
        self.supported_formats = supported_formats
        super().__init__(f"Unsupported format: {filename} ({mime_type})")


class UniversalDocumentProcessor:
    """Universal document processor that handles multiple formats"""
    
    def __init__(self):
        self.processors = {
            'pdf': PDFProcessor(),
            'word': WordProcessor(),
            'image': ImageProcessor(),
            'text': TextProcessor()
        }
        
        # Build format mapping
        self.format_mapping = {}
        self._build_format_mapping()
    
    def _build_format_mapping(self):
        """Build mapping of file extensions and MIME types to processors"""
        for processor_name, processor in self.processors.items():
            # Map extensions
            for ext in processor.supported_extensions:
                self.format_mapping[ext] = processor_name
            
            # Map MIME types
            for mime_type in processor.supported_mime_types:
                self.format_mapping[mime_type] = processor_name
    
    def get_supported_formats(self) -> Dict[str, List[str]]:
        """Get all supported formats organized by processor"""
        formats = {}
        for processor_name, processor in self.processors.items():
            formats[processor_name] = {
                'extensions': processor.supported_extensions,
                'mime_types': processor.supported_mime_types
            }
        return formats
    
    def can_process(self, filename: str, mime_type: str) -> bool:
        """Check if any processor can handle this file"""
        processor = self._get_processor(filename, mime_type)
        return processor is not None
    
    def _get_processor(self, filename: str, mime_type: str) -> Optional[BaseDocumentProcessor]:
        """Get the appropriate processor for a file"""
        # Try MIME type first
        if mime_type in self.format_mapping:
            processor_name = self.format_mapping[mime_type]
            processor = self.processors[processor_name]
            if processor.can_process(filename, mime_type):
                return processor
        
        # Try file extension
        ext = Path(filename).suffix.lower()
        if ext in self.format_mapping:
            processor_name = self.format_mapping[ext]
            processor = self.processors[processor_name]
            if processor.can_process(filename, mime_type):
                return processor
        
        # Try all processors as fallback
        for processor in self.processors.values():
            if processor.can_process(filename, mime_type):
                return processor
        
        return None
    
    @performance_optimizer.monitor_performance("document_processing")
    async def process_document(self, file_bytes: bytes, filename: str, mime_type: str, progress_cb: Optional[Callable[[int, int, str], None]] = None) -> Tuple[List[PDFPage], int]:
        """
        Process document using the appropriate processor with error handling and optimization
        
        Args:
            file_bytes: Document file content as bytes
            filename: Original filename
            mime_type: MIME type of the file
            
        Returns:
            Tuple of (list of PDFPage objects, total file size)
            
        Raises:
            LexiFlowError: If processing fails with user-friendly error message
        """
        try:
            # Validate file before processing
            supported_formats = []
            for proc in self.processors.values():
                supported_formats.extend(proc.supported_extensions)
            
            validation_error = error_handler.validate_file(
                filename, len(file_bytes), mime_type, supported_formats
            )
            if validation_error:
                raise validation_error
            
            # Get appropriate processor
            processor = self._get_processor(filename, mime_type)
            
            if processor is None:
                raise FileFormatError(filename, mime_type, supported_formats)
            
            logger.info(f"Processing {filename} with {processor.__class__.__name__}")
            
            # Process with optimization
            async def process_task():
                # Pass progress callback to processor if supported
                try:
                    return await processor.extract_content(file_bytes, filename, progress_cb=progress_cb)  # type: ignore[arg-type]
                except TypeError:
                    # Backwards compatibility for processors without progress_cb
                    return await processor.extract_content(file_bytes, filename)
            
            result = await performance_optimizer.optimize_processing(process_task)
            
            logger.info(f"Successfully processed {filename}: {len(result[0])} pages")
            return result
            
        except Exception as e:
            # Convert to user-friendly error
            context = {
                "filename": filename,
                "mime_type": mime_type,
                "file_size": len(file_bytes),
                "processor": processor.__class__.__name__ if 'processor' in locals() else "unknown"
            }
            
            lexiflow_error = error_handler.handle_exception(e, context)
            error_handler.log_error(lexiflow_error)
            
            raise lexiflow_error
    
    def get_processor_info(self, filename: str, mime_type: str) -> Dict[str, Any]:
        """Get information about which processor would handle a file"""
        processor = self._get_processor(filename, mime_type)
        
        if processor is None:
            return {
                'supported': False,
                'processor': None,
                'reason': 'No suitable processor found'
            }
        
        return {
            'supported': True,
            'processor': processor.__class__.__name__,
            'extensions': processor.supported_extensions,
            'mime_types': processor.supported_mime_types
        }


# Global instance
universal_processor = UniversalDocumentProcessor()
