"""
PDF Extraction Service using PyMuPDF (fitz) and Tesseract OCR
Extracts text, images, and graphics while preserving document structure
"""
import fitz  # PyMuPDF
import pytesseract
from PIL import Image
import io
import base64
import re
from typing import List, Dict, Any, Tuple
import logging
from models import ContentBlock, PDFPage


# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


class PDFExtractionService:
    """Service for extracting content from PDF files"""
    
    def __init__(self):
        self.dpi = 300  # High DPI for better OCR quality
        
    def extract_pdf_content(self, pdf_bytes: bytes, filename: str) -> Tuple[List[PDFPage], int]:
        """
        Extract all content from PDF including text and images
        
        Args:
            pdf_bytes: PDF file content as bytes
            filename: Original filename
            
        Returns:
            Tuple of (list of PDFPage objects, total file size)
        """
        try:
            # Open PDF from bytes
            pdf_document = fitz.open(stream=pdf_bytes, filetype="pdf")
            total_pages = len(pdf_document)
            
            logger.info(f"Processing PDF: {filename} with {total_pages} pages")
            
            pages = []
            for page_num in range(total_pages):
                page = pdf_document[page_num]
                pdf_page = self._extract_page_content(page, page_num + 1)
                pages.append(pdf_page)
                
            pdf_document.close()
            
            return pages, len(pdf_bytes)
            
        except Exception as e:
            logger.error(f"Error extracting PDF content: {e}")
            raise Exception(f"Failed to extract PDF content: {str(e)}")
    
    def _extract_page_content(self, page: fitz.Page, page_number: int) -> PDFPage:
        """
        Extract content from a single PDF page
        
        Args:
            page: PyMuPDF page object
            page_number: Page number (1-indexed)
            
        Returns:
            PDFPage object with extracted content
        """
        content_blocks = []
        block_order = 0
        
        # First, try to extract text with positions using PyMuPDF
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
                ContentBlock(
                    type="paragraph",
                    content=line_data["text"],
                    page_number=page_number,
                    position={
                        "x": line_data["bbox"][0],
                        "y": line_data["bbox"][1],
                        "width": line_data["bbox"][2] - line_data["bbox"][0],
                        "height": line_data["bbox"][3] - line_data["bbox"][1]
                    },
                    order=line_data["order"],
                    metadata={"font_size": line_data["font_size"]},
                    is_editable=True
                )
            )
        
        # Process image blocks separately
        for block in text_blocks:
            if block.get("type") == 1:  # Image block
                bbox = block.get("bbox", [0, 0, 0, 0])
                
                # Extract image
                try:
                    image_data = self._extract_image_from_block(page, block)
                    if image_data:
                        content_blocks.append(
                            ContentBlock(
                                type="image",
                                content=image_data,
                                page_number=page_number,
                                position={
                                    "x": bbox[0],
                                    "y": bbox[1],
                                    "width": bbox[2] - bbox[0],
                                    "height": bbox[3] - bbox[1]
                                },
                                order=block_order,
                                metadata={"source": "pdf_embedded"},
                                is_editable=False
                            )
                        )
                        block_order += 1
                except Exception as e:
                    logger.warning(f"Failed to extract image from block: {e}")
        
        # If no text found, perform OCR on the entire page
        ocr_confidence = None
        if not has_text or len(content_blocks) == 0:
            logger.info(f"No text found on page {page_number}, performing OCR...")
            ocr_blocks, ocr_confidence = self._perform_ocr_on_page(page, page_number, block_order)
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
    
    def _extract_image_from_block(self, page: fitz.Page, block: Dict) -> str:
        """
        Extract image from a block and convert to base64
        
        Args:
            page: PyMuPDF page object
            block: Image block dictionary
            
        Returns:
            Base64 encoded image string
        """
        try:
            # Get image info
            image_list = page.get_images()
            if not image_list:
                return None
            
            # Get the first image (simplification - in production, match by bbox)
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
    
    def _perform_ocr_on_page(self, page: fitz.Page, page_number: int, 
                            start_order: int) -> Tuple[List[ContentBlock], float]:
        """
        Perform OCR on a page using Tesseract
        
        Args:
            page: PyMuPDF page object
            page_number: Page number
            start_order: Starting order number for blocks
            
        Returns:
            Tuple of (list of ContentBlock objects, average confidence)
        """
        try:
            # Render page to image at high DPI
            pix = page.get_pixmap(matrix=fitz.Matrix(self.dpi/72, self.dpi/72))
            img_bytes = pix.tobytes("png")
            img = Image.open(io.BytesIO(img_bytes))
            
            # Perform OCR with detailed data
            ocr_data = pytesseract.image_to_data(img, output_type=pytesseract.Output.DICT)
            
            content_blocks = []
            block_order = start_order
            confidences = []
            
            # Group text by lines
            current_line = None
            current_line_text = []
            current_line_bbox = None
            
            for i in range(len(ocr_data['text'])):
                text = ocr_data['text'][i].strip()
                conf = int(ocr_data['conf'][i])
                
                if text and conf > 30:  # Filter low confidence text
                    line_num = ocr_data['line_num'][i]
                    
                    if current_line != line_num:
                        # Save previous line
                        if current_line_text and current_line_bbox:
                            line_content = ' '.join(current_line_text)
                            content_blocks.append(
                                ContentBlock(
                                    type="paragraph",
                                    content=line_content,
                                    page_number=page_number,
                                    position=current_line_bbox,
                                    order=block_order,
                                    metadata={"ocr": True, "confidence": sum(confidences[-len(current_line_text):]) / len(current_line_text)},
                                    is_editable=True
                                )
                            )
                            block_order += 1
                        
                        # Start new line
                        current_line = line_num
                        current_line_text = [text]
                        current_line_bbox = {
                            "x": ocr_data['left'][i],
                            "y": ocr_data['top'][i],
                            "width": ocr_data['width'][i],
                            "height": ocr_data['height'][i]
                        }
                    else:
                        current_line_text.append(text)
                        # Expand bounding box
                        if current_line_bbox:
                            current_line_bbox['width'] = (ocr_data['left'][i] + ocr_data['width'][i]) - current_line_bbox['x']
                    
                    confidences.append(conf)
            
            # Save last line
            if current_line_text and current_line_bbox:
                line_content = ' '.join(current_line_text)
                content_blocks.append(
                    ContentBlock(
                        type="paragraph",
                        content=line_content,
                        page_number=page_number,
                        position=current_line_bbox,
                        order=block_order,
                        metadata={"ocr": True, "confidence": sum(confidences[-len(current_line_text):]) / len(current_line_text)},
                        is_editable=True
                    )
                )
            
            avg_confidence = sum(confidences) / len(confidences) if confidences else 0
            logger.info(f"OCR completed for page {page_number} with confidence: {avg_confidence:.2f}")
            
            return content_blocks, avg_confidence
            
        except Exception as e:
            logger.error(f"OCR failed for page {page_number}: {e}")
            return [], 0.0
    
    def _render_page_as_image(self, page: fitz.Page) -> str:
        """
        Render page as base64 encoded image
        
        Args:
            page: PyMuPDF page object
            
        Returns:
            Base64 encoded PNG image
        """
        try:
            # Render at medium DPI for display
            pix = page.get_pixmap(matrix=fitz.Matrix(150/72, 150/72))
            img_bytes = pix.tobytes("png")
            img_base64 = base64.b64encode(img_bytes).decode('utf-8')
            return f"data:image/png;base64,{img_base64}"
        except Exception as e:
            logger.warning(f"Failed to render page image: {e}")
            return None
    
    def _detect_and_extract_tables(self, text_lines: List[Dict], page_number: int) -> Tuple[List[ContentBlock], List[Dict]]:
        """
        Detect tables in text lines and extract them as structured data
        
        Args:
            text_lines: List of text line dictionaries with bbox and content
            page_number: Current page number
            
        Returns:
            Tuple of (table content blocks, remaining non-table lines)
        """
        if not text_lines:
            return [], []
        
        logger.info(f"Starting table detection for {len(text_lines)} lines")
        
        table_blocks = []
        remaining_lines = []
        i = 0
        
        while i < len(text_lines):
            current_text = text_lines[i]["text"]
            logger.debug(f"Processing line {i}: '{current_text}'")
            
            # Check if this line looks like it could be part of a table
            if self._could_be_table_content(current_text):
                logger.debug(f"Line {i} could be table content: '{current_text}'")
                
                # Try to group consecutive table-like lines
                table_group, group_end_idx = self._group_table_lines(text_lines, i, page_number)
                
                if table_group:
                    logger.info(f"Found table group from line {i} to {group_end_idx}")
                    table_blocks.append(table_group)
                    i = group_end_idx + 1
                    continue
            
            # First, try to detect structured lists that should be tables
            list_table, list_end_idx = self._extract_list_as_table(text_lines, i, page_number)
            
            if list_table:
                logger.info(f"Found list table from line {i} to {list_end_idx}")
                table_blocks.append(list_table)
                i = list_end_idx + 1
                continue
            
            # Then look for traditional table patterns
            table_data, table_end_idx = self._extract_table_at_position(text_lines, i, page_number)
            
            if table_data:
                logger.info(f"Found traditional table from line {i} to {table_end_idx}")
                # Found a table
                table_blocks.append(table_data)
                i = table_end_idx + 1
            else:
                # Not a table, add to remaining lines
                remaining_lines.append(text_lines[i])
                i += 1
        
        logger.info(f"Table detection complete: {len(table_blocks)} tables found")
        return table_blocks, remaining_lines
    
    def _extract_table_at_position(self, text_lines: List[Dict], start_idx: int, page_number: int) -> Tuple[ContentBlock, int]:
        """
        Try to extract a table starting at the given position
        
        Args:
            text_lines: List of all text lines
            start_idx: Starting index to check for table
            page_number: Current page number
            
        Returns:
            Tuple of (ContentBlock if table found, end index)
        """
        if start_idx >= len(text_lines):
            return None, start_idx
        
        # Look ahead to find potential table rows
        potential_rows = []
        current_idx = start_idx
        
        # First, check if we have a clear table header pattern
        if current_idx < len(text_lines):
            first_line = text_lines[current_idx]["text"]
            if self._looks_like_table_header(first_line):
                potential_rows.append({
                    "text": first_line,
                    "bbox": text_lines[current_idx]["bbox"],
                    "order": text_lines[current_idx]["order"]
                })
                current_idx += 1
        
        # Check for table indicators (multiple columns, separators, etc.)
        while current_idx < len(text_lines):
            line_text = text_lines[current_idx]["text"]
            
            # Table detection heuristics
            has_multiple_columns = self._has_multiple_columns(line_text)
            has_separators = self._has_table_separators(line_text)
            is_aligned = current_idx > start_idx and self._is_aligned_with_previous(text_lines, current_idx, potential_rows)
            is_short_line = len(line_text.strip()) < 50  # Short lines might be table data
            
            # More lenient detection for potential table content
            if (has_multiple_columns or has_separators or is_aligned or 
                (len(potential_rows) > 0 and is_short_line and not self._looks_like_paragraph(line_text))):
                
                potential_rows.append({
                    "text": line_text,
                    "bbox": text_lines[current_idx]["bbox"],
                    "order": text_lines[current_idx]["order"]
                })
                current_idx += 1
                
                # Stop if we hit a clear non-table line after having some rows
                if len(potential_rows) >= 3 and current_idx < len(text_lines):
                    next_line = text_lines[current_idx]["text"]
                    if (self._looks_like_paragraph(next_line) and 
                        not self._has_multiple_columns(next_line) and 
                        not self._has_table_separators(next_line) and 
                        not self._is_aligned_with_previous(text_lines, current_idx, potential_rows)):
                        break
            else:
                # If we have some rows already, check if this might still be part of the table
                if len(potential_rows) > 0 and not self._looks_like_paragraph(line_text):
                    potential_rows.append({
                        "text": line_text,
                        "bbox": text_lines[current_idx]["bbox"],
                        "order": text_lines[current_idx]["order"]
                    })
                    current_idx += 1
                else:
                    break
        
        # Need at least 2 rows to consider it a table
        if len(potential_rows) >= 2:
            # Convert to structured table data
            table_html = self._convert_to_table_html(potential_rows)
            
            if table_html:  # Only create table if HTML was generated
                # Calculate bounding box for entire table
                min_x = min(row["bbox"][0] for row in potential_rows)
                min_y = min(row["bbox"][1] for row in potential_rows)
                max_x = max(row["bbox"][2] for row in potential_rows)
                max_y = max(row["bbox"][3] for row in potential_rows)
                
                table_block = ContentBlock(
                    type="table",
                    content=table_html,
                    page_number=page_number,
                    position={
                        "x": min_x,
                        "y": min_y,
                        "width": max_x - min_x,
                        "height": max_y - min_y
                    },
                    order=potential_rows[0]["order"],
                    metadata={
                        "rows": len(potential_rows),
                        "table_type": "detected"
                    },
                    is_editable=True
                )
                
                return table_block, current_idx - 1
        
        return None, start_idx
    
    def _has_multiple_columns(self, text: str) -> bool:
        """
        Check if text appears to have multiple columns (tabs, multiple spaces, etc.)
        """
        # Check for tab characters
        if '\t' in text:
            return True
        
        # Check for multiple consecutive spaces (likely column separators)
        if re.search(r'\s{3,}', text):
            return True
        
        # Check for pipe separators
        if '|' in text and text.count('|') >= 2:
            return True
        
        # Check for common table patterns (3+ words with spacing)
        if re.search(r'\w+\s{2,}\w+\s{2,}\w+', text):
            return True
        
        # Check for structured data patterns (codes, names, etc.)
        # Pattern like "HQ-01    Thejas    1st BCA B    -"
        if re.search(r'[A-Z]{2,}-?\d+\s+\w+', text):
            return True
        
        # Pattern for academic data (USN codes, class names)
        if re.search(r'(BCA|BSc|BCP|NNS\d+)', text):
            return True
        
        # Check if text has multiple distinct parts separated by spaces
        parts = text.split()
        if len(parts) >= 3:
            # Check if parts look like different types of data
            has_code = any(re.match(r'[A-Z]{2,}-?\d+', part) for part in parts)
            has_name = any(part.isalpha() and len(part) > 2 for part in parts)
            has_number = any(re.search(r'\d', part) for part in parts)
            
            if sum([has_code, has_name, has_number]) >= 2:
                return True
        
        return False
    
    def _has_table_separators(self, text: str) -> bool:
        """
        Check if text contains table separator patterns
        """
        # Horizontal line patterns
        if re.match(r'^[-=_+\s|]+$', text.strip()):
            return True
        
        # Border patterns
        if re.match(r'^[+|\-\s]+$', text.strip()) and len(text.strip()) > 5:
            return True
        
        return False
    
    def _is_aligned_with_previous(self, text_lines: List[Dict], current_idx: int, previous_rows: List[Dict]) -> bool:
        """
        Check if current line is aligned with previous table rows
        """
        if not previous_rows or current_idx >= len(text_lines):
            return False
        
        current_bbox = text_lines[current_idx]["bbox"]
        
        # Check if x-position is similar to previous rows
        for prev_row in previous_rows[-2:]:  # Check last 2 rows
            prev_bbox = prev_row["bbox"]
            if abs(current_bbox[0] - prev_bbox[0]) < 20:  # Within 20 points
                return True
        
        return False
    
    def _convert_to_table_html(self, rows: List[Dict]) -> str:
        """
        Convert detected table rows to HTML table format

        Args:
            rows: List of row dictionaries
            
        Returns:
            HTML table string
        """
        if not rows:
            return ""
        
        html_rows = []
        max_columns = 0
        
        # First pass: determine structure and max columns
        processed_rows = []
        header_found = False
        
        for i, row in enumerate(rows):
            text = row["text"].strip()
            
            # Skip empty or separator rows
            if not text or self._has_table_separators(text):
                continue
            
            # Split into columns
            columns = self._split_into_columns(text)
            
            # Skip rows that don't split into multiple columns unless it's clearly table data
            if len(columns) <= 1:
                # Only include single-column rows if they contain structured data
                if not (self._looks_like_structured_row(text) or self._looks_like_table_header(text)):
                    continue
                columns = [text]  # Keep as single column
            
            # Determine if this is a header row
            is_header = (not header_found and 
                        (self._looks_like_table_header(text) or 
                         (i == 0 and len(columns) >= 3)))  # First row with multiple columns
            
            if is_header:
                header_found = True
            
            if columns and any(col.strip() for col in columns):
                processed_rows.append({
                    'columns': columns,
                    'is_header': is_header,
                    'original_text': text
                })
                max_columns = max(max_columns, len(columns))
        
        # If we don't have at least 2 rows or reasonable column structure, don't create table
        if len(processed_rows) < 2 or max_columns < 2:
            return ""
        
        # Ensure we have a consistent number of columns
        # If max_columns is 3 but we expect 4 (Team Code, Team Member, Class, USN), adjust
        if max_columns == 3 and any('team' in row['original_text'].lower() for row in processed_rows[:2]):
            max_columns = 4
        
        # Second pass: create HTML with proper structure
        for i, row_data in enumerate(processed_rows):
            columns = row_data['columns'][:]  # Copy to avoid modifying original
            is_header = row_data['is_header']
            
            # Handle the case where team code might be missing (merged cells)
            if not is_header and len(columns) < max_columns:
                # If this looks like a continuation row (no team code), add empty first column
                if not re.match(r'^[A-Z]{2,}-?\d+', columns[0]):
                    columns.insert(0, "")  # Empty team code column
            
            # Pad columns to match max_columns
            while len(columns) < max_columns:
                columns.append("")
            
            # Truncate if too many columns
            columns = columns[:max_columns]
            
            tag = "th" if is_header else "td"
            row_html = "<tr>" + "".join([f"<{tag}>{col.strip()}</{tag}>" for col in columns]) + "</tr>"
            html_rows.append(row_html)
        
        if html_rows:
            return f"<table>{''.join(html_rows)}</table>"
        
        return ""
    
    def _split_into_columns(self, text: str) -> List[str]:
        """
        Split text into columns based on separators
        
        Args:
            text: Row text to split
            
        Returns:
            List of column strings
        """
        # Try different splitting strategies
        
        # 1. Split by tabs
        if '\t' in text:
            return [col.strip() for col in text.split('\t')]
        
        # 2. Split by pipe characters
        if '|' in text:
            columns = [col.strip() for col in text.split('|')]
            # Remove empty columns at start/end
            while columns and not columns[0]:
                columns.pop(0)
            while columns and not columns[-1]:
                columns.pop()
            if len(columns) >= 2:
                return columns
        
        # 3. Smart splitting for structured data
        # Handle patterns like "HQ-01    Thejas    1st BCA B    NNS24BC042"
        if self._looks_like_structured_row(text):
            return self._smart_split_structured_row(text)
        
        # 4. Split by multiple spaces (3 or more)
        columns = re.split(r'\s{3,}', text.strip())
        if len(columns) >= 2:
            return [col.strip() for col in columns]
        
        # 5. Split by 2+ spaces as fallback
        columns = re.split(r'\s{2,}', text.strip())
        if len(columns) >= 2:
            return [col.strip() for col in columns]
        
        # If no clear columns, return as single column
        return [text.strip()] if text.strip() else []
    
    def _looks_like_structured_row(self, text: str) -> bool:
        """Check if text looks like a structured table row"""
        # Look for patterns that indicate structured data
        patterns = [
            r'[A-Z]{2,}-?\d+',  # Team codes like HQ-01
            r'NNS\d+[A-Z]+\d+',  # USN codes like NNS24BC042
            r'\d+(st|nd|rd|th)\s+[A-Z]+',  # Class codes like 1st BCA B
            r'[A-Z]{2,}\d+[A-Z]+\d+',  # General USN pattern
            r'BCA|BSc|BCP|MCA|MBA',  # Course codes
        ]
        
        for pattern in patterns:
            if re.search(pattern, text):
                logger.debug(f"Found structured pattern '{pattern}' in text: '{text}'")
                return True
        
        # Also check if it looks like a name (common in participant lists)
        if re.match(r'^[A-Z][a-z]+(\s+[A-Z][a-z]+)*$', text.strip()):
            logger.debug(f"Found name pattern in text: '{text}'")
            return True
            
        return False
    
    def _smart_split_structured_row(self, text: str) -> List[str]:
        """Smart splitting for structured table rows"""
        columns = []
        remaining_text = text.strip()
        
        # Extract team code (HQ-XX pattern)
        team_code_match = re.match(r'^([A-Z]{2,}-?\d+)\s+', remaining_text)
        if team_code_match:
            columns.append(team_code_match.group(1))
            remaining_text = remaining_text[team_code_match.end():].strip()
        
        # Extract USN code from the end (NNS pattern)
        usn_match = re.search(r'\s+(NNS\d+[A-Z]+\d+|-)$', remaining_text)
        usn = ""
        if usn_match:
            usn = usn_match.group(1)
            remaining_text = remaining_text[:usn_match.start()].strip()
        
        # Extract class info (contains numbers and letters)
        class_match = re.search(r'\s+(\d+(st|nd|rd|th)\s+[A-Z]+(\s+[A-Z])?(\s+\([^)]+\))?)$', remaining_text)
        class_info = ""
        if class_match:
            class_info = class_match.group(1)
            remaining_text = remaining_text[:class_match.start()].strip()
        
        # What's left should be the name
        name = remaining_text.strip()
        
        # Add columns in order
        if name:
            columns.append(name)
        if class_info:
            columns.append(class_info)
        if usn:
            columns.append(usn)
        
        # If we couldn't parse it properly, fall back to space splitting
        if len(columns) < 2:
            return re.split(r'\s{2,}', text.strip())
        
        return columns
    
    def _looks_like_table_header(self, text: str) -> bool:
        """
        Check if text looks like a table header
        
        Args:
            text: Text to check
            
        Returns:
            True if text appears to be a table header
        """
        # Common table header patterns
        header_keywords = [
            'team', 'code', 'member', 'class', 'usn', 'name', 'id', 'number', 
            'title', 'description', 'participant', 'student', 'roll', 'registration'
        ]
        text_lower = text.lower()
        
        # Check if contains common header words
        for keyword in header_keywords:
            if keyword in text_lower:
                return True
        
        # Check for specific header patterns from your example
        if re.search(r'team\s+(code|member)', text_lower):
            return True
        
        # Check if it contains multiple header-like words
        header_words = sum(1 for keyword in header_keywords if keyword in text_lower)
        if header_words >= 2:
            return True
        
        # Check if it's a short line that could be a header
        if len(text.strip()) < 50 and not self._looks_like_paragraph(text):
            # Additional check: contains capital letters (typical for headers)
            if re.search(r'[A-Z]', text) and not re.search(r'[a-z]{10,}', text):
                return True
        
        return False
    
    def _looks_like_paragraph(self, text: str) -> bool:
        """
        Check if text looks like a regular paragraph (not table data)
        
        Args:
            text: Text to check
            
        Returns:
            True if text appears to be a paragraph
        """
        text = text.strip()
        
        # Long sentences are likely paragraphs
        if len(text) > 100:
            return True
        
        # Contains common sentence patterns
        if any(pattern in text.lower() for pattern in [
            'the ', 'and ', 'that ', 'this ', 'with ', 'from ', 'they ', 'have ', 'will ', 'been ',
            'their ', 'would ', 'there ', 'could ', 'other ', 'after ', 'first ', 'well ', 'way '
        ]):
            return True
        
        # Ends with sentence punctuation
        if text.endswith(('.', '!', '?', ':')):
            return True
        
        return False
    
    def _extract_list_as_table(self, text_lines: List[Dict], start_idx: int, page_number: int) -> Tuple[ContentBlock, int]:
        """
        Extract structured lists that should be displayed as tables
        
        Args:
            text_lines: List of all text lines
            start_idx: Starting index to check
            page_number: Current page number
            
        Returns:
            Tuple of (ContentBlock if list table found, end index)
        """
        if start_idx >= len(text_lines):
            return None, start_idx
        
        # Look for patterns like:
        # "HackQuest Participants List" (title)
        # "Team" (header)
        # "Code" (data)
        # "Team Member" (header)
        # "Thejas" (data)
        # etc.
        
        potential_rows = []
        current_idx = start_idx
        
        # Check if we start with a title line
        if current_idx < len(text_lines):
            first_line = text_lines[current_idx]["text"].strip()
            if self._looks_like_list_title(first_line):
                current_idx += 1  # Skip title
        
        # Collect potential table rows
        while current_idx < len(text_lines):
            line_text = text_lines[current_idx]["text"].strip()
            
            # Stop if we hit a clear paragraph or empty line
            if not line_text or self._looks_like_paragraph(line_text):
                break
            
            # Stop if line is too long (likely not table data)
            if len(line_text) > 80:
                break
            
            potential_rows.append({
                "text": line_text,
                "bbox": text_lines[current_idx]["bbox"],
                "order": text_lines[current_idx]["order"]
            })
            current_idx += 1
            
            # Don't collect too many rows for a simple list
            if len(potential_rows) > 20:
                break
        
        # Check if this looks like a structured list that should be a table
        if len(potential_rows) >= 4 and self._looks_like_structured_list(potential_rows):
            # Convert to two-column table format
            table_html = self._convert_list_to_table_html(potential_rows)
            
            if table_html:
                # Calculate bounding box
                min_x = min(row["bbox"][0] for row in potential_rows)
                min_y = min(row["bbox"][1] for row in potential_rows)
                max_x = max(row["bbox"][2] for row in potential_rows)
                max_y = max(row["bbox"][3] for row in potential_rows)
                
                table_block = ContentBlock(
                    type="table",
                    content=table_html,
                    page_number=page_number,
                    position={
                        "x": min_x,
                        "y": min_y,
                        "width": max_x - min_x,
                        "height": max_y - min_y
                    },
                    order=potential_rows[0]["order"],
                    metadata={
                        "rows": len(potential_rows) // 2,  # Approximate row count
                        "table_type": "list_converted"
                    },
                    is_editable=True
                )
                
                return table_block, current_idx - 1
        
        return None, start_idx
    
    def _looks_like_list_title(self, text: str) -> bool:
        """Check if text looks like a list title"""
        title_keywords = ['list', 'participants', 'members', 'roster', 'directory', 'index']
        text_lower = text.lower()
        return any(keyword in text_lower for keyword in title_keywords)
    
    def _looks_like_structured_list(self, rows: List[Dict]) -> bool:
        """Check if rows look like a structured list that should be a table"""
        if len(rows) < 4:
            return False
        
        # Check for alternating pattern of labels and values
        short_lines = 0
        for row in rows:
            text = row["text"].strip()
            if len(text) < 30:  # Short lines are likely labels or simple values
                short_lines += 1
        
        # If most lines are short, it's likely a structured list
        return short_lines >= len(rows) * 0.7
    
    def _convert_list_to_table_html(self, rows: List[Dict]) -> str:
        """Convert a structured list to HTML table format"""
        if len(rows) < 2:
            return ""
        
        html_rows = []
        
        # Group items in pairs (label, value)
        for i in range(0, len(rows), 2):
            if i + 1 < len(rows):
                label = rows[i]["text"].strip()
                value = rows[i + 1]["text"].strip()
                
                # Create table row with label and value
                html_rows.append(f"<tr><td><strong>{label}</strong></td><td>{value}</td></tr>")
            else:
                # Odd number of items, add single column
                label = rows[i]["text"].strip()
                html_rows.append(f"<tr><td colspan=\"2\"><strong>{label}</strong></td></tr>")
        
        if html_rows:
            return f"<table>{''.join(html_rows)}</table>"
        
        return ""
    
    def _could_be_table_content(self, text: str) -> bool:
        """Check if a line could be part of table content"""
        text = text.strip()
        
        # Skip empty lines
        if not text:
            return False
        
        # Check for table-like patterns
        if (self._looks_like_structured_row(text) or 
            self._looks_like_table_header(text) or 
            self._has_multiple_columns(text)):
            return True
        
        # Check if it's a short line that could be table data
        if len(text) < 50 and not self._looks_like_paragraph(text):
            return True
        
        return False
    
    def _group_table_lines(self, text_lines: List[Dict], start_idx: int, page_number: int) -> Tuple[ContentBlock, int]:
        """Group consecutive lines that appear to be table content"""
        if start_idx >= len(text_lines):
            return None, start_idx
        
        potential_table_lines = []
        current_idx = start_idx
        
        # Look for a sequence of lines that could be table content
        while current_idx < len(text_lines):
            line_text = text_lines[current_idx]["text"].strip()
            
            if not line_text:
                current_idx += 1
                continue
            
            if self._could_be_table_content(line_text):
                potential_table_lines.append({
                    "text": line_text,
                    "bbox": text_lines[current_idx]["bbox"],
                    "order": text_lines[current_idx]["order"]
                })
                current_idx += 1
            else:
                # Hit a non-table line, stop grouping
                break
            
            # Don't group too many lines
            if len(potential_table_lines) > 50:
                break
        
        # Check if we have enough lines to form a table
        if len(potential_table_lines) >= 3:
            # Try to convert this group to a table
            table_html = self._convert_grouped_lines_to_table(potential_table_lines)
            
            if table_html:
                # Calculate bounding box
                min_x = min(row["bbox"][0] for row in potential_table_lines)
                min_y = min(row["bbox"][1] for row in potential_table_lines)
                max_x = max(row["bbox"][2] for row in potential_table_lines)
                max_y = max(row["bbox"][3] for row in potential_table_lines)
                
                table_block = ContentBlock(
                    type="table",
                    content=table_html,
                    page_number=page_number,
                    position={
                        "x": min_x,
                        "y": min_y,
                        "width": max_x - min_x,
                        "height": max_y - min_y
                    },
                    order=potential_table_lines[0]["order"],
                    metadata={
                        "rows": len(potential_table_lines),
                        "table_type": "grouped_lines"
                    },
                    is_editable=True
                )
                
                logger.info(f"Created table from {len(potential_table_lines)} grouped lines")
                return table_block, current_idx - 1
        
        return None, start_idx
    
    def _convert_grouped_lines_to_table(self, lines: List[Dict]) -> str:
        """Convert a group of lines to table HTML"""
        if len(lines) < 3:
            return ""
        
        # Check if we have a clear header pattern
        header_idx = -1
        for i, line in enumerate(lines):
            if self._looks_like_table_header(line["text"]):
                header_idx = i
                break
        
        # If no clear header, assume first line is header if it looks different
        if header_idx == -1 and len(lines) > 1:
            first_line = lines[0]["text"]
            if (len(first_line) > 20 and 
                any(keyword in first_line.lower() for keyword in ['team', 'code', 'member', 'class', 'usn'])):
                header_idx = 0
        
        html_rows = []
        
        # Process each line
        for i, line in enumerate(lines):
            text = line["text"].strip()
            
            # Skip empty lines
            if not text:
                continue
            
            # Determine if this is a header
            is_header = (i == header_idx)
            
            # Try to split into columns
            columns = self._split_into_columns(text)
            
            # If we can't split into multiple columns, treat as single column
            if len(columns) <= 1:
                columns = [text]
            
            # Create table row
            tag = "th" if is_header else "td"
            
            # For single column data, check if it should be split differently
            if len(columns) == 1 and not is_header:
                # Try to detect if this is actually multi-column data
                if self._looks_like_structured_row(text):
                    # Force split this structured row
                    columns = self._smart_split_structured_row(text)
            
            row_html = "<tr>" + "".join([f"<{tag}>{col.strip()}</{tag}>" for col in columns]) + "</tr>"
            html_rows.append(row_html)
        
        if len(html_rows) >= 2:  # Need at least header + 1 data row
            return f"<table>{''.join(html_rows)}</table>"
        
        return ""
    
    def _rebuild_table_structures(self, content_blocks: List[ContentBlock], page_number: int) -> List[ContentBlock]:
        """
        Post-process content blocks to rebuild table structures from paragraphs
        
        Args:
            content_blocks: List of content blocks (mostly paragraphs)
            page_number: Current page number
            
        Returns:
            List of content blocks with tables reconstructed
        """
        if not content_blocks:
            return content_blocks
        
        # Only process paragraph blocks for table reconstruction
        paragraph_blocks = [block for block in content_blocks if block.type == "paragraph"]
        other_blocks = [block for block in content_blocks if block.type != "paragraph"]
        
        if len(paragraph_blocks) < 3:  # Need at least 3 paragraphs to form a table
            return content_blocks
        
        logger.info(f"Rebuilding table structures from {len(paragraph_blocks)} paragraph blocks")
        
        rebuilt_blocks = []
        i = 0
        
        while i < len(paragraph_blocks):
            # Try to detect if current position starts a table
            table_block, end_idx = self._detect_table_from_paragraphs(paragraph_blocks, i, page_number)
            
            if table_block:
                logger.info(f"Rebuilt table from paragraphs {i} to {end_idx}")
                rebuilt_blocks.append(table_block)
                i = end_idx + 1
            else:
                # Not a table, keep as paragraph
                rebuilt_blocks.append(paragraph_blocks[i])
                i += 1
        
        # Combine with other blocks and sort by order
        all_blocks = rebuilt_blocks + other_blocks
        all_blocks.sort(key=lambda x: x.order)
        
        logger.info(f"Table reconstruction complete: {len(all_blocks)} total blocks")
        return all_blocks
    
    def _detect_table_from_paragraphs(self, paragraphs: List[ContentBlock], start_idx: int, page_number: int) -> Tuple[ContentBlock, int]:
        """
        Detect if a sequence of paragraphs forms a table structure
        
        Args:
            paragraphs: List of paragraph content blocks
            start_idx: Starting index to check
            page_number: Current page number
            
        Returns:
            Tuple of (table ContentBlock if found, end index)
        """
        if start_idx >= len(paragraphs):
            return None, start_idx
        
        # Look for table indicators in the sequence
        potential_table_paragraphs = []
        current_idx = start_idx
        
        # Check if we start with a title or header
        first_para = paragraphs[start_idx]
        if self._looks_like_table_title_or_header(first_para.content):
            potential_table_paragraphs.append(first_para)
            current_idx += 1
        
        # Collect consecutive paragraphs that could be table content
        table_content_count = 0
        while current_idx < len(paragraphs):
            para = paragraphs[current_idx]
            
            # Check if this paragraph could be table content
            if self._could_be_table_content(para.content):
                potential_table_paragraphs.append(para)
                table_content_count += 1
                current_idx += 1
                
                # Don't collect too many paragraphs
                if len(potential_table_paragraphs) > 30:
                    break
            else:
                # Hit a non-table paragraph
                break
        
        # Analyze if this sequence forms a valid table
        if self._is_valid_table_sequence(potential_table_paragraphs):
            # Convert to table HTML
            table_html = self._convert_paragraphs_to_table(potential_table_paragraphs)
            
            if table_html:
                # Calculate combined bounding box
                min_x = min(p.position["x"] for p in potential_table_paragraphs)
                min_y = min(p.position["y"] for p in potential_table_paragraphs)
                max_x = max(p.position["x"] + p.position["width"] for p in potential_table_paragraphs)
                max_y = max(p.position["y"] + p.position["height"] for p in potential_table_paragraphs)
                
                table_block = ContentBlock(
                    type="table",
                    content=table_html,
                    page_number=page_number,
                    position={
                        "x": min_x,
                        "y": min_y,
                        "width": max_x - min_x,
                        "height": max_y - min_y
                    },
                    order=potential_table_paragraphs[0].order,
                    metadata={
                        "rows": table_content_count,
                        "table_type": "reconstructed",
                        "source_paragraphs": len(potential_table_paragraphs)
                    },
                    is_editable=True
                )
                
                return table_block, current_idx - 1
        
        return None, start_idx
    
    def _looks_like_table_title_or_header(self, text: str) -> bool:
        """Check if text looks like a table title or header"""
        # Check for title patterns
        if self._looks_like_list_title(text):
            return True
        
        # Check for header patterns
        if self._looks_like_table_header(text):
            return True
        
        # Check for multi-column header patterns
        if self._has_multiple_columns(text):
            return True
        
        return False
    
    def _is_valid_table_sequence(self, paragraphs: List[ContentBlock]) -> bool:
        """
        Determine if a sequence of paragraphs represents a valid table
        
        Args:
            paragraphs: List of paragraph blocks
            
        Returns:
            True if this looks like a valid table sequence
        """
        if len(paragraphs) < 3:
            return False
        
        # Count different types of content
        header_count = 0
        structured_data_count = 0
        short_content_count = 0
        
        for para in paragraphs:
            content = para.content.strip()
            
            if self._looks_like_table_header(content):
                header_count += 1
            elif self._looks_like_structured_row(content):
                structured_data_count += 1
            elif len(content) < 50 and not self._looks_like_paragraph(content):
                short_content_count += 1
        
        # Heuristics for valid table:
        # 1. Has at least one header-like element
        # 2. Has multiple structured data elements OR short content elements
        # 3. Most content is not paragraph-like
        
        has_header = header_count > 0
        has_structured_content = (structured_data_count + short_content_count) >= 3
        non_paragraph_ratio = (header_count + structured_data_count + short_content_count) / len(paragraphs)
        
        # Additional check: look for patterns in positioning (aligned content)
        has_alignment = self._check_paragraph_alignment(paragraphs)
        
        # Check for academic/participant data patterns
        has_academic_patterns = any(
            re.search(r'(HQ-\d+|NNS\d+|BCA|BSc|team|member|class|usn)', para.content, re.IGNORECASE)
            for para in paragraphs
        )
        
        logger.debug(f"Table validation: header={has_header}, structured={has_structured_content}, "
                    f"non_para_ratio={non_paragraph_ratio:.2f}, aligned={has_alignment}, "
                    f"academic={has_academic_patterns}")
        
        # More lenient criteria for academic/participant data
        if has_academic_patterns:
            return (has_header or has_structured_content) and non_paragraph_ratio > 0.6
        
        # Standard criteria
        return has_header and has_structured_content and non_paragraph_ratio > 0.7
    
    def _check_paragraph_alignment(self, paragraphs: List[ContentBlock]) -> bool:
        """Check if paragraphs show alignment patterns typical of tables"""
        if len(paragraphs) < 3:
            return False
        
        # Check if multiple paragraphs start at similar x positions
        x_positions = [para.position["x"] for para in paragraphs]
        
        # Group by similar x positions (within 10 points)
        position_groups = {}
        for x in x_positions:
            found_group = False
            for group_x in position_groups:
                if abs(x - group_x) < 10:
                    position_groups[group_x] += 1
                    found_group = True
                    break
            if not found_group:
                position_groups[x] = 1
        
        # If we have 2+ groups with multiple items each, it suggests column alignment
        multi_item_groups = sum(1 for count in position_groups.values() if count >= 2)
        return multi_item_groups >= 2
    
    def _convert_paragraphs_to_table(self, paragraphs: List[ContentBlock]) -> str:
        """
        Convert a sequence of paragraphs to HTML table format
        
        Args:
            paragraphs: List of paragraph blocks that form a table
            
        Returns:
            HTML table string
        """
        if not paragraphs:
            return ""
        
        # Convert paragraphs to the format expected by existing table conversion
        rows_data = []
        for para in paragraphs:
            rows_data.append({
                "text": para.content,
                "bbox": [
                    para.position["x"],
                    para.position["y"],
                    para.position["x"] + para.position["width"],
                    para.position["y"] + para.position["height"]
                ],
                "order": para.order
            })
        
        # Use existing table conversion logic
        return self._convert_to_table_html(rows_data)


# Global instance
pdf_extraction_service = PDFExtractionService()

