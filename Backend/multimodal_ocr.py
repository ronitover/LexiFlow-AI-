"""
Multi-Modal OCR Processing System
Routes different content types to specialized OCR models for optimal extraction
"""
import numpy as np
from typing import List, Dict, Any, Tuple, Optional, Union
import logging
from PIL import Image
import cv2
from dataclasses import dataclass
from enum import Enum

logger = logging.getLogger(__name__)

class SpecializedModel(Enum):
    """Available specialized OCR models"""
    TESSERACT_DEFAULT = "tesseract_default"
    TESSERACT_TABLE = "tesseract_table" 
    MATHPIX = "mathpix"
    PADDLEOCR_TABLE = "paddleocr_table"
    TROCR_HANDWRITING = "trocr_handwriting"
    EASYOCR_MULTILANG = "easyocr_multilang"
    LAYOUTLM_DOCUMENT = "layoutlm_document"
    CUSTOM_TECHNICAL = "custom_technical"

@dataclass 
class OCRResult:
    """Result from specialized OCR processing"""
    text: str
    confidence: float
    model_used: SpecializedModel
    bounding_boxes: Optional[List[Tuple[int, int, int, int]]] = None
    structured_data: Optional[Dict[str, Any]] = None
    metadata: Optional[Dict[str, Any]] = None

class MultiModalOCRRouter:
    """Routes content to appropriate specialized OCR models"""
    
    def __init__(self):
        self.model_availability = self._check_model_availability()
        self.confidence_thresholds = {
            SpecializedModel.TESSERACT_DEFAULT: 0.7,
            SpecializedModel.MATHPIX: 0.8,
            SpecializedModel.PADDLEOCR_TABLE: 0.85,
            SpecializedModel.TROCR_HANDWRITING: 0.75,
            SpecializedModel.EASYOCR_MULTILANG: 0.8
        }
        
    def process_content(self, image: Union[Image.Image, np.ndarray], 
                       content_type: str, 
                       region_metadata: Optional[Dict[str, Any]] = None) -> OCRResult:
        """
        Process content using the most appropriate specialized model
        
        Args:
            image: PIL Image or OpenCV image array
            content_type: Type of content (text, formula, table, handwritten, etc.)
            region_metadata: Additional metadata about the region
            
        Returns:
            OCRResult with extracted information
        """
        try:
            # Convert to PIL Image if needed
            if isinstance(image, np.ndarray):
                if len(image.shape) == 3:
                    image = Image.fromarray(cv2.cvtColor(image, cv2.COLOR_BGR2RGB))
                else:
                    image = Image.fromarray(image)
            
            # Route based on content type and available models
            model = self._select_best_model(content_type, region_metadata)
            
            # Process with selected model
            if model == SpecializedModel.MATHPIX:
                return self._process_with_mathpix(image, region_metadata)
            elif model == SpecializedModel.PADDLEOCR_TABLE:
                return self._process_with_paddleocr_table(image, region_metadata)
            elif model == SpecializedModel.TROCR_HANDWRITING:
                return self._process_with_trocr(image, region_metadata)
            elif model == SpecializedModel.EASYOCR_MULTILANG:
                return self._process_with_easyocr(image, region_metadata)
            elif model == SpecializedModel.TESSERACT_TABLE:
                return self._process_with_tesseract_table(image, region_metadata)
            elif model == SpecializedModel.LAYOUTLM_DOCUMENT:
                return self._process_with_layoutlm(image, region_metadata)
            elif model == SpecializedModel.CUSTOM_TECHNICAL:
                return self._process_with_custom_technical(image, region_metadata)
            else:
                # Fallback to default Tesseract
                return self._process_with_tesseract_default(image, region_metadata)
                
        except Exception as e:
            logger.error(f"Multi-modal OCR processing failed: {e}")
            # Fallback to basic processing
            return self._process_with_tesseract_default(image, region_metadata)
    
    def _check_model_availability(self) -> Dict[SpecializedModel, bool]:
        """Check which specialized models are available"""
        availability = {}
        
        # Check Tesseract
        try:
            import pytesseract
            availability[SpecializedModel.TESSERACT_DEFAULT] = True
            availability[SpecializedModel.TESSERACT_TABLE] = True
        except ImportError:
            availability[SpecializedModel.TESSERACT_DEFAULT] = False
            availability[SpecializedModel.TESSERACT_TABLE] = False
        
        # Check MathPix (requires API key)
        try:
            import mathpix  # noqa: F401
            # Would check for API key in production
            availability[SpecializedModel.MATHPIX] = False  # Requires setup
        except (ImportError, ModuleNotFoundError):
            availability[SpecializedModel.MATHPIX] = False
        
        # Check PaddleOCR
        try:
            import paddleocr  # noqa: F401
            availability[SpecializedModel.PADDLEOCR_TABLE] = True
        except (ImportError, ModuleNotFoundError):
            availability[SpecializedModel.PADDLEOCR_TABLE] = False
        
        # Check TrOCR (Transformers)
        try:
            import transformers  # noqa: F401
            availability[SpecializedModel.TROCR_HANDWRITING] = True
        except (ImportError, ModuleNotFoundError):
            availability[SpecializedModel.TROCR_HANDWRITING] = False
        
        # Check EasyOCR
        try:
            import easyocr  # noqa: F401
            availability[SpecializedModel.EASYOCR_MULTILANG] = True
        except (ImportError, ModuleNotFoundError):
            availability[SpecializedModel.EASYOCR_MULTILANG] = False
        
        # Check LayoutLM
        try:
            import transformers  # noqa: F401
            # Additional check for LayoutLM model
            availability[SpecializedModel.LAYOUTLM_DOCUMENT] = False  # Requires model download
        except (ImportError, ModuleNotFoundError):
            availability[SpecializedModel.LAYOUTLM_DOCUMENT] = False
        
        # Custom technical drawing OCR (placeholder)
        availability[SpecializedModel.CUSTOM_TECHNICAL] = False
        
        return availability
    
    def _select_best_model(self, content_type: str, 
                          region_metadata: Optional[Dict[str, Any]] = None) -> SpecializedModel:
        """Select the best model for the given content type"""
        
        # Mathematical formulas
        if content_type == 'formula':
            if self.model_availability.get(SpecializedModel.MATHPIX, False):
                return SpecializedModel.MATHPIX
        
        # Tables
        elif content_type == 'table':
            if self.model_availability.get(SpecializedModel.PADDLEOCR_TABLE, False):
                return SpecializedModel.PADDLEOCR_TABLE
            elif self.model_availability.get(SpecializedModel.TESSERACT_TABLE, False):
                return SpecializedModel.TESSERACT_TABLE
        
        # Handwritten text
        elif content_type == 'handwritten' or \
             (region_metadata and region_metadata.get('is_handwritten', False)):
            if self.model_availability.get(SpecializedModel.TROCR_HANDWRITING, False):
                return SpecializedModel.TROCR_HANDWRITING
        
        # Multi-language content
        elif region_metadata and region_metadata.get('language') != 'eng':
            if self.model_availability.get(SpecializedModel.EASYOCR_MULTILANG, False):
                return SpecializedModel.EASYOCR_MULTILANG
        
        # Complex document layouts
        elif content_type in ['document', 'complex_layout']:
            if self.model_availability.get(SpecializedModel.LAYOUTLM_DOCUMENT, False):
                return SpecializedModel.LAYOUTLM_DOCUMENT
        
        # Technical drawings
        elif content_type in ['technical_drawing', 'engineering']:
            if self.model_availability.get(SpecializedModel.CUSTOM_TECHNICAL, False):
                return SpecializedModel.CUSTOM_TECHNICAL
        
        # Default fallback
        return SpecializedModel.TESSERACT_DEFAULT
    
    def _process_with_mathpix(self, image: Image.Image, 
                            region_metadata: Optional[Dict[str, Any]]) -> OCRResult:
        """Process mathematical formulas with MathPix"""
        try:
            # Placeholder - would integrate with MathPix API
            # import mathpix
            # result = mathpix.latex(image)
            
            # For now, return placeholder
            return OCRResult(
                text="[MATHEMATICAL_FORMULA]",
                confidence=0.9,
                model_used=SpecializedModel.MATHPIX,
                metadata={
                    'formula_detected': True,
                    'latex_available': False,
                    'error': 'MathPix not configured'
                }
            )
        except Exception as e:
            logger.error(f"MathPix processing failed: {e}")
            return self._process_with_tesseract_default(image, region_metadata)
    
    def _process_with_paddleocr_table(self, image: Image.Image, 
                                    region_metadata: Optional[Dict[str, Any]]) -> OCRResult:
        """Process tables with PaddleOCR"""
        try:
            # Placeholder for PaddleOCR table processing
            # from paddleocr import PaddleOCR
            # ocr = PaddleOCR(use_angle_cls=True, lang='en', table=True)
            # result = ocr.ocr(np.array(image), cls=True)
            
            return OCRResult(
                text="[TABLE_CONTENT]",
                confidence=0.85,
                model_used=SpecializedModel.PADDLEOCR_TABLE,
                structured_data={'table_detected': True},
                metadata={'error': 'PaddleOCR not available'}
            )
        except Exception as e:
            logger.error(f"PaddleOCR table processing failed: {e}")
            return self._process_with_tesseract_table(image, region_metadata)
    
    def _process_with_trocr(self, image: Image.Image, 
                          region_metadata: Optional[Dict[str, Any]]) -> OCRResult:
        """Process handwritten text with TrOCR"""
        try:
            # Placeholder for TrOCR processing
            # from transformers import TrOCRProcessor, VisionEncoderDecoderModel
            # processor = TrOCRProcessor.from_pretrained('microsoft/trocr-base-handwritten')
            # model = VisionEncoderDecoderModel.from_pretrained('microsoft/trocr-base-handwritten')
            # pixel_values = processor(images=image, return_tensors="pt").pixel_values
            # generated_ids = model.generate(pixel_values)
            # generated_text = processor.batch_decode(generated_ids, skip_special_tokens=True)[0]
            
            return OCRResult(
                text="[HANDWRITTEN_TEXT]",
                confidence=0.75,
                model_used=SpecializedModel.TROCR_HANDWRITING,
                metadata={'handwriting_detected': True, 'error': 'TrOCR not available'}
            )
        except Exception as e:
            logger.error(f"TrOCR processing failed: {e}")
            return self._process_with_tesseract_default(image, region_metadata)
    
    def _process_with_easyocr(self, image: Image.Image, 
                            region_metadata: Optional[Dict[str, Any]]) -> OCRResult:
        """Process multi-language text with EasyOCR"""
        try:
            # Placeholder for EasyOCR processing
            # import easyocr
            # reader = easyocr.Reader(['en', 'es', 'fr', 'de'])  # Add languages as needed
            # result = reader.readtext(np.array(image))
            # text = ' '.join([item[1] for item in result])
            # confidence = np.mean([item[2] for item in result]) if result else 0.0
            
            return OCRResult(
                text="[MULTILINGUAL_TEXT]",
                confidence=0.8,
                model_used=SpecializedModel.EASYOCR_MULTILANG,
                metadata={'multilingual': True, 'error': 'EasyOCR not available'}
            )
        except Exception as e:
            logger.error(f"EasyOCR processing failed: {e}")
            return self._process_with_tesseract_default(image, region_metadata)
    
    def _process_with_tesseract_table(self, image: Image.Image, 
                                    region_metadata: Optional[Dict[str, Any]]) -> OCRResult:
        """Process tables with specialized Tesseract configuration"""
        try:
            import pytesseract
            
            # Convert PIL to OpenCV for preprocessing
            cv_image = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)
            gray = cv2.cvtColor(cv_image, cv2.COLOR_BGR2GRAY)
            
            # Table-specific preprocessing
            # Enhance table borders
            kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (2, 2))
            processed = cv2.morphologyEx(gray, cv2.MORPH_CLOSE, kernel)
            
            # Use table-specific OCR configuration
            config = '--oem 3 --psm 6 -c preserve_interword_spaces=1 -c tessedit_create_tsv=1'
            
            # Get both text and data
            text = pytesseract.image_to_string(processed, config=config)
            data = pytesseract.image_to_data(processed, output_type=pytesseract.Output.DICT, config=config)
            
            # Calculate confidence
            confidences = [int(conf) for conf in data['conf'] if int(conf) > 0]
            avg_confidence = sum(confidences) / len(confidences) / 100 if confidences else 0.0
            
            # Extract bounding boxes
            bboxes = []
            for i in range(len(data['text'])):
                if data['text'][i].strip():
                    bbox = (data['left'][i], data['top'][i], data['width'][i], data['height'][i])
                    bboxes.append(bbox)
            
            return OCRResult(
                text=text.strip(),
                confidence=avg_confidence,
                model_used=SpecializedModel.TESSERACT_TABLE,
                bounding_boxes=bboxes,
                metadata={'tesseract_config': 'table_optimized'}
            )
            
        except Exception as e:
            logger.error(f"Tesseract table processing failed: {e}")
            return self._process_with_tesseract_default(image, region_metadata)
    
    def _process_with_layoutlm(self, image: Image.Image, 
                             region_metadata: Optional[Dict[str, Any]]) -> OCRResult:
        """Process complex documents with LayoutLM"""
        try:
            # Placeholder for LayoutLM processing
            # from transformers import LayoutLMv2Processor, LayoutLMv2ForTokenClassification
            # processor = LayoutLMv2Processor.from_pretrained("microsoft/layoutlmv2-base-uncased")
            # model = LayoutLMv2ForTokenClassification.from_pretrained("microsoft/layoutlmv2-base-uncased")
            
            return OCRResult(
                text="[DOCUMENT_LAYOUT_ANALYSIS]",
                confidence=0.85,
                model_used=SpecializedModel.LAYOUTLM_DOCUMENT,
                metadata={'layout_aware': True, 'error': 'LayoutLM not available'}
            )
        except Exception as e:
            logger.error(f"LayoutLM processing failed: {e}")
            return self._process_with_tesseract_default(image, region_metadata)
    
    def _process_with_custom_technical(self, image: Image.Image, 
                                     region_metadata: Optional[Dict[str, Any]]) -> OCRResult:
        """Process technical drawings with custom model"""
        try:
            # Placeholder for custom technical drawing OCR
            # This would integrate with specialized models for engineering drawings,
            # circuit diagrams, architectural plans, etc.
            
            return OCRResult(
                text="[TECHNICAL_DRAWING]",
                confidence=0.7,
                model_used=SpecializedModel.CUSTOM_TECHNICAL,
                structured_data={'drawing_type': 'technical'},
                metadata={'specialized_processing': True, 'error': 'Custom model not available'}
            )
        except Exception as e:
            logger.error(f"Custom technical processing failed: {e}")
            return self._process_with_tesseract_default(image, region_metadata)
    
    def _process_with_tesseract_default(self, image: Image.Image, 
                                      region_metadata: Optional[Dict[str, Any]]) -> OCRResult:
        """Fallback processing with default Tesseract"""
        try:
            import pytesseract
            
            # Convert PIL to format suitable for Tesseract
            cv_image = cv2.cvtColor(np.array(image), cv2.COLOR_RGB2BGR)
            gray = cv2.cvtColor(cv_image, cv2.COLOR_BGR2GRAY)
            
            # Basic preprocessing
            # Noise reduction
            denoised = cv2.medianBlur(gray, 3)
            
            # Adaptive thresholding
            processed = cv2.adaptiveThreshold(
                denoised, 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY, 11, 2
            )
            
            # OCR
            config = '--oem 3 --psm 6'
            text = pytesseract.image_to_string(processed, config=config)
            data = pytesseract.image_to_data(processed, output_type=pytesseract.Output.DICT, config=config)
            
            # Calculate confidence
            confidences = [int(conf) for conf in data['conf'] if int(conf) > 0]
            avg_confidence = sum(confidences) / len(confidences) / 100 if confidences else 0.0
            
            return OCRResult(
                text=text.strip(),
                confidence=avg_confidence,
                model_used=SpecializedModel.TESSERACT_DEFAULT,
                metadata={'fallback_processing': True}
            )
            
        except Exception as e:
            logger.error(f"Tesseract default processing failed: {e}")
            return OCRResult(
                text="",
                confidence=0.0,
                model_used=SpecializedModel.TESSERACT_DEFAULT,
                metadata={'error': str(e)}
            )
    
    def get_model_capabilities(self) -> Dict[str, List[str]]:
        """Get capabilities of available models"""
        capabilities = {}
        
        for model, available in self.model_availability.items():
            if available:
                if model == SpecializedModel.MATHPIX:
                    capabilities['Mathematics'] = ['LaTeX formulas', 'Equations', 'Mathematical symbols']
                elif model == SpecializedModel.PADDLEOCR_TABLE:
                    capabilities['Tables'] = ['Structured tables', 'Multi-column layout', 'Cell detection']
                elif model == SpecializedModel.TROCR_HANDWRITING:
                    capabilities['Handwriting'] = ['Handwritten text', 'Cursive writing', 'Notes']
                elif model == SpecializedModel.EASYOCR_MULTILANG:
                    capabilities['Languages'] = ['80+ languages', 'Non-Latin scripts', 'Multi-language docs']
                elif model == SpecializedModel.LAYOUTLM_DOCUMENT:
                    capabilities['Layout'] = ['Complex layouts', 'Document understanding', 'Spatial reasoning']
        
        return capabilities

# Global multi-modal OCR router
multimodal_ocr = MultiModalOCRRouter()