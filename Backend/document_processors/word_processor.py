"""
Word Document Processor
Handles .docx and .doc files using python-docx and other libraries
"""
import io
import base64
from typing import List, Dict, Any, Tuple
import logging
from pathlib import Path

try:
    from docx import Document
    from docx.shared import Inches
    DOCX_AVAILABLE = True
except ImportError:
    DOCX_AVAILABLE = False
    # Create a dummy Document class for type hints when docx is not available
    class Document:
        pass

from models import ContentBlock, PDFPage
from .base_processor import BaseDocumentProcessor


logger = logging.getLogger(__name__)


class WordProcessor(BaseDocumentProcessor):
    """Word document processor using python-docx"""
    
    def __init__(self):
        super().__init__()
        self.supported_extensions = ['.docx', '.doc']
        self.supported_mime_types = [
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/msword'
        ]
    
    def can_process(self, filename: str, mime_type: str) -> bool:
        """Check if this processor can handle Word files"""
        if not DOCX_AVAILABLE:
            logger.warning("python-docx not available. Install with: pip install python-docx")
            return False
        
        ext = Path(filename).suffix.lower()
        return ext in self.supported_extensions or mime_type in self.supported_mime_types
    
    async def extract_content(self, file_bytes: bytes, filename: str) -> Tuple[List[PDFPage], int]:
        """
        Extract content from Word document
        
        Args:
            file_bytes: Word file content as bytes
            filename: Original filename
            
        Returns:
            Tuple of (list of PDFPage objects, total file size)
        """
        if not DOCX_AVAILABLE:
            raise Exception("python-docx library not installed. Run: pip install python-docx")
        
        try:
            # Open Word document from bytes
            doc = Document(io.BytesIO(file_bytes))
            
            logger.info(f"Processing Word document: {filename}")
            
            # Extract content from document
            pages = await self._extract_document_content(doc, filename)
            
            return pages, len(file_bytes)
            
        except Exception as e:
            logger.error(f"Error extracting Word content: {e}")
            raise Exception(f"Failed to extract Word content: {str(e)}")
    
    async def _extract_document_content(self, doc: Document, filename: str) -> List[PDFPage]:
        """Extract content from Word document"""
        content_blocks = []
        block_order = 0
        
        # Process paragraphs
        for paragraph in doc.paragraphs:
            if paragraph.text.strip():
                # Determine paragraph type based on style
                block_type = self._get_paragraph_type(paragraph)
                
                content_blocks.append(
                    self._create_content_block(
                        block_type=block_type,
                        content=paragraph.text.strip(),
                        page_number=1,  # Word docs are treated as single page for now
                        order=block_order,
                        metadata={
                            "style": paragraph.style.name if paragraph.style else "Normal",
                            "alignment": str(paragraph.alignment) if paragraph.alignment else "left"
                        }
                    )
                )
                block_order += 1
        
        # Process tables
        for table in doc.tables:
            table_html = self._convert_table_to_html(table)
            if table_html:
                content_blocks.append(
                    self._create_content_block(
                        block_type="table",
                        content=table_html,
                        page_number=1,
                        order=block_order,
                        metadata={
                            "rows": len(table.rows),
                            "columns": len(table.columns) if table.rows else 0,
                            "table_type": "word_table"
                        }
                    )
                )
                block_order += 1
        
        # Create a single page with all content
        page = PDFPage(
            page_number=1,
            content_blocks=content_blocks,
            original_image=None,  # Word docs don't have original images
            has_ocr=False,
            ocr_confidence=None
        )
        
        return [page]
    
    def _get_paragraph_type(self, paragraph) -> str:
        """Determine the type of paragraph based on its style"""
        if not paragraph.style:
            return "paragraph"
        
        style_name = paragraph.style.name.lower()
        
        if 'heading' in style_name or 'title' in style_name:
            return "heading"
        elif 'list' in style_name or 'bullet' in style_name:
            return "list"
        else:
            return "paragraph"
    
    def _convert_table_to_html(self, table) -> str:
        """Convert Word table to HTML format"""
        if not table.rows:
            return ""
        
        html_rows = []
        
        # Process header row (first row)
        if table.rows:
            first_row = table.rows[0]
            header_cells = []
            for cell in first_row.cells:
                cell_text = cell.text.strip()
                header_cells.append(f"<th>{cell_text}</th>")
            
            if header_cells:
                html_rows.append(f"<tr>{''.join(header_cells)}</tr>")
        
        # Process data rows
        for row in table.rows[1:]:
            data_cells = []
            for cell in row.cells:
                cell_text = cell.text.strip()
                data_cells.append(f"<td>{cell_text}</td>")
            
            if data_cells:
                html_rows.append(f"<tr>{''.join(data_cells)}</tr>")
        
        if html_rows:
            return f"<table>{''.join(html_rows)}</table>"
        
        return ""
