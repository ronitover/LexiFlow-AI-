"""
Base document processor interface
All document processors inherit from this base class
"""
from abc import ABC, abstractmethod
from typing import List, Dict, Any, Tuple
from models import PDFPage, ContentBlock


class BaseDocumentProcessor(ABC):
    """Abstract base class for all document processors"""
    
    def __init__(self):
        self.supported_extensions = []
        self.supported_mime_types = []
    
    @abstractmethod
    async def extract_content(self, file_bytes: bytes, filename: str) -> Tuple[List[PDFPage], int]:
        """
        Extract content from document
        
        Args:
            file_bytes: Document file content as bytes
            filename: Original filename
            
        Returns:
            Tuple of (list of PDFPage objects, total file size)
        """
        pass
    
    @abstractmethod
    def can_process(self, filename: str, mime_type: str) -> bool:
        """
        Check if this processor can handle the given file
        
        Args:
            filename: Original filename
            mime_type: MIME type of the file
            
        Returns:
            True if processor can handle this file type
        """
        pass
    
    def _create_content_block(self, 
                            block_type: str, 
                            content: str, 
                            page_number: int, 
                            order: int,
                            position: Dict[str, float] = None,
                            metadata: Dict[str, Any] = None) -> ContentBlock:
        """Helper method to create content blocks"""
        if position is None:
            position = {"x": 0, "y": 0, "width": 100, "height": 20}
        
        return ContentBlock(
            type=block_type,
            content=content,
            page_number=page_number,
            position=position,
            order=order,
            metadata=metadata or {},
            is_editable=True
        )
