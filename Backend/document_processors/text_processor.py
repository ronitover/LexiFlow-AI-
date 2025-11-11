"""
Text Document Processor
Handles plain text files (.txt, .md, .rtf) and other text-based formats
"""
import re
from typing import List, Dict, Any, Tuple
import logging
from pathlib import Path

from models import ContentBlock, PDFPage
from .base_processor import BaseDocumentProcessor


logger = logging.getLogger(__name__)


class TextProcessor(BaseDocumentProcessor):
    """Text document processor for various text formats"""
    
    def __init__(self):
        super().__init__()
        self.supported_extensions = ['.txt', '.md', '.rtf', '.csv', '.log']
        self.supported_mime_types = [
            'text/plain',
            'text/markdown',
            'text/rtf',
            'text/csv',
            'application/rtf'
        ]
    
    def can_process(self, filename: str, mime_type: str) -> bool:
        """Check if this processor can handle text files"""
        ext = Path(filename).suffix.lower()
        return ext in self.supported_extensions or mime_type in self.supported_mime_types
    
    async def extract_content(self, file_bytes: bytes, filename: str) -> Tuple[List[PDFPage], int]:
        """
        Extract content from text file
        
        Args:
            file_bytes: Text file content as bytes
            filename: Original filename
            
        Returns:
            Tuple of (list of PDFPage objects, total file size)
        """
        try:
            # Decode text with fallback encoding detection
            text_content = self._decode_text(file_bytes)
            
            logger.info(f"Processing text file: {filename} ({len(text_content)} characters)")
            
            # Determine file type and process accordingly
            ext = Path(filename).suffix.lower()
            
            if ext == '.md':
                pages = await self._process_markdown(text_content)
            elif ext == '.csv':
                pages = await self._process_csv(text_content)
            elif ext == '.rtf':
                pages = await self._process_rtf(text_content)
            else:
                pages = await self._process_plain_text(text_content)
            
            return pages, len(file_bytes)
            
        except Exception as e:
            logger.error(f"Error processing text file: {e}")
            raise Exception(f"Failed to process text file: {str(e)}")
    
    def _decode_text(self, file_bytes: bytes) -> str:
        """Decode text bytes with encoding detection"""
        encodings = ['utf-8', 'utf-16', 'latin-1', 'cp1252']
        
        for encoding in encodings:
            try:
                return file_bytes.decode(encoding)
            except UnicodeDecodeError:
                continue
        
        # Fallback: decode with errors ignored
        return file_bytes.decode('utf-8', errors='ignore')
    
    async def _process_plain_text(self, text_content: str) -> List[PDFPage]:
        """Process plain text file"""
        content_blocks = []
        
        # Split text into paragraphs
        paragraphs = text_content.split('\n\n')
        
        for i, paragraph in enumerate(paragraphs):
            paragraph = paragraph.strip()
            if paragraph:
                content_blocks.append(
                    self._create_content_block(
                        block_type="paragraph",
                        content=paragraph,
                        page_number=1,
                        order=i,
                        metadata={"source": "plain_text"}
                    )
                )
        
        # If no double newlines, split by single newlines
        if len(content_blocks) == 0:
            lines = text_content.split('\n')
            for i, line in enumerate(lines):
                line = line.strip()
                if line:
                    content_blocks.append(
                        self._create_content_block(
                            block_type="paragraph",
                            content=line,
                            page_number=1,
                            order=i,
                            metadata={"source": "plain_text"}
                        )
                    )
        
        page = PDFPage(
            page_number=1,
            content_blocks=content_blocks,
            original_image=None,
            has_ocr=False,
            ocr_confidence=None
        )
        
        return [page]
    
    async def _process_markdown(self, text_content: str) -> List[PDFPage]:
        """Process Markdown file with basic structure detection"""
        content_blocks = []
        lines = text_content.split('\n')
        
        current_block = ""
        current_type = "paragraph"
        block_order = 0
        
        for line in lines:
            line_stripped = line.strip()
            
            # Detect headers
            if line_stripped.startswith('#'):
                # Save previous block
                if current_block.strip():
                    content_blocks.append(
                        self._create_content_block(
                            block_type=current_type,
                            content=current_block.strip(),
                            page_number=1,
                            order=block_order,
                            metadata={"source": "markdown"}
                        )
                    )
                    block_order += 1
                
                # Process header
                header_level = len(line_stripped) - len(line_stripped.lstrip('#'))
                header_text = line_stripped.lstrip('# ').strip()
                
                content_blocks.append(
                    self._create_content_block(
                        block_type="heading",
                        content=header_text,
                        page_number=1,
                        order=block_order,
                        metadata={
                            "source": "markdown",
                            "level": header_level,
                            "markdown_type": "header"
                        }
                    )
                )
                block_order += 1
                current_block = ""
                current_type = "paragraph"
                
            # Detect code blocks
            elif line_stripped.startswith('```'):
                # Save previous block
                if current_block.strip():
                    content_blocks.append(
                        self._create_content_block(
                            block_type=current_type,
                            content=current_block.strip(),
                            page_number=1,
                            order=block_order,
                            metadata={"source": "markdown"}
                        )
                    )
                    block_order += 1
                
                current_block = ""
                current_type = "code" if current_type != "code" else "paragraph"
                
            # Detect lists
            elif line_stripped.startswith(('-', '*', '+')):
                if current_type != "list":
                    # Save previous block
                    if current_block.strip():
                        content_blocks.append(
                            self._create_content_block(
                                block_type=current_type,
                                content=current_block.strip(),
                                page_number=1,
                                order=block_order,
                                metadata={"source": "markdown"}
                            )
                        )
                        block_order += 1
                    current_block = ""
                    current_type = "list"
                
                current_block += line + "\n"
                
            else:
                # Regular content
                if line_stripped == "":
                    # Empty line - end current block
                    if current_block.strip():
                        content_blocks.append(
                            self._create_content_block(
                                block_type=current_type,
                                content=current_block.strip(),
                                page_number=1,
                                order=block_order,
                                metadata={"source": "markdown"}
                            )
                        )
                        block_order += 1
                        current_block = ""
                        current_type = "paragraph"
                else:
                    current_block += line + "\n"
        
        # Save final block
        if current_block.strip():
            content_blocks.append(
                self._create_content_block(
                    block_type=current_type,
                    content=current_block.strip(),
                    page_number=1,
                    order=block_order,
                    metadata={"source": "markdown"}
                )
            )
        
        page = PDFPage(
            page_number=1,
            content_blocks=content_blocks,
            original_image=None,
            has_ocr=False,
            ocr_confidence=None
        )
        
        return [page]
    
    async def _process_csv(self, text_content: str) -> List[PDFPage]:
        """Process CSV file as a table"""
        try:
            lines = text_content.strip().split('\n')
            if not lines:
                return []
            
            # Convert CSV to HTML table
            html_rows = []
            
            # Header row
            if lines:
                header_cells = [f"<th>{cell.strip()}</th>" for cell in lines[0].split(',')]
                html_rows.append(f"<tr>{''.join(header_cells)}</tr>")
            
            # Data rows
            for line in lines[1:]:
                if line.strip():
                    data_cells = [f"<td>{cell.strip()}</td>" for cell in line.split(',')]
                    html_rows.append(f"<tr>{''.join(data_cells)}</tr>")
            
            table_html = f"<table>{''.join(html_rows)}</table>"
            
            content_blocks = [
                self._create_content_block(
                    block_type="table",
                    content=table_html,
                    page_number=1,
                    order=0,
                    metadata={
                        "source": "csv",
                        "rows": len(lines),
                        "columns": len(lines[0].split(',')) if lines else 0
                    }
                )
            ]
            
            page = PDFPage(
                page_number=1,
                content_blocks=content_blocks,
                original_image=None,
                has_ocr=False,
                ocr_confidence=None
            )
            
            return [page]
            
        except Exception as e:
            logger.error(f"Failed to process CSV: {e}")
            # Fallback to plain text processing
            return await self._process_plain_text(text_content)
    
    async def _process_rtf(self, text_content: str) -> List[PDFPage]:
        """Process RTF file (basic text extraction)"""
        # Simple RTF text extraction (remove RTF control codes)
        # This is a basic implementation - for full RTF support, use a dedicated library
        
        # Remove RTF control sequences
        text_only = re.sub(r'\\[a-z]+\d*\s?', '', text_content)
        text_only = re.sub(r'[{}]', '', text_only)
        text_only = text_only.strip()
        
        return await self._process_plain_text(text_only)
