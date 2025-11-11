"""
Document management routes
Upload, process, retrieve, and edit documents (PDF, Word, Images, Text, etc.)
"""
from fastapi import APIRouter, Depends, HTTPException, status, UploadFile, File
from typing import List
from datetime import datetime
from bson import ObjectId
from pymongo.database import Database

from models import (
    PDFUploadResponse, 
    PDFDocumentResponse, 
    PDFDocument,
    PDFPage,
    ContentUpdateRequest,
    UserResponse,
    MessageResponse,
    ChatRequest,
    ChatResponse,
    ChatMessage,
    SummaryRequest,
    SummaryResponse,
    ChatInitRequest,
    ChatInitResponse,
    ChatSessionRequest,
    ChatSessionResponse
)
from mongodb import get_mongodb
from universal_document_processor import universal_processor
from async_processor import async_processor
from error_handler import LexiFlowError, error_handler
from performance_optimizer import performance_optimizer
from auth import get_current_active_user
from gemini_service import gemini_service
import logging


# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)

router = APIRouter(prefix="/pdf", tags=["Documents"])


@router.post("/upload", response_model=PDFUploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    file: UploadFile = File(...),
    current_user: UserResponse = Depends(get_current_active_user),
    db: Database = Depends(get_mongodb)
):
    """
    Upload and process a document (PDF, Word, Image, Text, etc.)
    Extracts text and images using appropriate processors
    
    Args:
        file: Document file to upload
        current_user: Current authenticated user
        db: MongoDB database
        
    Returns:
        PDFUploadResponse with document ID and processing status
    """
    try:
        # Read document file
        file_bytes = await file.read()
        
        logger.info(f"Processing document upload: {file.filename} ({file.content_type}) for user {current_user.id}")
        
        # Check if format is supported
        if not universal_processor.can_process(file.filename, file.content_type or ""):
            supported_formats = universal_processor.get_supported_formats()
            all_extensions = []
            for processor_formats in supported_formats.values():
                all_extensions.extend(processor_formats['extensions'])
            
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file format. Supported formats: {', '.join(all_extensions)}"
            )
        
        # Extract content using universal processor
        pages, file_size = await universal_processor.process_document(
            file_bytes, 
            file.filename, 
            file.content_type or ""
        )
        
        # Create document object
        # Remove file extension for title
        title = file.filename
        for ext in ['.pdf', '.docx', '.doc', '.txt', '.md', '.png', '.jpg', '.jpeg']:
            if title.lower().endswith(ext):
                title = title[:-len(ext)]
                break
        
        document = PDFDocument(
            title=title,
            filename=file.filename,
            user_id=current_user.id,
            pages=pages,
            total_pages=len(pages),
            file_size=file_size,
            uploaded_at=datetime.utcnow(),
            processed_at=datetime.utcnow(),
            metadata={
                "original_filename": file.filename,
                "content_type": file.content_type,
                "original_bytes": file_bytes.hex()  # Store original file for chatbot
            }
        )
        
        # Convert to dict for MongoDB
        document_dict = document.model_dump()
        
        # Convert datetime to ISO format
        document_dict['uploaded_at'] = document_dict['uploaded_at'].isoformat() if isinstance(document_dict['uploaded_at'], datetime) else document_dict['uploaded_at']
        document_dict['processed_at'] = document_dict['processed_at'].isoformat() if isinstance(document_dict['processed_at'], datetime) else document_dict['processed_at']
        
        # Insert into MongoDB
        result = db.documents.insert_one(document_dict)
        
        logger.info(f"PDF document saved to MongoDB with ID: {result.inserted_id}")
        
        return PDFUploadResponse(
            message="Document uploaded and processed successfully",
            document_id=str(result.inserted_id),
            title=document.title,
            total_pages=document.total_pages,
            processing_status="completed"
        )
        
    except LexiFlowError as e:
        error_handler.log_error(e, current_user.id)
        
        # Map error categories to HTTP status codes
        status_map = {
            "file_format": status.HTTP_400_BAD_REQUEST,
            "file_size": status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            "validation": status.HTTP_400_BAD_REQUEST,
            "processing": status.HTTP_422_UNPROCESSABLE_ENTITY,
            "ocr": status.HTTP_422_UNPROCESSABLE_ENTITY,
            "permission": status.HTTP_403_FORBIDDEN,
            "authentication": status.HTTP_401_UNAUTHORIZED,
            "system": status.HTTP_500_INTERNAL_SERVER_ERROR
        }
        
        http_status = status_map.get(e.category.value, status.HTTP_500_INTERNAL_SERVER_ERROR)
        
        raise HTTPException(
            status_code=http_status,
            detail=e.to_dict()
        )
    except Exception as e:
        # Handle unexpected errors
        context = {
            "endpoint": "upload_document",
            "user_id": current_user.id,
            "filename": file.filename if file else "unknown"
        }
        lexiflow_error = error_handler.handle_exception(e, context)
        error_handler.log_error(lexiflow_error, current_user.id)
        
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=lexiflow_error.to_dict()
        )


@router.post("/upload-async")
async def upload_document_async(
    file: UploadFile = File(...),
    current_user: UserResponse = Depends(get_current_active_user)
):
    """
    Upload document for async processing with progress tracking
    
    Args:
        file: Document file to upload
        current_user: Current authenticated user
        
    Returns:
        Task ID for tracking progress
    """
    try:
        # Read document file
        file_bytes = await file.read()
        
        logger.info(f"Queuing async processing: {file.filename} ({file.content_type}) for user {current_user.id}")
        
        # Check if format is supported
        if not universal_processor.can_process(file.filename, file.content_type or ""):
            supported_formats = universal_processor.get_supported_formats()
            all_extensions = []
            for processor_formats in supported_formats.values():
                all_extensions.extend(processor_formats['extensions'])
            
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Unsupported file format. Supported formats: {', '.join(all_extensions)}"
            )
        
        # Queue for async processing
        task_id = await async_processor.queue_document(
            file_bytes=file_bytes,
            filename=file.filename,
            mime_type=file.content_type or "",
            user_id=current_user.id
        )
        
        return {
            "task_id": task_id,
            "message": "Document queued for processing",
            "filename": file.filename,
            "status": "queued"
        }
    except Exception as e:
        logger.error(f"Failed to queue document: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to queue document: {str(e)}"
        )


@router.get("/processing/{task_id}")
async def get_processing_status(
    task_id: str,
    current_user: UserResponse = Depends(get_current_active_user)
):
    """
    Get processing status for a task
    
    Args:
        task_id: Processing task ID
        current_user: Current authenticated user
        
    Returns:
        Processing status and progress information
    """
    try:
        task_status = async_processor.get_task_status(task_id)
        
        if not task_status:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Task not found"
            )
        
        # Verify user owns this task
        if task_status['user_id'] != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied"
            )
        
        return task_status
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to get task status: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to get task status: {str(e)}"
        )


@router.get("/processing")
async def get_user_processing_tasks(
    current_user: UserResponse = Depends(get_current_active_user)
):
    """
    Get all processing tasks for the current user
    
    Args:
        current_user: Current authenticated user
        
    Returns:
        List of user's processing tasks
    """
    try:
        tasks = async_processor.get_user_tasks(current_user.id)
        return {
            "tasks": tasks,
            "total": len(tasks)
        }
        
    except Exception as e:
        logger.error(f"Failed to get user tasks: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to get user tasks: {str(e)}"
        )


@router.delete("/processing/{task_id}")
async def cancel_processing_task(
    task_id: str,
    current_user: UserResponse = Depends(get_current_active_user),
    db: Database = Depends(get_mongodb)
):
    """
    Cancel a processing task
    
    Args:
        task_id: Processing task ID
        current_user: Current authenticated user
        
    Returns:
        Cancellation status
    """
    try:
        # Verify user owns this task
        task_status = async_processor.get_task_status(task_id)
        if not task_status:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Task not found"
            )
        
        if task_status['user_id'] != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied"
            )
        
        # Cancel the task
        cancelled = async_processor.cancel_task(task_id)

        # Best-effort cleanup: remove any documents saved with this task id in metadata
        # This should usually be none unless the client already saved the result.
        try:
            delete_result = db.documents.delete_many({
                "user_id": current_user.id,
                "metadata.processing_task_id": task_id
            })
            removed = delete_result.deleted_count
        except Exception:
            removed = 0
        
        if cancelled:
            return {
                "message": "Task cancelled successfully",
                "task_id": task_id,
                "removed_documents": int(removed)
            }
        else:
            return {
                "message": "Task cannot be cancelled (already completed or failed)",
                "task_id": task_id,
                "removed_documents": int(removed)
            }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to cancel task: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to cancel task: {str(e)}"
        )


@router.get("/processing/{task_id}/result")
async def get_processing_result(
    task_id: str,
    current_user: UserResponse = Depends(get_current_active_user),
    db: Database = Depends(get_mongodb)
):
    """
    Get the result of a completed processing task and save to database
    
    Args:
        task_id: Processing task ID
        current_user: Current authenticated user
        db: MongoDB database
        
    Returns:
        Document ID if saved successfully
    """
    try:
        task_status = async_processor.get_task_status(task_id)
        
        if not task_status:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Task not found"
            )
        
        # Verify user owns this task
        if task_status['user_id'] != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access denied"
            )
        
        # Check if task is completed
        if task_status['status'] != 'completed':
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Task not completed. Current status: {task_status['status']}"
            )
        
        # Get the task object to access result_pages
        task = async_processor.tasks.get(task_id)
        if not task or not task.result_pages:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Processing result not found"
            )
        
        # Create document object
        title = task.filename
        for ext in ['.pdf', '.docx', '.doc', '.txt', '.md', '.png', '.jpg', '.jpeg']:
            if title.lower().endswith(ext):
                title = title[:-len(ext)]
                break
        
        document = PDFDocument(
            title=title,
            filename=task.filename,
            user_id=current_user.id,
            pages=task.result_pages,
            total_pages=len(task.result_pages),
            file_size=task.file_size,
            uploaded_at=datetime.fromisoformat(task_status['created_at']),
            processed_at=datetime.fromisoformat(task_status['completed_at']),
            metadata={
                "original_filename": task.filename,
                "content_type": task.mime_type,
                "processing_task_id": task_id,
                # Store original file bytes to enable chatbot initialization later
                "original_bytes": task.original_file_hex
            }
        )
        
        # Convert to dict for MongoDB
        document_dict = document.model_dump()
        
        # Convert datetime to ISO format
        document_dict['uploaded_at'] = document_dict['uploaded_at'].isoformat() if isinstance(document_dict['uploaded_at'], datetime) else document_dict['uploaded_at']
        document_dict['processed_at'] = document_dict['processed_at'].isoformat() if isinstance(document_dict['processed_at'], datetime) else document_dict['processed_at']
        
        # Insert into MongoDB
        result = db.documents.insert_one(document_dict)
        
        logger.info(f"Document saved to MongoDB with ID: {result.inserted_id}")
        
        return {
            "message": "Document saved successfully",
            "document_id": str(result.inserted_id),
            "title": document.title,
            "total_pages": document.total_pages
        }
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to save processing result: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to save processing result: {str(e)}"
        )


@router.get("/supported-formats")
async def get_supported_formats():
    """
    Get all supported document formats
    
    Returns:
        Dictionary of supported formats organized by processor type
    """
    try:
        formats = universal_processor.get_supported_formats()
        
        # Add human-readable descriptions
        format_descriptions = {
            'pdf': 'PDF Documents',
            'word': 'Microsoft Word Documents', 
            'image': 'Image Files (with OCR)',
            'text': 'Text Files'
        }
        
        result = {}
        for processor_name, processor_formats in formats.items():
            result[processor_name] = {
                'description': format_descriptions.get(processor_name, processor_name.title()),
                'extensions': processor_formats['extensions'],
                'mime_types': processor_formats['mime_types']
            }
        
        return {
            'supported_formats': result,
            'total_extensions': sum(len(f['extensions']) for f in formats.values()),
            'processors_available': len(formats)
        }
        
    except Exception as e:
        logger.error(f"Failed to get supported formats: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to get supported formats: {str(e)}"
        )


@router.get("/performance")
async def get_performance_stats(
    current_user: UserResponse = Depends(get_current_active_user)
):
    """
    Get performance statistics (admin only for now)
    
    Args:
        current_user: Current authenticated user
        
    Returns:
        Performance statistics and system metrics
    """
    try:
        # For now, allow all authenticated users to see basic stats
        # In production, you might want to restrict this to admin users
        
        performance_report = performance_optimizer.get_performance_report()
        error_stats = error_handler.get_error_stats()
        
        return {
            "performance": performance_report,
            "errors": error_stats,
            "timestamp": datetime.utcnow().isoformat()
        }
        
    except Exception as e:
        logger.error(f"Failed to get performance stats: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to retrieve performance statistics"
        )


@router.get("/documents", response_model=List[PDFDocumentResponse])
async def get_user_documents(
    current_user: UserResponse = Depends(get_current_active_user),
    db: Database = Depends(get_mongodb)
):
    """
    Get all PDF documents for the current user
    
    Args:
        current_user: Current authenticated user
        db: MongoDB database
        
    Returns:
        List of PDFDocumentResponse objects
    """
    try:
        # Query documents for user
        documents = db.documents.find(
            {"user_id": current_user.id}
        ).sort("uploaded_at", -1)
        
        result = []
        for doc in documents:
            result.append(PDFDocumentResponse(
                id=str(doc['_id']),
                title=doc['title'],
                filename=doc['filename'],
                user_id=doc['user_id'],
                total_pages=doc['total_pages'],
                file_size=doc['file_size'],
                uploaded_at=doc['uploaded_at'],
                processed_at=doc.get('processed_at'),
                has_content=len(doc.get('pages', [])) > 0
            ))
        
        return result
        
    except Exception as e:
        logger.error(f"Failed to retrieve documents: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to retrieve documents: {str(e)}"
        )


@router.get("/document/{document_id}", response_model=PDFDocument)
async def get_document(
    document_id: str,
    current_user: UserResponse = Depends(get_current_active_user),
    db: Database = Depends(get_mongodb)
):
    """
    Get full PDF document with all content
    
    Args:
        document_id: MongoDB document ID
        current_user: Current authenticated user
        db: MongoDB database
        
    Returns:
        Complete PDFDocument object
    """
    try:
        # Validate ObjectId
        if not ObjectId.is_valid(document_id):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid document ID"
            )
        
        # Query document
        document = db.documents.find_one({
            "_id": ObjectId(document_id),
            "user_id": current_user.id
        })
        
        if not document:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found"
            )
        
        # Remove MongoDB _id field
        document.pop('_id', None)
        
        return PDFDocument(**document)
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to retrieve document: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to retrieve document: {str(e)}"
        )


@router.get("/document/{document_id}/page/{page_number}", response_model=PDFPage)
async def get_document_page(
    document_id: str,
    page_number: int,
    current_user: UserResponse = Depends(get_current_active_user),
    db: Database = Depends(get_mongodb)
):
    """
    Get a specific page from a PDF document
    
    Args:
        document_id: MongoDB document ID
        page_number: Page number (1-indexed)
        current_user: Current authenticated user
        db: MongoDB database
        
    Returns:
        PDFPage object
    """
    try:
        # Validate ObjectId
        if not ObjectId.is_valid(document_id):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid document ID"
            )
        
        # Query document
        document = db.documents.find_one({
            "_id": ObjectId(document_id),
            "user_id": current_user.id
        })
        
        if not document:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found"
            )
        
        # Find the requested page
        pages = document.get('pages', [])
        page = next((p for p in pages if p['page_number'] == page_number), None)
        
        if not page:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Page {page_number} not found"
            )
        
        return PDFPage(**page)
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to retrieve page: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to retrieve page: {str(e)}"
        )


@router.put("/document/{document_id}/content", response_model=MessageResponse)
async def update_content(
    document_id: str,
    update_request: ContentUpdateRequest,
    current_user: UserResponse = Depends(get_current_active_user),
    db: Database = Depends(get_mongodb)
):
    """
    Update a content block in a PDF document
    
    Args:
        document_id: MongoDB document ID
        update_request: Content update data
        current_user: Current authenticated user
        db: MongoDB database
        
    Returns:
        Success message
    """
    try:
        # Validate ObjectId
        if not ObjectId.is_valid(document_id):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid document ID"
            )
        
        # Update the specific content block
        result = db.documents.update_one(
            {
                "_id": ObjectId(document_id),
                "user_id": current_user.id,
                "pages.page_number": update_request.page_number
            },
            {
                "$set": {
                    "pages.$[page].content_blocks.$[block].content": update_request.new_content
                }
            },
            array_filters=[
                {"page.page_number": update_request.page_number},
                {"block.order": update_request.block_order}
            ]
        )
        
        if result.matched_count == 0:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document or content block not found"
            )
        
        logger.info(f"Content updated for document {document_id}, page {update_request.page_number}, block {update_request.block_order}")
        
        return MessageResponse(
            message="Content updated successfully",
            detail=f"Updated block {update_request.block_order} on page {update_request.page_number}"
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to update content: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update content: {str(e)}"
        )


@router.delete("/document/{document_id}", response_model=MessageResponse)
async def delete_document(
    document_id: str,
    current_user: UserResponse = Depends(get_current_active_user),
    db: Database = Depends(get_mongodb)
):
    """
    Delete a PDF document
    
    Args:
        document_id: MongoDB document ID
        current_user: Current authenticated user
        db: MongoDB database
        
    Returns:
        Success message
    """
    try:
        # Validate ObjectId
        if not ObjectId.is_valid(document_id):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid document ID"
            )
        
        # Delete document
        result = db.documents.delete_one({
            "_id": ObjectId(document_id),
            "user_id": current_user.id
        })
        
        if result.deleted_count == 0:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found"
            )
        
        logger.info(f"Document {document_id} deleted by user {current_user.id}")
        
        return MessageResponse(
            message="Document deleted successfully",
            detail=f"Document {document_id} has been removed"
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to delete document: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete document: {str(e)}"
        )


@router.post("/chat", response_model=ChatResponse)
async def chat_with_pdf(
    chat_request: ChatRequest,
    current_user: UserResponse = Depends(get_current_active_user),
    db: Database = Depends(get_mongodb)
):
    """
    Chat with a PDF document using Gemini AI
    
    Args:
        chat_request: Chat request with document ID and message
        current_user: Current authenticated user
        db: MongoDB database
        
    Returns:
        ChatResponse with AI response
    """
    try:
        # Check if Gemini service is available
        if not gemini_service.is_available():
            return ChatResponse(
                message=ChatMessage(
                    id=str(datetime.utcnow().timestamp()),
                    type="bot",
                    content="I apologize, but the AI chat service is currently unavailable. Please try again later."
                ),
                success=False,
                error_message="Gemini AI service not configured"
            )
        
        # Validate ObjectId
        if not ObjectId.is_valid(chat_request.document_id):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid document ID"
            )
        
        # Get document
        document = db.documents.find_one({
            "_id": ObjectId(chat_request.document_id),
            "user_id": current_user.id
        })
        
        if not document:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found"
            )
        
        # Get original PDF bytes from file storage or reconstruct from pages
        # For now, we'll use the document content for context
        document_text = ""
        for page in document.get('pages', []):
            for block in page.get('content_blocks', []):
                if block.get('type') in ['text', 'paragraph', 'heading']:
                    document_text += block.get('content', '') + "\n"
        
        # Prepare chat history for context
        chat_history = []
        if chat_request.chat_history:
            chat_history = [msg.model_dump() for msg in chat_request.chat_history]
        
        # For now, we'll create a simple context-based response
        # In production, you'd want to store and use the original PDF bytes
        
        # Create enhanced prompt with document context
        enhanced_prompt = f"""Document Title: {document.get('title', 'Untitled')}
Document Content (excerpts):
{document_text[:4000]}...

User Question: {chat_request.message}

Please answer the user's question based on the document content provided above."""
        
        # Generate response using Gemini (simplified for now without actual PDF upload)
        try:
            import os
            response = gemini_service.client.models.generate_content(
                model=os.getenv("GEMINI_MODEL", "gemini-1.5-flash"),
                contents=enhanced_prompt
            )
            
            if response and response.text:
                ai_response = response.text.strip()
            else:
                ai_response = "I apologize, but I couldn't generate a response to your question. Please try rephrasing it."
                
        except Exception as e:
            logger.error(f"Gemini API error: {e}")
            ai_response = "I'm experiencing technical difficulties. Please try again in a moment."
        
        # Create response message
        response_message = ChatMessage(
            id=str(datetime.utcnow().timestamp()),
            type="bot",
            content=ai_response
        )
        
        return ChatResponse(
            message=response_message,
            success=True
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to process chat request: {str(e)}")
        return ChatResponse(
            message=ChatMessage(
                id=str(datetime.utcnow().timestamp()),
                type="bot",
                content="I apologize, but I encountered an error processing your request. Please try again."
            ),
            success=False,
            error_message=str(e)
        )


@router.post("/summarize", response_model=SummaryResponse)
async def summarize_document(
    summary_request: SummaryRequest,
    current_user: UserResponse = Depends(get_current_active_user),
    db: Database = Depends(get_mongodb)
):
    """
    Generate a summary of a PDF document using Gemini AI
    
    Args:
        summary_request: Summary request with document ID
        current_user: Current authenticated user
        db: MongoDB database
        
    Returns:
        SummaryResponse with document summary
    """
    try:
        # Check if Gemini service is available
        if not gemini_service.is_available():
            return SummaryResponse(
                document_id=summary_request.document_id,
                summary="AI summarization service is currently unavailable.",
                success=False,
                error_message="Gemini AI service not configured"
            )
        
        # Validate ObjectId
        if not ObjectId.is_valid(summary_request.document_id):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid document ID"
            )
        
        # Get document
        document = db.documents.find_one({
            "_id": ObjectId(summary_request.document_id),
            "user_id": current_user.id
        })
        
        if not document:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found"
            )
        
        # Extract document text content
        document_text = ""
        for page in document.get('pages', []):
            for block in page.get('content_blocks', []):
                if block.get('type') in ['text', 'paragraph', 'heading']:
                    document_text += block.get('content', '') + "\n"
        
        # Create summarization prompt
        summary_prompt = f"""Please provide a comprehensive summary of the following document:

Title: {document.get('title', 'Untitled')}
Total Pages: {document.get('total_pages', 0)}

Document Content:
{document_text}

Please summarize the main topics, key points, and important conclusions in a clear and concise manner."""
        
        # Generate summary using Gemini
        try:
            import os
            response = gemini_service.client.models.generate_content(
                model=os.getenv("GEMINI_MODEL", "gemini-1.5-flash"),
                contents=summary_prompt
            )
            
            if response and response.text:
                summary_text = response.text.strip()
            else:
                summary_text = "I apologize, but I couldn't generate a summary for this document."
                
        except Exception as e:
            logger.error(f"Gemini API error during summarization: {e}")
            summary_text = "I'm experiencing technical difficulties generating the summary. Please try again later."
        
        return SummaryResponse(
            document_id=summary_request.document_id,
            summary=summary_text,
            success=True
        )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to summarize document: {str(e)}")
        return SummaryResponse(
            document_id=summary_request.document_id,
            summary="An error occurred while generating the summary.",
            success=False,
            error_message=str(e)
        )


@router.post("/chat/init", response_model=ChatInitResponse)
async def initialize_chat_session(
    chat_init: ChatInitRequest,
    current_user: UserResponse = Depends(get_current_active_user),
    db: Database = Depends(get_mongodb)
):
    """
    Initialize a chat session with PDF upload to Gemini
    
    Args:
        chat_init: Chat initialization request with document ID
        current_user: Current authenticated user
        db: MongoDB database
        
    Returns:
        ChatInitResponse with session ID and welcome message
    """
    try:
        # Check if Gemini service is available
        if not gemini_service.is_available():
            return ChatInitResponse(
                chat_session_id="",
                success=False,
                error_message="AI chat service is currently unavailable"
            )
        
        # Validate ObjectId
        if not ObjectId.is_valid(chat_init.document_id):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid document ID"
            )
        
        # Get document with original bytes
        document = db.documents.find_one({
            "_id": ObjectId(chat_init.document_id),
            "user_id": current_user.id
        })
        
        if not document:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document not found"
            )
        
        # Get original PDF bytes
        original_bytes_hex = document.get('metadata', {}).get('original_bytes')
        if not original_bytes_hex:
            return ChatInitResponse(
                chat_session_id="",
                success=False,
                error_message="Original PDF data not available for this document"
            )
        
        # Convert hex back to bytes
        try:
            pdf_bytes = bytes.fromhex(original_bytes_hex)
        except ValueError:
            return ChatInitResponse(
                chat_session_id="",
                success=False,
                error_message="Invalid PDF data format"
            )
        
        # Initialize chat session with Gemini
        session_id, welcome_message = await gemini_service.initialize_chat_session(
            chat_init.document_id,
            pdf_bytes,
            document['filename']
        )
        
        if session_id:
            return ChatInitResponse(
                chat_session_id=session_id,
                success=True,
                welcome_message=welcome_message
            )
        else:
            return ChatInitResponse(
                chat_session_id="",
                success=False,
                error_message=welcome_message  # Error message in this case
            )
        
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Failed to initialize chat session: {str(e)}")
        return ChatInitResponse(
            chat_session_id="",
            success=False,
            error_message=f"Failed to initialize chat: {str(e)}"
        )


@router.post("/chat/session", response_model=ChatSessionResponse)
async def chat_with_session(
    session_request: ChatSessionRequest,
    current_user: UserResponse = Depends(get_current_active_user)
):
    """
    Chat with PDF using an active session
    
    Args:
        session_request: Chat session request with session ID and message
        current_user: Current authenticated user
        
    Returns:
        ChatSessionResponse with AI response
    """
    try:
        # Check if Gemini service is available
        if not gemini_service.is_available():
            return ChatSessionResponse(
                message=ChatMessage(
                    id=str(datetime.utcnow().timestamp()),
                    type="bot",
                    content="AI chat service is currently unavailable."
                ),
                success=False,
                error_message="Gemini AI service not configured"
            )
        
        # Chat with the session
        ai_response, message_id = await gemini_service.chat_with_session(
            session_request.chat_session_id,
            session_request.message
        )
        
        if ai_response:
            return ChatSessionResponse(
                message=ChatMessage(
                    id=message_id or str(datetime.utcnow().timestamp()),
                    type="bot",
                    content=ai_response
                ),
                success=True
            )
        else:
            return ChatSessionResponse(
                message=ChatMessage(
                    id=str(datetime.utcnow().timestamp()),
                    type="bot",
                    content="I apologize, but I encountered an error processing your question."
                ),
                success=False,
                error_message=message_id  # Error message in this case
            )
        
    except Exception as e:
        logger.error(f"Failed to process chat session: {str(e)}")
        return ChatSessionResponse(
            message=ChatMessage(
                id=str(datetime.utcnow().timestamp()),
                type="bot",
                content="I apologize, but I encountered an error. Please try again."
            ),
            success=False,
            error_message=str(e)
        )

