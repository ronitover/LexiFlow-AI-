"""
Specialized Diagram Content Analyzer
Advanced content analysis for charts, tables, diagrams, and technical drawings
"""
import cv2
import numpy as np
from typing import List, Dict, Any, Tuple, Optional, Union
import logging
from PIL import Image
from dataclasses import dataclass
from enum import Enum
import re

logger = logging.getLogger(__name__)

class DiagramType(Enum):
    """Types of diagrams and charts"""
    FLOWCHART = "flowchart"
    BAR_CHART = "bar_chart"
    LINE_CHART = "line_chart" 
    PIE_CHART = "pie_chart"
    SCATTER_PLOT = "scatter_plot"
    TABLE = "table"
    TECHNICAL_DRAWING = "technical_drawing"
    FLOOR_PLAN = "floor_plan"
    ORGANIZATIONAL_CHART = "org_chart"
    NETWORK_DIAGRAM = "network_diagram"
    TIMELINE = "timeline"
    TREE_DIAGRAM = "tree_diagram"
    UNKNOWN = "unknown"

@dataclass
class DiagramAnalysisResult:
    """Result of diagram content analysis"""
    diagram_type: DiagramType
    confidence: float
    extracted_text: List[str]
    structured_data: Optional[Dict[str, Any]] = None
    metadata: Optional[Dict[str, Any]] = None
    bounding_boxes: Optional[List[Tuple[int, int, int, int]]] = None

class DiagramContentAnalyzer:
    """Advanced analyzer for different types of diagrams and charts"""
    
    def __init__(self):
        self.min_contour_area = 100
        self.text_height_threshold = 8
        self.circle_detection_params = {
            'dp': 1,
            'min_dist': 50,
            'param1': 50,
            'param2': 30,
            'min_radius': 10,
            'max_radius': 200
        }
        
    def analyze_diagram(self, image: Union[Image.Image, np.ndarray], 
                       roi_bbox: Optional[Tuple[int, int, int, int]] = None) -> DiagramAnalysisResult:
        """
        Analyze a diagram or chart to extract structured information
        
        Args:
            image: PIL Image or OpenCV image array
            roi_bbox: Optional region of interest (x, y, width, height)
            
        Returns:
            DiagramAnalysisResult with extracted information
        """
        try:
            # Convert to OpenCV format if needed
            if isinstance(image, Image.Image):
                cv_image = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)
            else:
                cv_image = image.copy()
            
            # Extract ROI if specified
            if roi_bbox:
                x, y, w, h = roi_bbox
                cv_image = cv_image[y:y+h, x:x+w]
            
            gray = cv2.cvtColor(cv_image, cv2.COLOR_BGR2GRAY)
            
            # Classify diagram type
            diagram_type, type_confidence = self._classify_diagram_type(gray)
            
            # Extract text from diagram
            extracted_text = self._extract_diagram_text(cv_image)
            
            # Analyze structure based on type
            structured_data = self._analyze_diagram_structure(gray, diagram_type)
            
            # Generate metadata
            metadata = self._generate_diagram_metadata(gray, diagram_type, structured_data)
            
            return DiagramAnalysisResult(
                diagram_type=diagram_type,
                confidence=type_confidence,
                extracted_text=extracted_text,
                structured_data=structured_data,
                metadata=metadata
            )
            
        except Exception as e:
            logger.error(f"Diagram analysis failed: {e}")
            return DiagramAnalysisResult(
                diagram_type=DiagramType.UNKNOWN,
                confidence=0.0,
                extracted_text=[],
                metadata={'error': str(e)}
            )
    
    def _classify_diagram_type(self, gray_image: np.ndarray) -> Tuple[DiagramType, float]:
        """Classify the type of diagram using computer vision techniques"""
        # Get image characteristics
        height, width = gray_image.shape
        
        # Detect geometric features
        circles = self._detect_circles(gray_image)
        rectangles = self._detect_rectangles(gray_image)
        lines = self._detect_lines(gray_image)
        
        # Calculate feature ratios
        total_area = width * height
        circle_area_ratio = self._calculate_circle_coverage(circles, total_area)
        rect_area_ratio = self._calculate_rectangle_coverage(rectangles, total_area)
        line_density = len(lines) / total_area * 10000  # Lines per 10k pixels
        
        # Classification logic based on features
        confidence_scores = {}
        
        # Pie chart detection
        if circle_area_ratio > 0.15 and len(circles) >= 1:
            confidence_scores[DiagramType.PIE_CHART] = min(0.9, circle_area_ratio * 2)
        
        # Table detection
        if rect_area_ratio > 0.3 and line_density > 5:
            confidence_scores[DiagramType.TABLE] = min(0.95, rect_area_ratio + line_density * 0.1)
        
        # Bar chart detection
        if len(rectangles) >= 3 and rect_area_ratio > 0.2:
            alignment_score = self._check_rectangle_alignment(rectangles)
            if alignment_score > 0.7:
                confidence_scores[DiagramType.BAR_CHART] = alignment_score * 0.9
        
        # Flowchart detection
        if len(rectangles) >= 2 and len(lines) >= 2 and circle_area_ratio < 0.1:
            connectivity_score = self._analyze_connectivity(rectangles, lines)
            confidence_scores[DiagramType.FLOWCHART] = connectivity_score * 0.8
        
        # Line chart detection
        if line_density > 2 and rect_area_ratio < 0.2 and len(lines) > 0:
            continuity_score = self._analyze_line_continuity(lines)
            confidence_scores[DiagramType.LINE_CHART] = continuity_score * 0.7
        
        # Organizational chart detection
        if len(rectangles) >= 3 and line_density > 1:
            hierarchy_score = self._detect_hierarchical_structure(rectangles, lines)
            confidence_scores[DiagramType.ORGANIZATIONAL_CHART] = hierarchy_score * 0.8
        
        # Technical drawing detection
        if line_density > 8 and circle_area_ratio > 0.05:
            precision_score = self._analyze_drawing_precision(lines, circles)
            confidence_scores[DiagramType.TECHNICAL_DRAWING] = precision_score * 0.7
        
        # Select best classification
        if confidence_scores:
            best_type = max(confidence_scores, key=confidence_scores.get)
            best_confidence = confidence_scores[best_type]
            return best_type, best_confidence
        
        return DiagramType.UNKNOWN, 0.0
    
    def _detect_circles(self, gray_image: np.ndarray) -> List[Tuple[int, int, int]]:
        """Detect circles using HoughCircles"""
        circles = cv2.HoughCircles(
            gray_image, 
            cv2.HOUGH_GRADIENT,
            **self.circle_detection_params
        )
        
        if circles is not None:
            circles = np.round(circles[0, :]).astype("int")
            return [(x, y, r) for x, y, r in circles]
        
        return []
    
    def _detect_rectangles(self, gray_image: np.ndarray) -> List[Tuple[int, int, int, int]]:
        """Detect rectangular shapes"""
        # Edge detection
        edges = cv2.Canny(gray_image, 50, 150)
        
        # Find contours
        contours, _ = cv2.findContours(edges, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        
        rectangles = []
        for contour in contours:
            # Approximate contour to polygon
            epsilon = 0.02 * cv2.arcLength(contour, True)
            approx = cv2.approxPolyDP(contour, epsilon, True)
            
            # Check if it's roughly rectangular (4 corners)
            if len(approx) == 4:
                area = cv2.contourArea(contour)
                if area > self.min_contour_area:
                    x, y, w, h = cv2.boundingRect(contour)
                    rectangles.append((x, y, w, h))
        
        return rectangles
    
    def _detect_lines(self, gray_image: np.ndarray) -> List[Tuple[int, int, int, int]]:
        """Detect lines using HoughLinesP"""
        edges = cv2.Canny(gray_image, 50, 150)
        
        lines = cv2.HoughLinesP(
            edges, 1, np.pi/180, 
            threshold=50, minLineLength=30, maxLineGap=10
        )
        
        if lines is not None:
            return [(x1, y1, x2, y2) for x1, y1, x2, y2 in lines.reshape(-1, 4)]
        
        return []
    
    def _extract_diagram_text(self, cv_image: np.ndarray) -> List[str]:
        """Extract text from diagram using OCR"""
        try:
            import pytesseract
            
            # Preprocess for better text extraction
            gray = cv2.cvtColor(cv_image, cv2.COLOR_BGR2GRAY)
            
            # Enhance text regions
            # Use morphological operations to isolate text
            kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (2, 2))
            processed = cv2.morphologyEx(gray, cv2.MORPH_CLOSE, kernel)
            
            # OCR with specific config for diagrams
            config = '--oem 3 --psm 11 -c tessedit_char_whitelist=0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz .,%-+()'
            
            text = pytesseract.image_to_string(processed, config=config)
            
            # Clean and filter text
            lines = [line.strip() for line in text.split('\n') if line.strip()]
            
            # Filter out very short or noisy text
            filtered_text = []
            for line in lines:
                if len(line) > 1 and not line.isspace():
                    # Remove obvious OCR errors
                    if not re.match(r'^[^\w]*$', line):
                        filtered_text.append(line)
            
            return filtered_text
            
        except ImportError:
            logger.warning("Pytesseract not available for text extraction")
            return []
        except Exception as e:
            logger.warning(f"Text extraction failed: {e}")
            return []
    
    def _analyze_diagram_structure(self, gray_image: np.ndarray, 
                                 diagram_type: DiagramType) -> Optional[Dict[str, Any]]:
        """Analyze diagram structure based on type"""
        if diagram_type == DiagramType.TABLE:
            return self._analyze_table_structure(gray_image)
        elif diagram_type == DiagramType.BAR_CHART:
            return self._analyze_bar_chart_structure(gray_image)
        elif diagram_type == DiagramType.PIE_CHART:
            return self._analyze_pie_chart_structure(gray_image)
        elif diagram_type == DiagramType.FLOWCHART:
            return self._analyze_flowchart_structure(gray_image)
        elif diagram_type == DiagramType.ORGANIZATIONAL_CHART:
            return self._analyze_org_chart_structure(gray_image)
        
        return None
    
    def _analyze_table_structure(self, gray_image: np.ndarray) -> Dict[str, Any]:
        """Analyze table structure to determine rows and columns"""
        # Detect horizontal and vertical lines
        horizontal_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (40, 1))
        vertical_kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (1, 40))
        
        horizontal_lines = cv2.morphologyEx(gray_image, cv2.MORPH_OPEN, horizontal_kernel)
        vertical_lines = cv2.morphologyEx(gray_image, cv2.MORPH_OPEN, vertical_kernel)
        
        # Find line intersections to determine grid structure
        h_lines = self._extract_line_positions(horizontal_lines, horizontal=True)
        v_lines = self._extract_line_positions(vertical_lines, horizontal=False)
        
        return {
            'rows': len(h_lines) - 1 if len(h_lines) > 1 else 1,
            'columns': len(v_lines) - 1 if len(v_lines) > 1 else 1,
            'has_borders': len(h_lines) > 0 and len(v_lines) > 0,
            'horizontal_lines': h_lines,
            'vertical_lines': v_lines
        }
    
    def _analyze_bar_chart_structure(self, gray_image: np.ndarray) -> Dict[str, Any]:
        """Analyze bar chart structure"""
        rectangles = self._detect_rectangles(gray_image)
        
        if not rectangles:
            return {'bars': 0}
        
        # Group rectangles by alignment (horizontal vs vertical bars)
        horizontal_bars = []
        vertical_bars = []
        
        for rect in rectangles:
            x, y, w, h = rect
            if w > h:  # Likely horizontal bar
                horizontal_bars.append(rect)
            else:  # Likely vertical bar
                vertical_bars.append(rect)
        
        return {
            'bars': len(rectangles),
            'horizontal_bars': len(horizontal_bars),
            'vertical_bars': len(vertical_bars),
            'orientation': 'horizontal' if len(horizontal_bars) > len(vertical_bars) else 'vertical',
            'bar_positions': rectangles
        }
    
    def _analyze_pie_chart_structure(self, gray_image: np.ndarray) -> Dict[str, Any]:
        """Analyze pie chart structure"""
        circles = self._detect_circles(gray_image)
        
        if not circles:
            return {'slices': 0}
        
        # Find the largest circle (likely the main pie)
        largest_circle = max(circles, key=lambda c: c[2]) if circles else None
        
        if largest_circle:
            x, y, r = largest_circle
            
            # Estimate number of slices by analyzing radial lines
            roi = gray_image[max(0, y-r):min(gray_image.shape[0], y+r), 
                           max(0, x-r):min(gray_image.shape[1], x+r)]
            
            # Simple slice estimation (in production, use more sophisticated methods)
            lines = self._detect_lines(roi)
            radial_lines = self._filter_radial_lines(lines, (r, r), r)
            
            return {
                'slices': max(2, len(radial_lines)),
                'center': (x, y),
                'radius': r,
                'radial_lines': len(radial_lines)
            }
        
        return {'slices': 0}
    
    def _analyze_flowchart_structure(self, gray_image: np.ndarray) -> Dict[str, Any]:
        """Analyze flowchart structure"""
        rectangles = self._detect_rectangles(gray_image)
        circles = self._detect_circles(gray_image)
        lines = self._detect_lines(gray_image)
        
        # Combine shapes
        all_shapes = len(rectangles) + len(circles)
        
        # Estimate connections
        connections = self._estimate_connections(rectangles, circles, lines)
        
        return {
            'shapes': all_shapes,
            'rectangles': len(rectangles),
            'circles': len(circles),
            'connections': connections,
            'complexity': min(1.0, (all_shapes + connections) / 10)
        }
    
    def _analyze_org_chart_structure(self, gray_image: np.ndarray) -> Dict[str, Any]:
        """Analyze organizational chart structure"""
        rectangles = self._detect_rectangles(gray_image)
        lines = self._detect_lines(gray_image)
        
        if not rectangles:
            return {'levels': 0, 'positions': 0}
        
        # Group rectangles by vertical position (levels)
        y_positions = [y for x, y, w, h in rectangles]
        levels = self._group_by_proximity(y_positions, threshold=50)
        
        return {
            'levels': len(levels),
            'positions': len(rectangles),
            'connections': len(lines),
            'hierarchy_detected': len(levels) > 1
        }
    
    def _calculate_circle_coverage(self, circles: List[Tuple[int, int, int]], 
                                 total_area: int) -> float:
        """Calculate what fraction of image is covered by circles"""
        if not circles:
            return 0.0
        
        total_circle_area = sum(np.pi * r**2 for x, y, r in circles)
        return min(1.0, total_circle_area / total_area)
    
    def _calculate_rectangle_coverage(self, rectangles: List[Tuple[int, int, int, int]], 
                                    total_area: int) -> float:
        """Calculate what fraction of image is covered by rectangles"""
        if not rectangles:
            return 0.0
        
        total_rect_area = sum(w * h for x, y, w, h in rectangles)
        return min(1.0, total_rect_area / total_area)
    
    def _check_rectangle_alignment(self, rectangles: List[Tuple[int, int, int, int]]) -> float:
        """Check how well rectangles are aligned (for bar charts)"""
        if len(rectangles) < 2:
            return 0.0
        
        # Check alignment by Y positions (for vertical bars)
        y_positions = [y + h for x, y, w, h in rectangles]  # Bottom positions
        y_variance = np.var(y_positions) if len(y_positions) > 1 else float('inf')
        
        # Check alignment by X positions (for horizontal bars)  
        x_positions = [x for x, y, w, h in rectangles]  # Left positions
        x_variance = np.var(x_positions) if len(x_positions) > 1 else float('inf')
        
        # Lower variance indicates better alignment
        alignment_score = 1.0 / (1.0 + min(y_variance, x_variance) / 1000)
        return min(1.0, alignment_score)
    
    def _analyze_connectivity(self, rectangles: List[Tuple[int, int, int, int]], 
                            lines: List[Tuple[int, int, int, int]]) -> float:
        """Analyze connectivity between shapes (for flowcharts)"""
        if not rectangles or not lines:
            return 0.0
        
        # Simple connectivity analysis
        connections = 0
        
        for line in lines:
            x1, y1, x2, y2 = line
            line_endpoints = [(x1, y1), (x2, y2)]
            
            # Check if line endpoints are near rectangles
            connected_rects = 0
            for rect in rectangles:
                rx, ry, rw, rh = rect
                rect_center = (rx + rw//2, ry + rh//2)
                
                for endpoint in line_endpoints:
                    distance = np.sqrt((endpoint[0] - rect_center[0])**2 + 
                                     (endpoint[1] - rect_center[1])**2)
                    if distance < max(rw, rh):  # Within rectangle bounds
                        connected_rects += 1
                        break
            
            if connected_rects >= 2:
                connections += 1
        
        # Normalize by number of possible connections
        max_connections = len(rectangles) * (len(rectangles) - 1) // 2
        return connections / max_connections if max_connections > 0 else 0.0
    
    def _analyze_line_continuity(self, lines: List[Tuple[int, int, int, int]]) -> float:
        """Analyze line continuity (for line charts)"""
        if len(lines) < 2:
            return 0.0
        
        # Check if lines form continuous paths
        connected_segments = 0
        
        for i, line1 in enumerate(lines):
            x1_1, y1_1, x2_1, y2_1 = line1
            
            for j, line2 in enumerate(lines[i+1:], i+1):
                x1_2, y1_2, x2_2, y2_2 = line2
                
                # Check if lines connect (endpoints are close)
                endpoints1 = [(x1_1, y1_1), (x2_1, y2_1)]
                endpoints2 = [(x1_2, y1_2), (x2_2, y2_2)]
                
                for ep1 in endpoints1:
                    for ep2 in endpoints2:
                        distance = np.sqrt((ep1[0] - ep2[0])**2 + (ep1[1] - ep2[1])**2)
                        if distance < 20:  # Connection threshold
                            connected_segments += 1
        
        return min(1.0, connected_segments / len(lines))
    
    def _detect_hierarchical_structure(self, rectangles: List[Tuple[int, int, int, int]], 
                                     lines: List[Tuple[int, int, int, int]]) -> float:
        """Detect hierarchical structure (for org charts)"""
        if len(rectangles) < 3:
            return 0.0
        
        # Group rectangles by vertical levels
        y_positions = [y for x, y, w, h in rectangles]
        levels = self._group_by_proximity(y_positions, threshold=50)
        
        # Check for top-down connections
        vertical_connections = 0
        for line in lines:
            x1, y1, x2, y2 = line
            if abs(y2 - y1) > abs(x2 - x1):  # More vertical than horizontal
                vertical_connections += 1
        
        # Score based on level count and vertical connections
        level_score = min(1.0, len(levels) / 5)  # More levels = more hierarchical
        connection_score = min(1.0, vertical_connections / len(rectangles))
        
        return (level_score + connection_score) / 2
    
    def _analyze_drawing_precision(self, lines: List[Tuple[int, int, int, int]], 
                                 circles: List[Tuple[int, int, int]]) -> float:
        """Analyze precision of technical drawings"""
        if not lines and not circles:
            return 0.0
        
        # Check line straightness and circle roundness
        straight_lines = 0
        for line in lines:
            x1, y1, x2, y2 = line
            length = np.sqrt((x2 - x1)**2 + (y2 - y1)**2)
            if length > 20:  # Ignore very short lines
                straight_lines += 1
        
        precision_score = 0.0
        if lines:
            precision_score += (straight_lines / len(lines)) * 0.5
        if circles:
            precision_score += 0.5  # Circles indicate technical precision
        
        return min(1.0, precision_score)
    
    def _extract_line_positions(self, line_image: np.ndarray, horizontal: bool = True) -> List[int]:
        """Extract line positions from morphologically processed image"""
        positions = []
        
        if horizontal:
            # Sum along width to find horizontal lines
            projection = np.sum(line_image, axis=1)
        else:
            # Sum along height to find vertical lines
            projection = np.sum(line_image, axis=0)
        
        # Find peaks in projection (line positions)
        threshold = np.max(projection) * 0.3
        for i, value in enumerate(projection):
            if value > threshold:
                positions.append(i)
        
        return positions
    
    def _filter_radial_lines(self, lines: List[Tuple[int, int, int, int]], 
                           center: Tuple[int, int], radius: int) -> List[Tuple[int, int, int, int]]:
        """Filter lines to find radial lines from center"""
        radial_lines = []
        cx, cy = center
        
        for line in lines:
            x1, y1, x2, y2 = line
            
            # Check if line passes through or near center
            # Calculate distance from center to line
            A = y2 - y1
            B = x1 - x2
            C = x2 * y1 - x1 * y2
            
            if A != 0 or B != 0:
                distance = abs(A * cx + B * cy + C) / np.sqrt(A**2 + B**2)
                if distance < radius * 0.3:  # Line passes near center
                    radial_lines.append(line)
        
        return radial_lines
    
    def _estimate_connections(self, rectangles: List[Tuple[int, int, int, int]], 
                            circles: List[Tuple[int, int, int]], 
                            lines: List[Tuple[int, int, int, int]]) -> int:
        """Estimate number of connections between shapes"""
        all_shapes = []
        
        # Convert rectangles to center points
        for x, y, w, h in rectangles:
            all_shapes.append((x + w//2, y + h//2))
        
        # Convert circles to center points
        for x, y, r in circles:
            all_shapes.append((x, y))
        
        if len(all_shapes) < 2:
            return 0
        
        connections = 0
        for line in lines:
            x1, y1, x2, y2 = line
            
            # Check if line connects two shapes
            connected_shapes = 0
            for shape_center in all_shapes:
                sx, sy = shape_center
                
                # Check distance to line endpoints
                dist1 = np.sqrt((x1 - sx)**2 + (y1 - sy)**2)
                dist2 = np.sqrt((x2 - sx)**2 + (y2 - sy)**2)
                
                if min(dist1, dist2) < 50:  # Connection threshold
                    connected_shapes += 1
            
            if connected_shapes >= 2:
                connections += 1
        
        return connections
    
    def _group_by_proximity(self, values: List[float], threshold: float) -> List[List[float]]:
        """Group values by proximity threshold"""
        if not values:
            return []
        
        sorted_values = sorted(values)
        groups = []
        current_group = [sorted_values[0]]
        
        for value in sorted_values[1:]:
            if abs(value - current_group[-1]) <= threshold:
                current_group.append(value)
            else:
                groups.append(current_group)
                current_group = [value]
        
        groups.append(current_group)
        return groups
    
    def _generate_diagram_metadata(self, gray_image: np.ndarray, 
                                 diagram_type: DiagramType, 
                                 structured_data: Optional[Dict[str, Any]]) -> Dict[str, Any]:
        """Generate comprehensive metadata for diagram"""
        height, width = gray_image.shape
        
        metadata = {
            'image_size': (width, height),
            'aspect_ratio': width / height,
            'diagram_type': diagram_type.value,
            'analysis_timestamp': None,  # Would add timestamp in production
            'complexity_score': self._calculate_complexity_score(structured_data),
            'quality_score': self._assess_image_quality(gray_image)
        }
        
        if structured_data:
            metadata['structured_info'] = structured_data
        
        return metadata
    
    def _calculate_complexity_score(self, structured_data: Optional[Dict[str, Any]]) -> float:
        """Calculate complexity score based on extracted structure"""
        if not structured_data:
            return 0.0
        
        complexity = 0.0
        
        # Table complexity
        if 'rows' in structured_data and 'columns' in structured_data:
            complexity = min(1.0, (structured_data['rows'] * structured_data['columns']) / 50)
        
        # Chart complexity
        elif 'bars' in structured_data:
            complexity = min(1.0, structured_data['bars'] / 20)
        
        elif 'slices' in structured_data:
            complexity = min(1.0, structured_data['slices'] / 12)
        
        # Flowchart complexity
        elif 'shapes' in structured_data and 'connections' in structured_data:
            total_elements = structured_data['shapes'] + structured_data['connections']
            complexity = min(1.0, total_elements / 15)
        
        return complexity
    
    def _assess_image_quality(self, gray_image: np.ndarray) -> float:
        """Assess image quality for diagram analysis"""
        # Calculate image sharpness (Laplacian variance)
        laplacian_var = cv2.Laplacian(gray_image, cv2.CV_64F).var()
        
        # Calculate contrast
        contrast = gray_image.std()
        
        # Normalize scores
        sharpness_score = min(1.0, laplacian_var / 1000)
        contrast_score = min(1.0, contrast / 100)
        
        return (sharpness_score + contrast_score) / 2

# Global diagram analyzer instance
diagram_analyzer = DiagramContentAnalyzer()