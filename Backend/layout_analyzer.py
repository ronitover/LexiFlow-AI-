"""
Enhanced Layout Analysis System
Intelligent document layout analysis for better OCR reconstruction
"""
import cv2
import numpy as np
import re
from typing import List, Dict, Any, Tuple, Optional
import logging
from PIL import Image
from dataclasses import dataclass
from enum import Enum

logger = logging.getLogger(__name__)

try:
    from diagram_analyzer import diagram_analyzer, DiagramType
    DIAGRAM_ANALYZER_AVAILABLE = True
except ImportError:
    DIAGRAM_ANALYZER_AVAILABLE = False
    logger.warning("Diagram analyzer not available - diagram analysis will be limited")

class ContentType(Enum):
    """Types of content detected in documents"""
    TEXT = "text"
    IMAGE = "image" 
    TABLE = "table"
    DIAGRAM = "diagram"
    FORMULA = "formula"
    CHART = "chart"
    CAPTION = "caption"
    HEADER = "header"
    FOOTER = "footer"

@dataclass
class LayoutRegion:
    """Represents a region in the document layout"""
    bbox: Tuple[float, float, float, float]  # x, y, width, height
    content_type: ContentType
    confidence: float
    text: Optional[str] = None
    metadata: Optional[Dict[str, Any]] = None
    reading_order: int = 0
    column: int = 0
    associated_regions: List[int] = None  # IDs of related regions

class LayoutAnalyzer:
    """Advanced layout analysis for document understanding"""
    
    def __init__(self):
        self.min_text_height = 10
        self.min_text_width = 20
        self.image_threshold = 0.3  # Minimum ratio for image classification
        self.table_threshold = 0.7  # Confidence threshold for table detection
        
    def analyze_layout(self, image: Image.Image, ocr_results: List[Dict]) -> List[LayoutRegion]:
        """
        Analyze document layout and categorize regions
        
        Args:
            image: PIL Image of the document page
            ocr_results: OCR results with bounding boxes and text
            
        Returns:
            List of LayoutRegion objects with enhanced metadata
        """
        try:
            # Convert to OpenCV format
            cv_image = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)
            gray = cv2.cvtColor(cv_image, cv2.COLOR_BGR2GRAY)
            
            # Detect different content types
            regions = []
            
            # 1. Process OCR text regions
            text_regions = self._process_text_regions(ocr_results)
            regions.extend(text_regions)
            
            # 2. Detect image regions
            image_regions = self._detect_image_regions(gray, text_regions)
            regions.extend(image_regions)
            
            # 3. Detect table regions
            table_regions = self._detect_table_regions(gray, text_regions)
            regions.extend(table_regions)
            
            # 4. Detect diagrams and charts
            diagram_regions = self._detect_diagram_regions(gray, text_regions + image_regions)
            regions.extend(diagram_regions)
            
            # 5. Analyze spatial relationships
            self._analyze_spatial_relationships(regions)
            
            # 6. Determine reading order
            self._determine_reading_order(regions, image.size)
            
            return regions
            
        except Exception as e:
            logger.error(f"Layout analysis failed: {e}")
            return self._fallback_simple_layout(ocr_results)
    
    def _process_text_regions(self, ocr_results: List[Dict]) -> List[LayoutRegion]:
        """Process OCR results into text regions with enhanced classification"""
        regions = []
        
        for idx, result in enumerate(ocr_results):
            if not result.get('text') or not result.get('bbox'):
                continue
                
            bbox = result['bbox']
            text = result['text'].strip()
            confidence = result.get('confidence', 0.8)
            
            # Classify text type based on content and position
            content_type = self._classify_text_content(text, bbox)
            
            region = LayoutRegion(
                bbox=(bbox['x'], bbox['y'], bbox['width'], bbox['height']),
                content_type=content_type,
                confidence=confidence,
                text=text,
                metadata={
                    'word_count': len(text.split()),
                    'font_size_estimate': self._estimate_font_size(bbox),
                    'is_bold': self._detect_bold_text(text),
                    'original_ocr_idx': idx
                }
            )
            
            regions.append(region)
            
        return regions
    
    def _detect_image_regions(self, gray_image: np.ndarray, text_regions: List[LayoutRegion]) -> List[LayoutRegion]:
        """Detect image regions using computer vision techniques"""
        regions = []
        
        try:
            # Create mask excluding text regions
            mask = np.ones(gray_image.shape[:2], dtype=np.uint8) * 255
            
            for text_region in text_regions:
                x, y, w, h = text_region.bbox
                x, y, w, h = int(x), int(y), int(w), int(h)
                # Expand slightly to avoid edge artifacts
                margin = 5
                x = max(0, x - margin)
                y = max(0, y - margin)
                w = min(mask.shape[1] - x, w + 2 * margin)
                h = min(mask.shape[0] - y, h + 2 * margin)
                mask[y:y+h, x:x+w] = 0
            
            # Apply mask to image
            masked_image = cv2.bitwise_and(gray_image, mask)
            
            # Detect image regions using edge detection and contour analysis
            edges = cv2.Canny(masked_image, 50, 150)
            
            # Morphological operations to connect nearby edges
            kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (5, 5))
            closed = cv2.morphologyEx(edges, cv2.MORPH_CLOSE, kernel)
            
            # Find contours
            contours, _ = cv2.findContours(closed, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            
            for contour in contours:
                # Filter by area and aspect ratio
                area = cv2.contourArea(contour)
                if area < 1000:  # Minimum area threshold
                    continue
                
                x, y, w, h = cv2.boundingRect(contour)
                
                # Check if this region looks like an image
                roi = gray_image[y:y+h, x:x+w]
                if self._is_image_region(roi):
                    # Classify image type (photo, diagram, chart, etc.)
                    image_type = self._classify_image_type(roi)
                    
                    # Get enhanced metadata from diagram analyzer if available
                    enhanced_metadata = {'area': area, 'aspect_ratio': w / h if h > 0 else 1.0}
                    
                    if DIAGRAM_ANALYZER_AVAILABLE and image_type in [ContentType.DIAGRAM, ContentType.CHART, ContentType.TABLE]:
                        try:
                            analysis_result = diagram_analyzer.analyze_diagram(roi)
                            enhanced_metadata.update({
                                'diagram_type': analysis_result.diagram_type.value,
                                'diagram_confidence': analysis_result.confidence,
                                'extracted_text': analysis_result.extracted_text,
                                'structured_data': analysis_result.structured_data,
                                'diagram_metadata': analysis_result.metadata
                            })
                        except Exception as e:
                            logger.warning(f"Failed to get enhanced diagram metadata: {e}")
                    
                    enhanced_metadata['edge_density'] = np.sum(edges[y:y+h, x:x+w] > 0) / (w * h)
                    
                    region = LayoutRegion(
                        bbox=(float(x), float(y), float(w), float(h)),
                        content_type=image_type,
                        confidence=0.8,
                        metadata=enhanced_metadata
                    )
                    regions.append(region)
        
        except Exception as e:
            logger.warning(f"Image detection failed: {e}")
        
        return regions
    
    def _detect_table_regions(self, gray_image: np.ndarray, text_regions: List[LayoutRegion]) -> List[LayoutRegion]:
        """Detect table regions using line detection and text alignment analysis"""
        regions = []
        
        try:
            # Detect horizontal and vertical lines
            horizontal_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (40, 1))
            vertical_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (1, 40))
            
            # Detect horizontal lines
            horizontal_lines = cv2.morphologyEx(gray_image, cv2.MORPH_OPEN, horizontal_kernel)
            # Detect vertical lines  
            vertical_lines = cv2.morphologyEx(gray_image, cv2.MORPH_OPEN, vertical_kernel)
            
            # Combine lines
            table_structure = cv2.addWeighted(horizontal_lines, 0.5, vertical_lines, 0.5, 0.0)
            
            # Find table regions
            contours, _ = cv2.findContours(table_structure, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
            
            for contour in contours:
                area = cv2.contourArea(contour)
                if area < 2000:  # Minimum area for table
                    continue
                
                x, y, w, h = cv2.boundingRect(contour)
                
                # Check if text regions are aligned in this area (table-like)
                table_confidence = self._calculate_table_confidence(text_regions, (x, y, w, h))
                
                if table_confidence > self.table_threshold:
                    region = LayoutRegion(
                        bbox=(float(x), float(y), float(w), float(h)),
                        content_type=ContentType.TABLE,
                        confidence=table_confidence,
                        metadata={
                            'estimated_rows': self._estimate_table_rows(text_regions, (x, y, w, h)),
                            'estimated_cols': self._estimate_table_cols(text_regions, (x, y, w, h)),
                            'has_borders': True
                        }
                    )
                    regions.append(region)
        
        except Exception as e:
            logger.warning(f"Table detection failed: {e}")
        
        return regions
    
    def _detect_diagram_regions(self, gray_image: np.ndarray, existing_regions: List[LayoutRegion]) -> List[LayoutRegion]:
        """Detect diagrams, flowcharts, and technical drawings"""
        regions = []
        
        try:
            # Create mask excluding existing regions
            mask = np.ones(gray_image.shape[:2], dtype=np.uint8) * 255
            
            for region in existing_regions:
                x, y, w, h = [int(coord) for coord in region.bbox]
                mask[y:y+h, x:x+w] = 0
            
            masked_image = cv2.bitwise_and(gray_image, mask)
            
            # Detect geometric shapes and patterns typical in diagrams
            circles = cv2.HoughCircles(
                masked_image, cv2.HOUGH_GRADIENT, 1, 50,
                param1=50, param2=30, minRadius=10, maxRadius=100
            )
            
            lines = cv2.HoughLinesP(
                masked_image, 1, np.pi/180, threshold=50,
                minLineLength=30, maxLineGap=10
            )
            
            # If we find geometric elements, classify as diagram
            if circles is not None or lines is not None:
                # Find bounding box of all geometric elements
                bounds = self._get_geometry_bounds(circles, lines, gray_image.shape)
                
                if bounds:
                    x, y, w, h = bounds
                    region = LayoutRegion(
                        bbox=(float(x), float(y), float(w), float(h)),
                        content_type=ContentType.DIAGRAM,
                        confidence=0.7,
                        metadata={
                            'has_circles': circles is not None,
                            'has_lines': lines is not None,
                            'geometric_complexity': self._calculate_complexity(circles, lines)
                        }
                    )
                    regions.append(region)
        
        except Exception as e:
            logger.warning(f"Diagram detection failed: {e}")
        
        return regions
    
    def _analyze_spatial_relationships(self, regions: List[LayoutRegion]):
        """Analyze spatial relationships between regions"""
        for i, region in enumerate(regions):
            associated = []
            
            for j, other in enumerate(regions):
                if i == j:
                    continue
                
                # Check if regions are related (e.g., caption near image)
                if self._are_regions_related(region, other):
                    associated.append(j)
            
            region.associated_regions = associated
    
    def _determine_reading_order(self, regions: List[LayoutRegion], page_size: Tuple[int, int]):
        """Determine natural reading order for regions with intelligent layout awareness"""
        width, height = page_size
        
        # Detect columns
        column_info = self._detect_columns(regions, width)
        
        # Group regions by type for special handling
        headers = [r for r in regions if r.content_type == ContentType.HEADER]
        content_blocks = [r for r in regions if r.content_type in [ContentType.TEXT, ContentType.IMAGE, 
                                                                   ContentType.DIAGRAM, ContentType.CHART, ContentType.TABLE]]
        captions = [r for r in regions if r.content_type == ContentType.CAPTION]
        
        reading_order = 0
        
        # 1. Process headers first (they establish section structure)
        for header in sorted(headers, key=lambda r: (r.bbox[1], r.bbox[0])):  # Top to bottom, left to right
            header.reading_order = reading_order
            header.column = self._get_region_column(header.bbox[0], column_info)
            reading_order += 1
        
        # 2. Process content blocks by column and vertical position
        for col_idx, (col_start, col_end) in enumerate(column_info):
            # Get content blocks in this column
            col_blocks = [r for r in content_blocks 
                         if col_start <= r.bbox[0] < col_end]
            
            if not col_blocks:
                continue
            
            # Sort by vertical position within column
            col_blocks.sort(key=lambda r: r.bbox[1])
            
            # Special handling for related content (images with captions)
            processed_blocks = set()
            
            for block in col_blocks:
                if id(block) in processed_blocks:
                    continue
                
                # Assign reading order
                block.reading_order = reading_order
                block.column = col_idx
                processed_blocks.add(id(block))
                reading_order += 1
                
                # Check for associated regions (like captions)
                if block.associated_regions:
                    for assoc_id in block.associated_regions:
                        # Find the associated region
                        for candidate in regions:
                            if (hasattr(candidate, 'id') and candidate.id == assoc_id) or \
                               (candidate in captions and self._are_regions_related(block, candidate)):
                                if id(candidate) not in processed_blocks:
                                    candidate.reading_order = reading_order
                                    candidate.column = col_idx
                                    processed_blocks.add(id(candidate))
                                    reading_order += 1
        
        # 3. Handle remaining captions that weren't processed
        remaining_captions = [c for c in captions if not hasattr(c, 'reading_order') or c.reading_order == 0]
        for caption in sorted(remaining_captions, key=lambda r: (r.bbox[1], r.bbox[0])):
            caption.reading_order = reading_order
            caption.column = self._get_region_column(caption.bbox[0], column_info)
            reading_order += 1
        
        # 4. Apply content-aware adjustments
        self._apply_content_aware_ordering(regions)
    
    def _apply_content_aware_ordering(self, regions: List[LayoutRegion]):
        """Apply content-aware adjustments to reading order"""
        # Find text blocks that reference images and adjust order if needed
        text_blocks = [r for r in regions if r.content_type == ContentType.TEXT and r.text]
        image_blocks = [r for r in regions if r.content_type in [ContentType.IMAGE, ContentType.DIAGRAM, 
                                                                ContentType.CHART, ContentType.TABLE]]
        
        for text_block in text_blocks:
            # Check if text references an image
            reference_patterns = [
                (r'see\s+figure\s*\d+', 'figure'),
                (r'table\s*\d+\s+shows', 'table'), 
                (r'chart\s*\d*\s+(shows|indicates)', 'chart'),
                (r'diagram\s*\d*\s+(illustrates|shows)', 'diagram'),
                (r'as\s+shown\s+in\s+figure', 'figure'),
                (r'refer\s+to\s+(figure|table|chart)', 'reference')
            ]
            
            text_lower = text_block.text.lower()
            
            for pattern, ref_type in reference_patterns:
                if re.search(pattern, text_lower):
                    # Find nearest image/diagram after this text block
                    text_order = text_block.reading_order
                    
                    for image_block in image_blocks:
                        if (image_block.reading_order > text_order and 
                            image_block.reading_order - text_order <= 5):  # Within reasonable range
                            
                            # Ensure the referenced image comes right after the text
                            if image_block.reading_order != text_order + 1:
                                # Adjust reading orders to bring them together
                                self._adjust_reading_order_for_reference(regions, text_block, image_block)
                            break
    
    def _adjust_reading_order_for_reference(self, regions: List[LayoutRegion], 
                                          text_block: LayoutRegion, image_block: LayoutRegion):
        """Adjust reading order to place referenced content appropriately"""
        target_order = text_block.reading_order + 1
        original_image_order = image_block.reading_order
        
        # If image should come earlier
        if original_image_order > target_order:
            # Shift other regions up to make space
            for region in regions:
                if target_order <= region.reading_order < original_image_order:
                    region.reading_order += 1
            
            image_block.reading_order = target_order
            
            # Also move associated captions if any
            for region in regions:
                if (region.content_type == ContentType.CAPTION and 
                    image_block.associated_regions and 
                    any(self._are_regions_related(image_block, region) for _ in image_block.associated_regions)):
                    region.reading_order = target_order + 1
    
    def _classify_text_content(self, text: str, bbox: Dict) -> ContentType:
        """Classify text content type"""
        text_lower = text.lower()
        
        # Check for headers (usually larger, short text)
        if len(text.split()) <= 5 and bbox['height'] > 20:
            return ContentType.HEADER
        
        # Check for captions (typically start with "Figure", "Table", etc.)
        if any(text_lower.startswith(prefix) for prefix in ['figure', 'table', 'chart', 'diagram']):
            return ContentType.CAPTION
        
        # Check for formulas (contains mathematical symbols)
        math_symbols = ['∑', '∫', '∆', '≈', '≤', '≥', '±', '×', '÷']
        if any(symbol in text for symbol in math_symbols):
            return ContentType.FORMULA
        
        return ContentType.TEXT
    
    def _is_image_region(self, roi: np.ndarray) -> bool:
        """Determine if a region contains an image"""
        # Calculate image characteristics
        mean_intensity = np.mean(roi)
        std_intensity = np.std(roi)
        
        # Images typically have more variation in intensity
        return std_intensity > 30 and 50 < mean_intensity < 200
    
    def _classify_image_type(self, roi: np.ndarray) -> ContentType:
        """Classify the type of image content using advanced analysis"""
        if DIAGRAM_ANALYZER_AVAILABLE:
            try:
                # Use diagram analyzer for detailed classification
                analysis_result = diagram_analyzer.analyze_diagram(roi)
                
                if analysis_result.confidence > 0.5:
                    # Map diagram types to content types
                    diagram_to_content_type = {
                        DiagramType.TABLE: ContentType.TABLE,
                        DiagramType.BAR_CHART: ContentType.CHART,
                        DiagramType.LINE_CHART: ContentType.CHART,
                        DiagramType.PIE_CHART: ContentType.CHART,
                        DiagramType.SCATTER_PLOT: ContentType.CHART,
                        DiagramType.FLOWCHART: ContentType.DIAGRAM,
                        DiagramType.TECHNICAL_DRAWING: ContentType.DIAGRAM,
                        DiagramType.ORGANIZATIONAL_CHART: ContentType.DIAGRAM,
                        DiagramType.NETWORK_DIAGRAM: ContentType.DIAGRAM,
                        DiagramType.TIMELINE: ContentType.DIAGRAM,
                        DiagramType.TREE_DIAGRAM: ContentType.DIAGRAM,
                        DiagramType.FLOOR_PLAN: ContentType.DIAGRAM
                    }
                    
                    return diagram_to_content_type.get(analysis_result.diagram_type, ContentType.IMAGE)
            
            except Exception as e:
                logger.warning(f"Diagram analysis failed: {e}")
        
        # Fallback to simple heuristics
        edges = cv2.Canny(roi, 50, 150)
        edge_ratio = np.sum(edges > 0) / edges.size
        
        # High edge density suggests diagrams/charts
        if edge_ratio > 0.1:
            return ContentType.DIAGRAM
        else:
            return ContentType.IMAGE
    
    def _estimate_font_size(self, bbox: Dict) -> float:
        """Estimate font size from bounding box"""
        return float(bbox.get('height', 12))
    
    def _detect_bold_text(self, text: str) -> bool:
        """Detect if text appears to be bold (simple heuristic)"""
        # In production, use OCR confidence and formatting info
        return text.isupper() and len(text.split()) <= 3
    
    def _calculate_table_confidence(self, text_regions: List[LayoutRegion], table_bbox: Tuple) -> float:
        """Calculate confidence that a region contains a table"""
        tx, ty, tw, th = table_bbox
        
        # Find text regions within table bbox
        table_texts = []
        for region in text_regions:
            rx, ry, rw, rh = region.bbox
            if rx >= tx and ry >= ty and rx + rw <= tx + tw and ry + rh <= ty + th:
                table_texts.append(region)
        
        if len(table_texts) < 4:  # Need minimum text regions for table
            return 0.0
        
        # Check alignment patterns
        y_positions = [r.bbox[1] for r in table_texts]
        x_positions = [r.bbox[0] for r in table_texts]
        
        # Calculate alignment score
        y_alignment = self._calculate_alignment_score(y_positions)
        x_alignment = self._calculate_alignment_score(x_positions)
        
        return (y_alignment + x_alignment) / 2
    
    def _calculate_alignment_score(self, positions: List[float]) -> float:
        """Calculate how well positions align (0-1 score)"""
        if len(positions) < 2:
            return 0.0
        
        # Group positions by proximity
        sorted_pos = sorted(positions)
        groups = []
        current_group = [sorted_pos[0]]
        
        for pos in sorted_pos[1:]:
            if abs(pos - current_group[-1]) <= 10:  # Tolerance for alignment
                current_group.append(pos)
            else:
                groups.append(current_group)
                current_group = [pos]
        groups.append(current_group)
        
        # Score based on how many positions fall into aligned groups
        aligned_count = sum(len(group) for group in groups if len(group) > 1)
        return aligned_count / len(positions)
    
    def _estimate_table_rows(self, text_regions: List[LayoutRegion], table_bbox: Tuple) -> int:
        """Estimate number of rows in table"""
        # Group by Y position
        y_positions = []
        for region in text_regions:
            rx, ry, rw, rh = region.bbox
            tx, ty, tw, th = table_bbox
            if rx >= tx and ry >= ty and rx + rw <= tx + tw and ry + rh <= ty + th:
                y_positions.append(ry)
        
        # Count unique Y positions (with tolerance)
        if not y_positions:
            return 0
        
        sorted_y = sorted(y_positions)
        rows = 1
        for i in range(1, len(sorted_y)):
            if abs(sorted_y[i] - sorted_y[i-1]) > 15:  # Row height threshold
                rows += 1
        
        return rows
    
    def _estimate_table_cols(self, text_regions: List[LayoutRegion], table_bbox: Tuple) -> int:
        """Estimate number of columns in table"""
        # Similar logic for columns
        x_positions = []
        for region in text_regions:
            rx, ry, rw, rh = region.bbox
            tx, ty, tw, th = table_bbox
            if rx >= tx and ry >= ty and rx + rw <= tx + tw and ry + rh <= ty + th:
                x_positions.append(rx)
        
        if not x_positions:
            return 0
        
        sorted_x = sorted(x_positions)
        cols = 1
        for i in range(1, len(sorted_x)):
            if abs(sorted_x[i] - sorted_x[i-1]) > 30:  # Column width threshold
                cols += 1
        
        return cols
    
    def _get_geometry_bounds(self, circles, lines, image_shape) -> Optional[Tuple[int, int, int, int]]:
        """Get bounding box of all geometric elements"""
        bounds = []
        
        if circles is not None:
            for circle in circles[0]:
                x, y, r = int(circle[0]), int(circle[1]), int(circle[2])
                bounds.extend([(x-r, y-r), (x+r, y+r)])
        
        if lines is not None:
            for line in lines:
                x1, y1, x2, y2 = line[0]
                bounds.extend([(x1, y1), (x2, y2)])
        
        if not bounds:
            return None
        
        xs, ys = zip(*bounds)
        x_min, x_max = min(xs), max(xs)
        y_min, y_max = min(ys), max(ys)
        
        return (x_min, y_min, x_max - x_min, y_max - y_min)
    
    def _calculate_complexity(self, circles, lines) -> float:
        """Calculate geometric complexity score"""
        score = 0.0
        if circles is not None:
            score += len(circles[0]) * 0.3
        if lines is not None:
            score += len(lines) * 0.1
        return min(score, 1.0)
    
    def _are_regions_related(self, region1: LayoutRegion, region2: LayoutRegion) -> bool:
        """Check if two regions are spatially related"""
        x1, y1, w1, h1 = region1.bbox
        x2, y2, w2, h2 = region2.bbox
        
        # Check various relationship types
        
        # 1. Image/Diagram with Caption (below)
        if (region1.content_type in [ContentType.IMAGE, ContentType.DIAGRAM, ContentType.CHART, ContentType.TABLE] and 
            region2.content_type == ContentType.CAPTION):
            # Caption directly below image
            horizontal_overlap = self._calculate_horizontal_overlap(region1.bbox, region2.bbox)
            vertical_distance = y2 - (y1 + h1)
            
            return (horizontal_overlap > 0.3 and  # Significant horizontal overlap
                    0 <= vertical_distance <= 50)   # Close vertical proximity
        
        # 2. Caption above Image/Diagram 
        elif (region1.content_type == ContentType.CAPTION and 
              region2.content_type in [ContentType.IMAGE, ContentType.DIAGRAM, ContentType.CHART, ContentType.TABLE]):
            horizontal_overlap = self._calculate_horizontal_overlap(region1.bbox, region2.bbox)
            vertical_distance = y1 - (y2 + h2)
            
            return (horizontal_overlap > 0.3 and
                    0 <= vertical_distance <= 50)
        
        # 3. Header with following content
        elif (region1.content_type == ContentType.HEADER and 
              region2.content_type in [ContentType.TEXT, ContentType.IMAGE]):
            # Header above content with similar x-position
            return (abs(x1 - x2) < 100 and 
                    y2 > y1 and 
                    (y2 - (y1 + h1)) < 100)
        
        # 4. Text blocks that reference images (by content analysis)
        elif (region1.content_type == ContentType.TEXT and 
              region2.content_type in [ContentType.IMAGE, ContentType.DIAGRAM, ContentType.CHART, ContentType.TABLE]):
            
            if region1.text:
                # Check if text contains references like "Figure 1", "Chart", "Table", etc.
                reference_patterns = [
                    r'figure\s*\d+', r'fig\s*\d+', r'chart\s*\d*', 
                    r'table\s*\d+', r'diagram\s*\d*', r'image\s*\d*'
                ]
                
                text_lower = region1.text.lower()
                has_reference = any(re.search(pattern, text_lower) for pattern in reference_patterns)
                
                if has_reference:
                    # Check if they're on the same page and reasonably close
                    distance = np.sqrt((x1 - x2)**2 + (y1 - y2)**2)
                    return distance < 300  # Within reasonable proximity
        
        # 5. Adjacent content blocks in same column
        elif (region1.content_type == ContentType.TEXT and 
              region2.content_type == ContentType.TEXT):
            # Check if blocks are vertically adjacent in same column
            horizontal_overlap = self._calculate_horizontal_overlap(region1.bbox, region2.bbox)
            vertical_gap = abs(y2 - (y1 + h1)) if y2 > y1 else abs(y1 - (y2 + h2))
            
            return (horizontal_overlap > 0.7 and  # Strong horizontal overlap
                    vertical_gap < 20)            # Close vertical gap
        
        return False
    
    def _calculate_horizontal_overlap(self, bbox1: Tuple[float, float, float, float], 
                                    bbox2: Tuple[float, float, float, float]) -> float:
        """Calculate horizontal overlap ratio between two bounding boxes"""
        x1, y1, w1, h1 = bbox1
        x2, y2, w2, h2 = bbox2
        
        # Calculate overlap
        left = max(x1, x2)
        right = min(x1 + w1, x2 + w2)
        
        if right <= left:
            return 0.0
        
        overlap = right - left
        min_width = min(w1, w2)
        
        return overlap / min_width if min_width > 0 else 0.0
    
    def _detect_columns(self, regions: List[LayoutRegion], page_width: int) -> List[Tuple[float, float]]:
        """Detect column boundaries in the document"""
        # Simple column detection based on text region X positions
        x_positions = []
        for region in regions:
            if region.content_type == ContentType.TEXT:
                x_positions.append(region.bbox[0])
        
        if not x_positions:
            return [(0, page_width)]
        
        # Use K-means-like clustering to find column boundaries
        x_positions.sort()
        columns = []
        
        if len(set(x_positions)) > 1:
            # Simple two-column detection
            mid_point = page_width / 2
            left_texts = [x for x in x_positions if x < mid_point]
            right_texts = [x for x in x_positions if x >= mid_point]
            
            if len(left_texts) > 2 and len(right_texts) > 2:
                columns = [(0, mid_point), (mid_point, page_width)]
            else:
                columns = [(0, page_width)]
        else:
            columns = [(0, page_width)]
        
        return columns
    
    def _get_region_column(self, x: float, column_info: List[Tuple[float, float]]) -> int:
        """Determine which column a region belongs to"""
        for i, (start, end) in enumerate(column_info):
            if start <= x < end:
                return i
        return 0
    
    def _fallback_simple_layout(self, ocr_results: List[Dict]) -> List[LayoutRegion]:
        """Simple fallback layout analysis"""
        regions = []
        for idx, result in enumerate(ocr_results):
            if result.get('text') and result.get('bbox'):
                bbox = result['bbox']
                region = LayoutRegion(
                    bbox=(bbox['x'], bbox['y'], bbox['width'], bbox['height']),
                    content_type=ContentType.TEXT,
                    confidence=result.get('confidence', 0.8),
                    text=result['text'],
                    reading_order=idx
                )
                regions.append(region)
        return regions

# Global layout analyzer instance
layout_analyzer = LayoutAnalyzer()