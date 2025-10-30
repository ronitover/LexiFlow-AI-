"""
Enhanced OCR System
Improved OCR with language detection, preprocessing, and better accuracy
"""
from typing import List, Dict, Any, Tuple, Optional
import logging
import io
import base64
from pathlib import Path

try:
    import cv2
    import numpy as np
    CV2_AVAILABLE = True
except ImportError:
    CV2_AVAILABLE = False
    # Create dummy classes for type hints
    class cv2:
        pass
    class np:
        ndarray = object

try:
    from PIL import Image, ImageEnhance, ImageFilter
    PIL_AVAILABLE = True
except ImportError:
    PIL_AVAILABLE = False
    class Image:
        class Image:
            pass

try:
    import pytesseract
    PYTESSERACT_AVAILABLE = True
except ImportError:
    PYTESSERACT_AVAILABLE = False

try:
    import langdetect
    LANGDETECT_AVAILABLE = True
except ImportError:
    LANGDETECT_AVAILABLE = False

logger = logging.getLogger(__name__)


class EnhancedOCR:
    """Enhanced OCR system with preprocessing and language detection"""
    
    def __init__(self):
        # Language mapping for Tesseract
        self.tesseract_languages = {
            'en': 'eng',
            'es': 'spa', 
            'fr': 'fra',
            'de': 'deu',
            'it': 'ita',
            'pt': 'por',
            'ru': 'rus',
            'zh': 'chi_sim',
            'ja': 'jpn',
            'ko': 'kor',
            'ar': 'ara',
            'hi': 'hin'
        }
        
        # Default to English if language detection fails
        self.default_language = 'eng'
        
        # OCR configuration for different scenarios
        self.ocr_configs = {
            'default': '--oem 3 --psm 6',
            'single_column': '--oem 3 --psm 4',
            'single_line': '--oem 3 --psm 7',
            'single_word': '--oem 3 --psm 8',
            'sparse_text': '--oem 3 --psm 11',
            'table': '--oem 3 --psm 6 -c preserve_interword_spaces=1'
        }
    
    def detect_language(self, text_sample: str) -> str:
        """
        Detect language from a text sample
        
        Args:
            text_sample: Sample text for language detection
            
        Returns:
            Tesseract language code
        """
        if not LANGDETECT_AVAILABLE or not text_sample.strip():
            return self.default_language
        
        try:
            # Use langdetect to identify language
            detected_lang = langdetect.detect(text_sample)
            
            # Map to Tesseract language code
            tesseract_lang = self.tesseract_languages.get(detected_lang, self.default_language)
            
            logger.info(f"Detected language: {detected_lang} -> {tesseract_lang}")
            return tesseract_lang
            
        except Exception as e:
            logger.warning(f"Language detection failed: {e}")
            return self.default_language
    
    def preprocess_image(self, image: Image.Image, preprocessing_type: str = 'default') -> Image.Image:
        """
        Preprocess image to improve OCR accuracy
        
        Args:
            image: PIL Image object
            preprocessing_type: Type of preprocessing to apply
            
        Returns:
            Preprocessed PIL Image
        """
        if not CV2_AVAILABLE or not PIL_AVAILABLE:
            logger.warning("OpenCV or PIL not available, skipping preprocessing")
            return image
            
        try:
            # Convert to RGB if needed
            if image.mode != 'RGB':
                image = image.convert('RGB')
            
            # Convert PIL to OpenCV format
            cv_image = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)
            
            if preprocessing_type == 'default':
                cv_image = self._default_preprocessing(cv_image)
            elif preprocessing_type == 'document':
                cv_image = self._document_preprocessing(cv_image)
            elif preprocessing_type == 'handwritten':
                cv_image = self._handwritten_preprocessing(cv_image)
            elif preprocessing_type == 'low_quality':
                cv_image = self._low_quality_preprocessing(cv_image)
            
            # Convert back to PIL
            processed_image = Image.fromarray(cv2.cvtColor(cv_image, cv2.COLOR_BGR2RGB))
            
            return processed_image
            
        except Exception as e:
            logger.warning(f"Image preprocessing failed: {e}")
            return image  # Return original if preprocessing fails
    
    def _default_preprocessing(self, cv_image: np.ndarray) -> np.ndarray:
        """Default preprocessing pipeline"""
        # Convert to grayscale
        gray = cv2.cvtColor(cv_image, cv2.COLOR_BGR2GRAY)
        
        # Noise reduction
        denoised = cv2.medianBlur(gray, 3)
        
        # Adaptive thresholding
        thresh = cv2.adaptiveThreshold(
            denoised, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 11, 2
        )
        
        # Morphological operations to clean up
        kernel = np.ones((1, 1), np.uint8)
        cleaned = cv2.morphologyEx(thresh, cv2.MORPH_CLOSE, kernel)
        
        return cv2.cvtColor(cleaned, cv2.COLOR_GRAY2BGR)
    
    def _document_preprocessing(self, cv_image: np.ndarray) -> np.ndarray:
        """Preprocessing for scanned documents"""
        # Convert to grayscale
        gray = cv2.cvtColor(cv_image, cv2.COLOR_BGR2GRAY)
        
        # Deskewing (simple rotation correction)
        gray = self._deskew_image(gray)
        
        # Noise reduction with bilateral filter
        denoised = cv2.bilateralFilter(gray, 9, 75, 75)
        
        # Contrast enhancement
        clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
        enhanced = clahe.apply(denoised)
        
        # Adaptive thresholding
        thresh = cv2.adaptiveThreshold(
            enhanced, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 15, 4
        )
        
        return cv2.cvtColor(thresh, cv2.COLOR_GRAY2BGR)
    
    def _handwritten_preprocessing(self, cv_image: np.ndarray) -> np.ndarray:
        """Preprocessing for handwritten text"""
        # Convert to grayscale
        gray = cv2.cvtColor(cv_image, cv2.COLOR_BGR2GRAY)
        
        # Gaussian blur to smooth
        blurred = cv2.GaussianBlur(gray, (3, 3), 0)
        
        # Otsu's thresholding
        _, thresh = cv2.threshold(blurred, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
        
        # Morphological opening to remove noise
        kernel = np.ones((2, 2), np.uint8)
        opened = cv2.morphologyEx(thresh, cv2.MORPH_OPEN, kernel)
        
        return cv2.cvtColor(opened, cv2.COLOR_GRAY2BGR)
    
    def _low_quality_preprocessing(self, cv_image: np.ndarray) -> np.ndarray:
        """Preprocessing for low quality/resolution images"""
        # Convert to grayscale
        gray = cv2.cvtColor(cv_image, cv2.COLOR_BGR2GRAY)
        
        # Upscale image
        height, width = gray.shape
        upscaled = cv2.resize(gray, (width * 2, height * 2), interpolation=cv2.INTER_CUBIC)
        
        # Noise reduction
        denoised = cv2.fastNlMeansDenoising(upscaled)
        
        # Sharpening
        kernel = np.array([[-1, -1, -1], [-1, 9, -1], [-1, -1, -1]])
        sharpened = cv2.filter2D(denoised, -1, kernel)
        
        # Adaptive thresholding
        thresh = cv2.adaptiveThreshold(
            sharpened, 255, cv2.ADAPTIVE_THRESH_MEAN_C, cv2.THRESH_BINARY, 9, 4
        )
        
        return cv2.cvtColor(thresh, cv2.COLOR_GRAY2BGR)
    
    def _deskew_image(self, image: np.ndarray) -> np.ndarray:
        """Simple deskewing using Hough line detection"""
        try:
            # Edge detection
            edges = cv2.Canny(image, 50, 150, apertureSize=3)
            
            # Hough line detection
            lines = cv2.HoughLines(edges, 1, np.pi / 180, threshold=100)
            
            if lines is not None:
                # Calculate average angle
                angles = []
                for rho, theta in lines[:10]:  # Use first 10 lines
                    angle = theta * 180 / np.pi - 90
                    angles.append(angle)
                
                if angles:
                    avg_angle = np.median(angles)
                    
                    # Only correct if angle is significant
                    if abs(avg_angle) > 0.5:
                        # Rotate image
                        height, width = image.shape
                        center = (width // 2, height // 2)
                        rotation_matrix = cv2.getRotationMatrix2D(center, avg_angle, 1.0)
                        rotated = cv2.warpAffine(image, rotation_matrix, (width, height), 
                                               flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
                        return rotated
            
            return image
            
        except Exception as e:
            logger.warning(f"Deskewing failed: {e}")
            return image
    
    def extract_text_with_confidence(self, 
                                   image: Image.Image, 
                                   language: Optional[str] = None,
                                   preprocessing_type: str = 'default',
                                   ocr_config: str = 'default') -> Tuple[List[Dict[str, Any]], float]:
        """
        Extract text with confidence scores and positioning
        
        Args:
            image: PIL Image object
            language: Tesseract language code (auto-detected if None)
            preprocessing_type: Type of preprocessing to apply
            ocr_config: OCR configuration to use
            
        Returns:
            Tuple of (text blocks with metadata, average confidence)
        """
        if not PYTESSERACT_AVAILABLE:
            logger.warning("Pytesseract not available, cannot perform OCR")
            return [], 0.0
            
        try:
            # Preprocess image
            processed_image = self.preprocess_image(image, preprocessing_type)
            
            # Detect language if not provided
            if language is None:
                # Quick OCR to get sample text for language detection
                sample_text = pytesseract.image_to_string(processed_image, config='--psm 6')
                language = self.detect_language(sample_text)
            
            # Get OCR configuration
            config = self.ocr_configs.get(ocr_config, self.ocr_configs['default'])
            full_config = f"{config} -l {language}"
            
            # Perform OCR with detailed data
            ocr_data = pytesseract.image_to_data(
                processed_image, 
                output_type=pytesseract.Output.DICT,
                config=full_config
            )
            
            # Process OCR results
            text_blocks = []
            confidences = []
            
            # Group by lines
            current_line = None
            current_line_data = {
                'text': [],
                'bbox': None,
                'confidences': [],
                'word_count': 0
            }
            
            for i in range(len(ocr_data['text'])):
                text = ocr_data['text'][i].strip()
                conf = int(ocr_data['conf'][i])
                
                if text and conf > 30:  # Filter low confidence text
                    line_num = ocr_data['line_num'][i]
                    
                    if current_line != line_num:
                        # Save previous line
                        if current_line_data['text']:
                            self._save_text_block(current_line_data, text_blocks, confidences)
                        
                        # Start new line
                        current_line = line_num
                        current_line_data = {
                            'text': [text],
                            'bbox': {
                                'x': ocr_data['left'][i],
                                'y': ocr_data['top'][i],
                                'width': ocr_data['width'][i],
                                'height': ocr_data['height'][i]
                            },
                            'confidences': [conf],
                            'word_count': 1
                        }
                    else:
                        # Continue current line
                        current_line_data['text'].append(text)
                        current_line_data['confidences'].append(conf)
                        current_line_data['word_count'] += 1
                        
                        # Expand bounding box
                        if current_line_data['bbox']:
                            current_line_data['bbox']['width'] = (
                                ocr_data['left'][i] + ocr_data['width'][i] - current_line_data['bbox']['x']
                            )
            
            # Save last line
            if current_line_data['text']:
                self._save_text_block(current_line_data, text_blocks, confidences)
            
            # Calculate average confidence
            avg_confidence = sum(confidences) / len(confidences) if confidences else 0
            
            logger.info(f"OCR completed: {len(text_blocks)} blocks, avg confidence: {avg_confidence:.2f}")
            
            return text_blocks, avg_confidence
            
        except Exception as e:
            logger.error(f"Enhanced OCR failed: {e}")
            return [], 0.0
    
    def _save_text_block(self, line_data: Dict[str, Any], text_blocks: List[Dict[str, Any]], confidences: List[float]):
        """Save a text block from line data"""
        line_text = ' '.join(line_data['text'])
        line_confidence = sum(line_data['confidences']) / len(line_data['confidences'])
        
        text_blocks.append({
            'text': line_text,
            'bbox': line_data['bbox'],
            'confidence': line_confidence,
            'word_count': line_data['word_count'],
            'metadata': {
                'ocr_enhanced': True,
                'word_confidences': line_data['confidences']
            }
        })
        
        confidences.append(line_confidence)
    
    def auto_detect_preprocessing_type(self, image: Image.Image) -> str:
        """
        Automatically detect the best preprocessing type for an image
        
        Args:
            image: PIL Image object
            
        Returns:
            Recommended preprocessing type
        """
        if not CV2_AVAILABLE:
            logger.warning("OpenCV not available, using default preprocessing")
            return 'default'
            
        try:
            # Convert to OpenCV format
            cv_image = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)
            gray = cv2.cvtColor(cv_image, cv2.COLOR_BGR2GRAY)
            
            # Calculate image statistics
            height, width = gray.shape
            total_pixels = height * width
            
            # Check image size (low resolution indicator)
            if total_pixels < 100000:  # Less than ~300x300
                return 'low_quality'
            
            # Calculate noise level
            noise_level = cv2.Laplacian(gray, cv2.CV_64F).var()
            
            # Calculate contrast
            contrast = gray.std()
            
            # Calculate edge density
            edges = cv2.Canny(gray, 50, 150)
            edge_density = np.sum(edges > 0) / total_pixels
            
            # Decision logic
            if noise_level < 100:  # Low noise, likely clean document
                if contrast > 50:  # Good contrast
                    return 'default'
                else:  # Low contrast
                    return 'document'
            else:  # High noise
                if edge_density > 0.1:  # Many edges, might be handwritten
                    return 'handwritten'
                else:  # Noisy but not many edges
                    return 'low_quality'
                    
        except Exception as e:
            logger.warning(f"Auto-detection failed: {e}")
            return 'default'


# Global enhanced OCR instance
enhanced_ocr = EnhancedOCR()
