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
from typing import List, Dict, Any, Tuple, Optional, Callable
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
    
    async def extract_content(self, file_bytes: bytes, filename: str, progress_cb: Optional[Callable[[int, int, str], None]] = None) -> Tuple[List[PDFPage], int]:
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
                # Progress callback after each page
                if progress_cb:
                    try:
                        progress_cb(page_num + 1, total_pages, 'pdf')
                    except Exception:
                        pass
                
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
                    font_info = {}
                    
                    # Extract font information from spans
                    for span in line.get("spans", []):
                        text = span.get("text", "")
                        if text.strip():
                            line_text += text
                            # Capture font metadata
                            font_info = {
                                'font_size': span.get('size', 12),
                                'font_family': span.get('font', ''),
                                'font_flags': span.get('flags', 0),  # Bold, italic flags
                                'color': span.get('color', 0)
                            }
                    
                    if line_text.strip():
                        bbox = line.get("bbox", [0, 0, 0, 0])
                        # Convert tuple to list if needed (PyMuPDF sometimes returns tuples)
                        if isinstance(bbox, tuple):
                            bbox = list(bbox)
                        
                        # Classify content based on PDF structure with confidence
                        content_type, pdf_confidence = self._classify_from_pdf_structure(
                            line_text, font_info, bbox, page
                        )
                        
                        # If PDF classification confidence is low, prepare for OCR fallback
                        use_ocr_fallback = pdf_confidence < 0.6
                        
                        all_text_lines.append({
                            "text": line_text.strip(),
                            "bbox": bbox,
                            "font_size": font_info.get('font_size', 12),
                            "font_info": font_info,
                            "content_type": content_type,
                            "pdf_confidence": pdf_confidence,
                            "use_ocr_fallback": use_ocr_fallback,
                            "order": block_order
                        })
                        block_order += 1
        
        # Detect and extract tables
        table_blocks, remaining_lines = self._detect_and_extract_tables(all_text_lines, page_number)
        content_blocks.extend(table_blocks)
        
        # Group related text blocks into proper paragraphs
        grouped_blocks = self._group_text_into_paragraphs(remaining_lines)
        
        # Add grouped content blocks
        for block_data in grouped_blocks:
            content_blocks.append(
                self._create_content_block(
                    block_type=block_data.get("content_type", "text"),
                    content=block_data["text"],
                    page_number=page_number,
                    order=block_data["order"],
                    position={
                        "x": block_data["bbox"][0],
                        "y": block_data["bbox"][1],
                        "width": block_data["bbox"][2] - block_data["bbox"][0],
                        "height": block_data["bbox"][3] - block_data["bbox"][1]
                    },
                    metadata={
                        "font_size": block_data["font_size"],
                        "pdf_confidence": block_data.get("pdf_confidence", 0.5),
                        "grouped": block_data.get("grouped", False)
                    }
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
            
            # Perform layout-aware OCR extraction
            text_blocks, avg_confidence = enhanced_ocr.extract_layout_aware_content(
                image=img,
                preprocessing_type=preprocessing_type
            )
            
            content_blocks = []
            block_order = start_order
            
            # Convert enhanced OCR results to content blocks
            for block_data in text_blocks:
                # Determine block type from content analysis
                block_type = self._determine_block_type(block_data)
                
                content_blocks.append(
                    self._create_content_block(
                        block_type=block_type,
                        content=block_data['text'],
                        page_number=page_number,
                        order=block_data.get('reading_order', block_order),
                        position={
                            "x": block_data['bbox']['x'],
                            "y": block_data['bbox']['y'], 
                            "width": block_data['bbox']['width'],
                            "height": block_data['bbox']['height']
                        },
                        metadata={
                            "ocr": True,
                            "enhanced_ocr": True,
                            "layout_aware": True,
                            "confidence": block_data['confidence'],
                            "word_count": block_data['word_count'],
                            "preprocessing_type": preprocessing_type,
                            "content_type": block_data.get('content_type', 'text'),
                            "column": block_data.get('column', 0),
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
                        block_type="text",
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
    
    def _determine_block_type(self, block_data: Dict[str, Any]) -> str:
        """Determine appropriate content block type from OCR data"""
        content_type = block_data.get('content_type', 'text')

        # Map layout analyzer types to our content block types
        type_mapping = {
            'text': 'text',
            'header': 'heading',
            'heading': 'heading',
            'caption': 'caption',
            'formula': 'formula',
            'image': 'image',
            'diagram': 'image',
            'chart': 'image',
            'table': 'table'
        }

        mapped = type_mapping.get(content_type)
        if mapped and mapped != 'text':
            return mapped

        # Heuristic heading detection for OCR text blocks lacking explicit label
        text = (block_data.get('text') or '').strip()
        if text:
            words = [w for w in re.split(r"\s+", text) if w]
            num_words = len(words)
            # Indicators: short lines, title-like casing, numbering prefixes
            is_short = num_words <= 12
            starts_with_number = bool(re.match(r"^(?:\d+\.|[A-Z]\. |(?:chapter|section|part)\b)", text.strip(), re.I))
            many_caps = (sum(1 for w in words if w.isupper() and len(w) > 2) / max(num_words, 1)) >= 0.4
            title_case_ratio = (sum(1 for w in words if (len(w) > 2 and w[0].isupper())) / max(num_words, 1)) >= 0.7
            ends_with_colon = text.endswith(":")

            if is_short and (starts_with_number or many_caps or title_case_ratio or ends_with_colon):
                return 'heading'

        return 'text'
    
    def _classify_from_pdf_structure(self, text: str, font_info: dict, 
                                   bbox: list, page: fitz.Page) -> tuple[str, float]:
        """Classify content type based on native PDF structure with confidence score"""
        
        # Get page dimensions for relative positioning
        page_rect = page.rect
        page_width = page_rect.width
        page_height = page_rect.height
        
        # Extract font characteristics
        font_size = font_info.get('font_size', 12)
        font_flags = font_info.get('font_flags', 0)
        font_family = font_info.get('font_family', '').lower()
        
        # Font flags: 2^4 = bold, 2^6 = italic
        is_bold = bool(font_flags & (1 << 4))
        is_italic = bool(font_flags & (1 << 6))
        
        # Position analysis
        x, y, x1, y1 = bbox
        relative_y = y / page_height
        text_width = x1 - x
        relative_width = text_width / page_width
        
        # Classification rules based on PDF structure with confidence scoring
        confidence = 0.5  # Default confidence for PDF structure
        
        # 1. Headers: Large font, bold, often at top of sections
        if (font_size > 14 or is_bold) and len(text.split()) <= 10:
            # Check if it looks like a header
            if any(pattern in text.lower() for pattern in 
                   ['chapter', 'section', 'introduction', 'conclusion', 'abstract']):
                return 'header', 0.9  # High confidence for explicit header patterns
            # Large, short, bold text is likely a header
            if font_size > 16 or (is_bold and font_size > 13):
                return 'header', 0.8  # Good confidence for font-based detection
        
        # 2. Captions: Often italic, start with Figure/Table/Chart
        caption_patterns = ['figure', 'table', 'chart', 'diagram', 'fig.', 'tab.']
        if any(text.lower().startswith(pattern) for pattern in caption_patterns):
            return 'caption', 0.95  # Very high confidence for explicit caption starts
        if is_italic and any(pattern in text.lower() for pattern in caption_patterns):
            return 'caption', 0.8  # Good confidence for italic + pattern
        
        # 3. Formulas: Mathematical symbols, special fonts
        math_symbols = ['∑', '∫', '∆', '≈', '≤', '≥', '±', '×', '÷', '=', '+', '-']
        
        if any(symbol in text for symbol in math_symbols):
            return 'formula', 0.85  # High confidence for math symbols
        if 'math' in font_family or 'symbol' in font_family:
            return 'formula', 0.9  # Very high confidence for math fonts
        
        # 4. Check if we have insufficient information for classification
        if not font_info or font_size <= 0:
            confidence = 0.3  # Low confidence when font info is missing
        
        # 5. Default to text for regular content
        return 'text', confidence
    
    def _group_text_into_paragraphs(self, text_lines: list) -> list:
        """Group related text lines into coherent paragraphs based on spatial relationships"""
        if not text_lines:
            return []
        
        grouped_blocks = []
        current_paragraph = None
        
        # Sort lines by vertical position (top to bottom)
        sorted_lines = sorted(text_lines, key=lambda x: x["bbox"][1])
        
        for line in sorted_lines:
            # Determine if this line should start a new paragraph
            should_start_new = self._should_start_new_paragraph(line, current_paragraph)
            
            if should_start_new or current_paragraph is None:
                # Save previous paragraph if exists
                if current_paragraph:
                    grouped_blocks.append(self._finalize_paragraph(current_paragraph))
                
                # Start new paragraph
                current_paragraph = {
                    "lines": [line],
                    "content_type": line["content_type"],
                    "bbox": line["bbox"][:],  # Copy bbox
                    "font_size": line.get("font_size", 12),
                    "order": line["order"]
                }
            else:
                # Add to current paragraph
                current_paragraph["lines"].append(line)
                # Expand bounding box
                self._expand_bbox(current_paragraph["bbox"], line["bbox"])
        
        # Don't forget the last paragraph
        if current_paragraph:
            grouped_blocks.append(self._finalize_paragraph(current_paragraph))
        
        return grouped_blocks
    
    def _should_start_new_paragraph(self, line: dict, current_paragraph: dict) -> bool:
        """Determine if a line should start a new paragraph"""
        if current_paragraph is None:
            return True
        
        # Different content types should be separate
        if line["content_type"] != current_paragraph["content_type"]:
            return True
        
        # Headers and captions are always separate
        if line["content_type"] in ["header", "caption", "formula"]:
            return True
        
        # Check vertical spacing for regular text
        if line["content_type"] == "text":
            last_line = current_paragraph["lines"][-1]
            vertical_gap = line["bbox"][1] - last_line["bbox"][3]  # Top of current - bottom of last
            
            # If there's a significant gap, start new paragraph
            line_height = last_line["bbox"][3] - last_line["bbox"][1]
            if vertical_gap > line_height * 1.5:  # More than 1.5x line height
                return True
        
        return False
    
    def _expand_bbox(self, current_bbox: list, new_bbox: list):
        """Expand current bounding box to include new bbox"""
        current_bbox[0] = min(current_bbox[0], new_bbox[0])  # min x
        current_bbox[1] = min(current_bbox[1], new_bbox[1])  # min y  
        current_bbox[2] = max(current_bbox[2], new_bbox[2])  # max x
        current_bbox[3] = max(current_bbox[3], new_bbox[3])  # max y
    
    def _finalize_paragraph(self, paragraph: dict) -> dict:
        """Convert paragraph data to final block format"""
        combined_text = " ".join(line["text"] for line in paragraph["lines"])
        
        return {
            "text": combined_text,
            "content_type": paragraph["content_type"],
            "bbox": paragraph["bbox"],
            "font_size": paragraph["font_size"],
            "order": paragraph["order"],
            "pdf_confidence": max(line.get("pdf_confidence", 0.5) for line in paragraph["lines"]),
            "grouped": len(paragraph["lines"]) > 1  # Mark if this was grouped from multiple lines
        }
    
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
