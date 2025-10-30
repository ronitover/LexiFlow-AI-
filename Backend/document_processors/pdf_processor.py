"""
PDF Document Processor
Refactored from pdf_extraction_service.py to use the new processor architecture
"""
import fitz  # PyMuPDF
import pytesseract
from PIL import Image
import io
import base64
import re
from typing import List, Dict, Any, Tuple
import logging
from pathlib import Path

from models import ContentBlock, PDFPage
from .base_processor import BaseDocumentProcessor
from enhanced_ocr import enhanced_ocr


logger = logging.getLogger(__name__)


class PDFProcessor(BaseDocumentProcessor):
    """PDF document processor using PyMuPDF and Tesseract OCR"""
    
    def __init__(self):
        super().__init__()
        self.supported_extensions = ['.pdf']
        self.supported_mime_types = ['application/pdf']
        self.dpi = 300  # High DPI for better OCR quality
    
    def can_process(self, filename: str, mime_type: str) -> bool:
        """Check if this processor can handle PDF files"""
        ext = Path(filename).suffix.lower()
        return ext in self.supported_extensions or mime_type in self.supported_mime_types
    
    async def extract_content(self, file_bytes: bytes, filename: str) -> Tuple[List[PDFPage], int]:
        """
        Extract content from PDF including text and images
        
        Args:
            file_bytes: PDF file content as bytes
            filename: Original filename
            
        Returns:
            Tuple of (list of PDFPage objects, total file size)
        """
        try:
            # Open PDF from bytes
            pdf_document = fitz.open(stream=file_bytes, filetype="pdf")
            total_pages = len(pdf_document)
            
            logger.info(f"Processing PDF: {filename} with {total_pages} pages")
            
            pages = []
            for page_num in range(total_pages):
                page = pdf_document[page_num]
                pdf_page = await self._extract_page_content(page, page_num + 1)
                pages.append(pdf_page)
                
            pdf_document.close()
            
            return pages, len(file_bytes)
            
        except Exception as e:
            logger.error(f"Error extracting PDF content: {e}")
            raise Exception(f"Failed to extract PDF content: {str(e)}")
    
    async def _extract_page_content(self, page: fitz.Page, page_number: int) -> PDFPage:
        """Extract content from a single PDF page"""
        content_blocks = []
        block_order = 0
        
        # Extract text with positions using PyMuPDF
        text_blocks = page.get_text("dict")["blocks"]
        has_text = False
        
        # Collect all text lines for table detection
        all_text_lines = []
        
        for block in text_blocks:
            if block.get("type") == 0:  # Text block
                has_text = True
                for line in block.get("lines", []):
                    line_text = ""
                    for span in line.get("spans", []):
                        line_text += span.get("text", "")
                    
                    if line_text.strip():
                        bbox = line.get("bbox", [0, 0, 0, 0])
                        all_text_lines.append({
                            "text": line_text.strip(),
                            "bbox": bbox,
                            "font_size": line.get("spans", [{}])[0].get("size", 12),
                            "order": block_order
                        })
                        block_order += 1
        
        # Detect and extract tables
        table_blocks, remaining_lines = self._detect_and_extract_tables(all_text_lines, page_number)
        content_blocks.extend(table_blocks)
        
        # Add remaining non-table text as paragraphs
        for line_data in remaining_lines:
            content_blocks.append(
                self._create_content_block(
                    block_type="paragraph",
                    content=line_data["text"],
                    page_number=page_number,
                    order=line_data["order"],
                    position={
                        "x": line_data["bbox"][0],
                        "y": line_data["bbox"][1],
                        "width": line_data["bbox"][2] - line_data["bbox"][0],
                        "height": line_data["bbox"][3] - line_data["bbox"][1]
                    },
                    metadata={"font_size": line_data["font_size"]}
                )
            )
        
        # Process image blocks
        for block in text_blocks:
            if block.get("type") == 1:  # Image block
                bbox = block.get("bbox", [0, 0, 0, 0])
                
                try:
                    image_data = self._extract_image_from_block(page, block)
                    if image_data:
                        content_blocks.append(
                            self._create_content_block(
                                block_type="image",
                                content=image_data,
                                page_number=page_number,
                                order=block_order,
                                position={
                                    "x": bbox[0],
                                    "y": bbox[1],
                                    "width": bbox[2] - bbox[0],
                                    "height": bbox[3] - bbox[1]
                                },
                                metadata={"source": "pdf_embedded"}
                            )
                        )
                        block_order += 1
                except Exception as e:
                    logger.warning(f"Failed to extract image from block: {e}")
        
        # If no text found, perform OCR on the entire page
        ocr_confidence = None
        if not has_text or len(content_blocks) == 0:
            logger.info(f"No text found on page {page_number}, performing OCR...")
            ocr_blocks, ocr_confidence = await self._perform_ocr_on_page(page, page_number, block_order)
            content_blocks.extend(ocr_blocks)
            has_text = len(ocr_blocks) > 0
        
        # Render page as image for "original" view
        page_image = self._render_page_as_image(page)
        
        return PDFPage(
            page_number=page_number,
            content_blocks=content_blocks,
            original_image=page_image,
            has_ocr=not has_text or ocr_confidence is not None,
            ocr_confidence=ocr_confidence
        )
    
    def _detect_and_extract_tables(self, text_lines: List[Dict], page_number: int) -> Tuple[List[ContentBlock], List[Dict]]:
        """Detect tables in text lines and extract them as structured data"""
        # Simplified table detection for now
        # TODO: Implement more sophisticated table detection
        return [], text_lines
    
    def _extract_image_from_block(self, page: fitz.Page, block: Dict) -> str:
        """Extract image from a block and convert to base64"""
        try:
            image_list = page.get_images()
            if not image_list:
                return None
            
            # Get the first image (simplification)
            xref = image_list[0][0]
            base_image = page.parent.extract_image(xref)
            image_bytes = base_image["image"]
            
            # Convert to base64
            image_base64 = base64.b64encode(image_bytes).decode('utf-8')
            image_ext = base_image["ext"]
            
            return f"data:image/{image_ext};base64,{image_base64}"
            
        except Exception as e:
            logger.warning(f"Failed to extract image: {e}")
            return None
    
    async def _perform_ocr_on_page(self, page: fitz.Page, page_number: int, start_order: int) -> Tuple[List[ContentBlock], float]:
        """Perform enhanced OCR on a page"""
        try:
            # Render page to image at high DPI
            pix = page.get_pixmap(matrix=fitz.Matrix(self.dpi/72, self.dpi/72))
            img_bytes = pix.tobytes("png")
            img = Image.open(io.BytesIO(img_bytes))
            
            # Auto-detect best preprocessing type
            preprocessing_type = enhanced_ocr.auto_detect_preprocessing_type(img)
            logger.info(f"Using preprocessing type: {preprocessing_type} for page {page_number}")
            
            # Perform enhanced OCR
            text_blocks, avg_confidence = enhanced_ocr.extract_text_with_confidence(
                image=img,
                preprocessing_type=preprocessing_type,
                ocr_config='default'
            )
            
            content_blocks = []
            block_order = start_order
            
            # Convert enhanced OCR results to content blocks
            for block_data in text_blocks:
                content_blocks.append(
                    self._create_content_block(
                        block_type="paragraph",
                        content=block_data['text'],
                        page_number=page_number,
                        order=block_order,
                        position={
                            "x": block_data['bbox']['x'],
                            "y": block_data['bbox']['y'],
                            "width": block_data['bbox']['width'],
                            "height": block_data['bbox']['height']
                        },
                        metadata={
                            "ocr": True,
                            "enhanced_ocr": True,
                            "confidence": block_data['confidence'],
                            "word_count": block_data['word_count'],
                            "preprocessing_type": preprocessing_type,
                            **block_data.get('metadata', {})
                        }
                    )
                )
                block_order += 1
            
            logger.info(f"Enhanced OCR completed for page {page_number}: {len(content_blocks)} blocks, confidence: {avg_confidence:.2f}")
            
            return content_blocks, avg_confidence
            
        except Exception as e:
            logger.error(f"Enhanced OCR failed for page {page_number}: {e}")
            # Fallback to basic OCR
            return await self._fallback_basic_ocr(page, page_number, start_order)
    
    async def _fallback_basic_ocr(self, page: fitz.Page, page_number: int, start_order: int) -> Tuple[List[ContentBlock], float]:
        """Fallback to basic OCR if enhanced OCR fails"""
        try:
            logger.info(f"Using fallback basic OCR for page {page_number}")
            
            # Render page to image
            pix = page.get_pixmap(matrix=fitz.Matrix(self.dpi/72, self.dpi/72))
            img_bytes = pix.tobytes("png")
            img = Image.open(io.BytesIO(img_bytes))
            
            # Basic OCR
            text = pytesseract.image_to_string(img)
            
            if text.strip():
                content_blocks = [
                    self._create_content_block(
                        block_type="paragraph",
                        content=text.strip(),
                        page_number=page_number,
                        order=start_order,
                        position={"x": 0, "y": 0, "width": 100, "height": 20},
                        metadata={"ocr": True, "fallback_ocr": True, "confidence": 70.0}
                    )
                ]
                return content_blocks, 70.0
            else:
                return [], 0.0
                
        except Exception as e:
            logger.error(f"Fallback OCR also failed for page {page_number}: {e}")
            return [], 0.0
    
    def _render_page_as_image(self, page: fitz.Page) -> str:
        """Render page as base64 encoded image"""
        try:
            # Render at medium DPI for display
            pix = page.get_pixmap(matrix=fitz.Matrix(150/72, 150/72))
            img_bytes = pix.tobytes("png")
            img_base64 = base64.b64encode(img_bytes).decode('utf-8')
            return f"data:image/png;base64,{img_base64}"
        except Exception as e:
            logger.warning(f"Failed to render page image: {e}")
            return None
