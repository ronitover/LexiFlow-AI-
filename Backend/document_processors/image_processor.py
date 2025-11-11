"""
Image Document Processor
Handles image files (.png, .jpg, .jpeg, .tiff, .bmp) with OCR
"""
import io
import base64
from typing import List, Dict, Any, Tuple
import logging
from pathlib import Path

try:
    import pytesseract
    from PIL import Image
    OCR_AVAILABLE = True
except ImportError:
    OCR_AVAILABLE = False
    # Create a dummy Image class for type hints when PIL is not available
    class Image:
        class Image:
            pass

from models import ContentBlock, PDFPage
from .base_processor import BaseDocumentProcessor
from enhanced_ocr import enhanced_ocr


logger = logging.getLogger(__name__)


class ImageProcessor(BaseDocumentProcessor):
    """Image processor with OCR capabilities"""
    
    def __init__(self):
        super().__init__()
        self.supported_extensions = ['.png', '.jpg', '.jpeg', '.tiff', '.tif', '.bmp', '.gif']
        self.supported_mime_types = [
            'image/png',
            'image/jpeg', 
            'image/jpg',
            'image/tiff',
            'image/bmp',
            'image/gif'
        ]
    
    def can_process(self, filename: str, mime_type: str) -> bool:
        """Check if this processor can handle image files"""
        ext = Path(filename).suffix.lower()
        return ext in self.supported_extensions or mime_type in self.supported_mime_types
    
    async def extract_content(self, file_bytes: bytes, filename: str) -> Tuple[List[PDFPage], int]:
        """
        Extract content from image using OCR
        
        Args:
            file_bytes: Image file content as bytes
            filename: Original filename
            
        Returns:
            Tuple of (list of PDFPage objects, total file size)
        """
        try:
            # Open image from bytes
            image = Image.open(io.BytesIO(file_bytes))
            
            logger.info(f"Processing image: {filename} ({image.size[0]}x{image.size[1]})")
            
            # Convert image to base64 for display
            image_base64 = self._image_to_base64(file_bytes, filename)
            
            # Extract text using OCR
            content_blocks = []
            if OCR_AVAILABLE:
                content_blocks = await self._perform_ocr_on_image(image, filename)
            else:
                logger.warning("OCR not available. Install with: pip install pytesseract pillow")
            
            # Add the original image as a content block
            content_blocks.insert(0, 
                self._create_content_block(
                    block_type="image",
                    content=image_base64,
                    page_number=1,
                    order=0,
                    position={
                        "x": 0,
                        "y": 0,
                        "width": image.size[0],
                        "height": image.size[1]
                    },
                    metadata={
                        "source": "original_image",
                        "format": image.format,
                        "mode": image.mode,
                        "size": image.size
                    }
                )
            )
            
            # Create a single page with the image and extracted text
            page = PDFPage(
                page_number=1,
                content_blocks=content_blocks,
                original_image=image_base64,
                has_ocr=OCR_AVAILABLE and len(content_blocks) > 1,
                ocr_confidence=0.8 if OCR_AVAILABLE else None  # Default confidence
            )
            
            return [page], len(file_bytes)
            
        except Exception as e:
            logger.error(f"Error processing image: {e}")
            raise Exception(f"Failed to process image: {str(e)}")
    
    def _image_to_base64(self, file_bytes: bytes, filename: str) -> str:
        """Convert image bytes to base64 data URL"""
        try:
            # Determine MIME type from file extension
            ext = Path(filename).suffix.lower()
            mime_type_map = {
                '.png': 'image/png',
                '.jpg': 'image/jpeg',
                '.jpeg': 'image/jpeg',
                '.tiff': 'image/tiff',
                '.tif': 'image/tiff',
                '.bmp': 'image/bmp',
                '.gif': 'image/gif'
            }
            
            mime_type = mime_type_map.get(ext, 'image/png')
            image_base64 = base64.b64encode(file_bytes).decode('utf-8')
            
            return f"data:{mime_type};base64,{image_base64}"
            
        except Exception as e:
            logger.error(f"Failed to convert image to base64: {e}")
            return ""
    
    async def _perform_ocr_on_image(self, image: Image.Image, filename: str) -> List[ContentBlock]:
        """Perform enhanced OCR on the image to extract text"""
        if not OCR_AVAILABLE:
            return []
        
        try:
            # Auto-detect best preprocessing type
            preprocessing_type = enhanced_ocr.auto_detect_preprocessing_type(image)
            logger.info(f"Using preprocessing type: {preprocessing_type} for image {filename}")
            
            # Perform layout-aware OCR extraction
            text_blocks, avg_confidence = enhanced_ocr.extract_layout_aware_content(
                image=image,
                preprocessing_type=preprocessing_type
            )
            
            content_blocks = []
            block_order = 1  # Start from 1 since 0 is the image itself
            
            # Convert enhanced OCR results to content blocks
            for block_data in text_blocks:
                content_blocks.append(
                    self._create_content_block(
                        block_type="paragraph",
                        content=block_data['text'],
                        page_number=1,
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
                            "source": "image_ocr",
                            **block_data.get('metadata', {})
                        }
                    )
                )
                block_order += 1
            
            logger.info(f"Enhanced OCR extracted {len(content_blocks)} text blocks from {filename} (confidence: {avg_confidence:.2f})")
            return content_blocks
            
        except Exception as e:
            logger.error(f"Enhanced OCR failed for image {filename}: {e}")
            # Fallback to basic OCR
            return await self._fallback_basic_ocr(image, filename)
    
    async def _fallback_basic_ocr(self, image: Image.Image, filename: str) -> List[ContentBlock]:
        """Fallback to basic OCR if enhanced OCR fails"""
        try:
            logger.info(f"Using fallback basic OCR for image {filename}")
            
            # Basic OCR
            text = pytesseract.image_to_string(image)
            
            if text.strip():
                content_blocks = [
                    self._create_content_block(
                        block_type="paragraph",
                        content=text.strip(),
                        page_number=1,
                        order=1,
                        position={"x": 0, "y": 0, "width": image.size[0], "height": image.size[1]},
                        metadata={"ocr": True, "fallback_ocr": True, "confidence": 70.0, "source": "image_ocr"}
                    )
                ]
                return content_blocks
            else:
                return []
                
        except Exception as e:
            logger.error(f"Fallback OCR also failed for image {filename}: {e}")
            return []
