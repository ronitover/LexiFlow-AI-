"""
Async Document Processing System
Handles document processing in background with progress tracking
"""
import asyncio
import uuid
from typing import Dict, Any, Optional, List
from datetime import datetime, timedelta
from enum import Enum
import logging
from dataclasses import dataclass, asdict

from universal_document_processor import universal_processor
from models import PDFPage
from mongodb import MongoDB
from ws_manager import ws_manager


logger = logging.getLogger(__name__)


class ProcessingStatus(Enum):
    """Processing status enumeration"""
    QUEUED = "queued"
    PROCESSING = "processing"
    COMPLETED = "completed"
    FAILED = "failed"
    CANCELLED = "cancelled"


@dataclass
class ProcessingTask:
    """Processing task data structure"""
    task_id: str
    user_id: int
    filename: str
    file_size: int
    mime_type: str
    status: ProcessingStatus
    progress: float  # 0.0 to 100.0
    current_step: str
    estimated_remaining: Optional[int]  # seconds
    created_at: datetime
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    error_message: Optional[str] = None
    result_pages: Optional[List[PDFPage]] = None
    original_file_hex: Optional[str] = None
    
    def to_dict(self) -> Dict[str, Any]:
        """Convert to dictionary for JSON serialization"""
        data = asdict(self)
        # Convert datetime objects to ISO strings
        for key, value in data.items():
            if isinstance(value, datetime):
                data[key] = value.isoformat()
            elif isinstance(value, ProcessingStatus):
                data[key] = value.value
        return data


class AsyncDocumentProcessor:
    """Async document processor with progress tracking"""
    
    def __init__(self):
        self.tasks: Dict[str, ProcessingTask] = {}
        self.processing_queue = asyncio.Queue()
        self.worker_task: Optional[asyncio.Task] = None
        self.is_running = False
        
        # Processing steps for progress tracking
        self.processing_steps = [
            "Validating file format",
            "Reading file content", 
            "Extracting text and structure",
            "Processing images and tables",
            "Performing OCR if needed",
            "Finalizing document structure"
        ]
    
    async def start_worker(self):
        """Start the background worker"""
        if not self.is_running:
            self.is_running = True
            self.worker_task = asyncio.create_task(self._worker())
            logger.info("Async document processor worker started")
    
    async def stop_worker(self):
        """Stop the background worker"""
        self.is_running = False
        if self.worker_task:
            self.worker_task.cancel()
            try:
                await self.worker_task
            except asyncio.CancelledError:
                pass
            logger.info("Async document processor worker stopped")
    
    async def queue_document(self, 
                           file_bytes: bytes, 
                           filename: str, 
                           mime_type: str, 
                           user_id: int) -> str:
        """
        Queue a document for processing
        
        Args:
            file_bytes: Document content
            filename: Original filename
            mime_type: MIME type
            user_id: User ID
            
        Returns:
            Task ID for tracking progress
        """
        task_id = str(uuid.uuid4())
        
        # Create processing task
        task = ProcessingTask(
            task_id=task_id,
            user_id=user_id,
            filename=filename,
            file_size=len(file_bytes),
            mime_type=mime_type,
            status=ProcessingStatus.QUEUED,
            progress=0.0,
            current_step="Queued for processing",
            estimated_remaining=self._estimate_processing_time(len(file_bytes)),
            created_at=datetime.utcnow(),
            original_file_hex=file_bytes.hex()
        )
        
        # Store task
        self.tasks[task_id] = task
        # Persist initial task state
        try:
            db = MongoDB.get_database()
            db.processing_tasks.insert_one({
                **task.to_dict(),
                "status": task.status.value
            })
            await ws_manager.broadcast("stats", {"type": "tasks", "event": "queued"})
        except Exception:
            pass
        
        # Queue for processing
        await self.processing_queue.put((task_id, file_bytes))
        
        logger.info(f"Queued document {filename} for processing (task_id: {task_id})")
        return task_id
    
    def get_task_status(self, task_id: str) -> Optional[Dict[str, Any]]:
        """Get processing task status"""
        task = self.tasks.get(task_id)
        if not task:
            return None
        
        return task.to_dict()
    
    def get_user_tasks(self, user_id: int) -> List[Dict[str, Any]]:
        """Get all tasks for a user"""
        user_tasks = [
            task.to_dict() 
            for task in self.tasks.values() 
            if task.user_id == user_id
        ]
        # Sort by creation time, newest first
        return sorted(user_tasks, key=lambda x: x['created_at'], reverse=True)
    
    def cancel_task(self, task_id: str) -> bool:
        """Cancel a processing task"""
        task = self.tasks.get(task_id)
        if not task:
            return False
        
        if task.status in [ProcessingStatus.QUEUED, ProcessingStatus.PROCESSING]:
            task.status = ProcessingStatus.CANCELLED
            task.current_step = "Cancelled by user"
            logger.info(f"Cancelled task {task_id}")
            return True
        
        return False
    
    def cleanup_old_tasks(self, max_age_hours: int = 24):
        """Clean up old completed/failed tasks"""
        cutoff_time = datetime.utcnow() - timedelta(hours=max_age_hours)
        
        tasks_to_remove = []
        for task_id, task in self.tasks.items():
            if (task.status in [ProcessingStatus.COMPLETED, ProcessingStatus.FAILED, ProcessingStatus.CANCELLED] 
                and task.created_at < cutoff_time):
                tasks_to_remove.append(task_id)
        
        for task_id in tasks_to_remove:
            del self.tasks[task_id]
        
        if tasks_to_remove:
            logger.info(f"Cleaned up {len(tasks_to_remove)} old tasks")
    
    async def _worker(self):
        """Background worker that processes queued documents"""
        logger.info("Document processing worker started")
        
        while self.is_running:
            try:
                # Wait for a task with timeout
                try:
                    task_id, file_bytes = await asyncio.wait_for(
                        self.processing_queue.get(), 
                        timeout=1.0
                    )
                except asyncio.TimeoutError:
                    continue
                
                # Process the document
                await self._process_document(task_id, file_bytes)
                
            except asyncio.CancelledError:
                break
            except Exception as e:
                logger.error(f"Worker error: {e}")
                # Continue processing other tasks
    
    async def _process_document(self, task_id: str, file_bytes: bytes):
        """Process a single document"""
        task = self.tasks.get(task_id)
        if not task:
            logger.error(f"Task {task_id} not found")
            return
        
        # Check if task was cancelled
        if task.status == ProcessingStatus.CANCELLED:
            return
        
        try:
            # Update task status
            task.status = ProcessingStatus.PROCESSING
            task.started_at = datetime.utcnow()
            task.progress = 0.0
            
            logger.info(f"Starting processing of {task.filename} (task_id: {task_id})")
            
            # Process document with progress updates
            pages = await self._process_with_progress(task, file_bytes)
            
            # Mark as completed
            task.status = ProcessingStatus.COMPLETED
            task.progress = 100.0
            task.current_step = "Processing completed"
            task.completed_at = datetime.utcnow()
            task.result_pages = pages
            task.estimated_remaining = 0
            
            logger.info(f"Completed processing of {task.filename} (task_id: {task_id})")
            # Persist update
            try:
                db = MongoDB.get_database()
                db.processing_tasks.update_one({"task_id": task.task_id}, {"$set": task.to_dict()}, upsert=True)
                await ws_manager.broadcast("stats", {"type": "tasks", "event": "completed"})
            except Exception:
                pass
            
        except Exception as e:
            # Mark as failed
            task.status = ProcessingStatus.FAILED
            task.error_message = str(e)
            task.current_step = f"Failed: {str(e)}"
            task.completed_at = datetime.utcnow()
            task.estimated_remaining = 0
            
            logger.error(f"Failed to process {task.filename} (task_id: {task_id}): {e}")
            try:
                db = MongoDB.get_database()
                db.processing_tasks.update_one({"task_id": task.task_id}, {"$set": task.to_dict()}, upsert=True)
                await ws_manager.broadcast("stats", {"type": "tasks", "event": "failed"})
            except Exception:
                pass
    
    async def _process_with_progress(self, task: ProcessingTask, file_bytes: bytes) -> List[PDFPage]:
        """Process document with progress updates"""
        total_steps = len(self.processing_steps)
        pages = []  # Initialize pages variable
        
        for i, step in enumerate(self.processing_steps):
            # Check if cancelled
            if task.status == ProcessingStatus.CANCELLED:
                raise Exception("Processing cancelled by user")
            
            # Update progress
            progress = (i / total_steps) * 100
            task.progress = progress
            task.current_step = step
            
            # Estimate remaining time
            if task.started_at:
                elapsed = (datetime.utcnow() - task.started_at).total_seconds()
                if progress > 0:
                    total_estimated = elapsed * (100 / progress)
                    task.estimated_remaining = max(0, int(total_estimated - elapsed))
            
            logger.debug(f"Task {task.task_id}: {step} ({progress:.1f}%)")
            
            # Simulate processing time for each step
            if i == 0:  # Validating file format
                await asyncio.sleep(0.1)
            elif i == 1:  # Reading file content
                await asyncio.sleep(0.2)
            elif i == 2:  # Extracting text and structure
                # This is where the actual processing happens
                # Map page progress to the 30%-90% interval of the overall progress
                def page_progress(done: int, total: int, processor: str):
                    try:
                        frac = done / max(total, 1)
                        task.progress = 30.0 + (frac * 60.0)
                        task.current_step = f"Processing pages {done}/{total}"
                    except Exception:
                        pass

                pages, _ = await universal_processor.process_document(
                    file_bytes,
                    task.filename,
                    task.mime_type,
                    progress_cb=page_progress
                )
                await asyncio.sleep(0.5)  # Simulate additional processing
            elif i == 3:  # Processing images and tables
                await asyncio.sleep(0.3)
            elif i == 4:  # Performing OCR if needed
                await asyncio.sleep(0.4)
            elif i == 5:  # Finalizing document structure
                await asyncio.sleep(0.1)
        
        return pages
    
    def _estimate_processing_time(self, file_size: int) -> int:
        """Estimate processing time based on file size"""
        # Base time: 2 seconds
        base_time = 2
        
        # Additional time based on file size (1 second per MB)
        size_mb = file_size / (1024 * 1024)
        size_time = int(size_mb * 1)
        
        return base_time + size_time


# Global async processor instance
async_processor = AsyncDocumentProcessor()
