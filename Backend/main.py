"""
LexiFlow AI - FastAPI Backend
Main application entry point
"""
from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from contextlib import asynccontextmanager

from config import settings
from database import init_database
from mongodb import MongoDB, init_mongodb
from async_processor import async_processor
from routers import auth
from routers import pdf
from routers import admin
import os
import platform
from starlette.types import ASGIApp, Receive, Scope, Send
from request_logger import log_request
from ws_manager import ws_manager
import asyncio
import psutil
from datetime import datetime
from mongodb import MongoDB
try:
    import pytesseract
except Exception:
    pytesseract = None


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Application lifespan events"""
    # Startup
    print("Starting LexiFlow AI Backend...")
    # Configure Tesseract path if available
    try:
        if pytesseract is not None:
            tesseract_path = settings.TESSERACT_PATH
            # On Windows, use a sensible default if not provided
            if not tesseract_path and platform.system().lower() == 'windows':
                common_paths = [
                    r"C:\\Program Files\\Tesseract-OCR\\tesseract.exe",
                    r"C:\\Program Files (x86)\\Tesseract-OCR\\tesseract.exe"
                ]
                for p in common_paths:
                    if os.path.exists(p):
                        tesseract_path = p
                        break
            if tesseract_path and os.path.exists(tesseract_path):
                pytesseract.pytesseract.tesseract_cmd = tesseract_path
                print(f"Configured Tesseract at: {tesseract_path}")
            else:
                if platform.system().lower() == 'windows':
                    print("Warning: Tesseract executable not found. Set TESSERACT_PATH in .env if OCR is needed.")
    except Exception as e:
        print(f"Warning: Failed to configure Tesseract: {e}")
    init_database()
    MongoDB.connect()
    init_mongodb()
    
    # Start async document processor
    await async_processor.start_worker()
    print("Async document processor started")
    
    print(f"Running in {settings.ENVIRONMENT} mode")

    # Background broadcasters for health and stats
    stop_event = asyncio.Event()

    async def broadcast_health_loop():
        while not stop_event.is_set():
            try:
                cpu_percent = psutil.cpu_percent(interval=0.2)
                memory = psutil.virtual_memory()
                disk = psutil.disk_usage('/')
                boot_time = psutil.boot_time()
                uptime_seconds = datetime.now().timestamp() - boot_time
                uptime_days = int(uptime_seconds // 86400)
                uptime_hours = int((uptime_seconds % 86400) // 3600)
                uptime_minutes = int((uptime_seconds % 3600) // 60)
                payload = {
                    "api": {"status": "healthy", "uptime": "99.9%", "response_time": "-", "last_check": datetime.now().isoformat()},
                    "server": {
                        "status": "healthy",
                        "uptime": f"{uptime_days}d {uptime_hours}h {uptime_minutes}m",
                        "cpu": f"{cpu_percent}%",
                        "memory": f"{round(memory.used / (1024**3), 1)}GB/{round(memory.total / (1024**3), 1)}GB",
                        "disk": f"{round(disk.used / (1024**3), 1)}GB/{round(disk.total / (1024**3), 1)}GB",
                        "last_check": datetime.now().isoformat()
                    }
                }
                await ws_manager.broadcast("health", {"type": "health", **payload})
            except Exception:
                pass
            await asyncio.wait_for(asyncio.sleep(10), timeout=None)

    async def broadcast_stats_loop():
        while not stop_event.is_set():
            try:
                db = MongoDB.get_database()
                total_documents = db.documents.count_documents({})
                pipeline = [{"$group": {"_id": None, "total_pages": {"$sum": {"$ifNull": ["$total_pages", 0]}}}}]
                agg = list(db.documents.aggregate(pipeline))
                total_pages = int(agg[0]["total_pages"]) if agg else 0
                size_bytes = 0
                for doc in db.documents.find({"metadata.original_bytes": {"$exists": True}}, {"metadata.original_bytes": 1}).limit(5000):
                    hex_str = doc.get("metadata", {}).get("original_bytes")
                    if isinstance(hex_str, str):
                        size_bytes += len(hex_str) // 2
                if size_bytes < 1024 * 1024:
                    storage_used_human = f"{round(size_bytes/1024, 2)}KB"
                elif size_bytes < 1024 * 1024 * 1024:
                    storage_used_human = f"{round(size_bytes/(1024**2), 2)}MB"
                else:
                    storage_used_human = f"{round(size_bytes/(1024**3), 2)}GB"
                payload = {
                    "total_documents": int(total_documents),
                    "total_pages": int(total_pages),
                    "storage_used": storage_used_human,
                    "storage_used_bytes": int(size_bytes)
                }
                await ws_manager.broadcast("stats", {"type": "stats", **payload})
            except Exception:
                pass
            await asyncio.wait_for(asyncio.sleep(10), timeout=None)

    health_task = asyncio.create_task(broadcast_health_loop())
    stats_task = asyncio.create_task(broadcast_stats_loop())
    yield
    # Shutdown
    print("Shutting down LexiFlow AI Backend...")
    
    # Stop async document processor
    await async_processor.stop_worker()
    print("Async document processor stopped")
    
    # Stop broadcasters
    stop_event.set()
    for t in [health_task, stats_task]:
        try:
            t.cancel()
        except Exception:
            pass
    MongoDB.close()


# Initialize FastAPI application
app = FastAPI(
    title="LexiFlow AI API",
    description="Backend API for LexiFlow AI PDF Reader with intelligent document processing",
    version="1.0.0",
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc"
)


# Configure CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Include routers
app.include_router(auth.router)
app.include_router(pdf.router)
app.include_router(admin.router)


# Root endpoint
@app.get("/", tags=["Root"])
async def root():
    """
    Root endpoint - API health check
    """
    return {
        "message": "Welcome to LexiFlow AI API",
        "version": "1.0.0",
        "status": "operational",
        "docs": "/docs",
        "environment": settings.ENVIRONMENT
    }


# Health check endpoint
@app.get("/health", tags=["Health"])
async def health_check():
    """
    Health check endpoint for monitoring
    """
    return JSONResponse(
        status_code=status.HTTP_200_OK,
        content={
            "status": "healthy",
            "environment": settings.ENVIRONMENT,
            "version": "1.0.0"
        }
    )


# Simple access logging middleware for admin logs
@app.middleware("http")
async def access_log_middleware(request, call_next):
    client_ip = request.client.host if request.client else "unknown"
    method = request.method
    path = request.url.path
    response = await call_next(request)
    try:
        log_request(method, path, response.status_code, client_ip)
        # Push to WebSocket subscribers in near real-time
        asyncio.create_task(ws_manager.broadcast("logs", {
            "method": method,
            "endpoint": path,
            "status": response.status_code,
            "ip": client_ip
        }))
    except Exception:
        # Never block request on logging errors
        pass
    return response


# Custom exception handlers
@app.exception_handler(404)
async def not_found_handler(request, exc):
    """Handle 404 errors"""
    return JSONResponse(
        status_code=status.HTTP_404_NOT_FOUND,
        content={
            "error": "Not Found",
            "detail": "The requested resource was not found",
            "status_code": 404
        }
    )


@app.exception_handler(500)
async def internal_error_handler(request, exc):
    """Handle 500 errors"""
    return JSONResponse(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        content={
            "error": "Internal Server Error",
            "detail": "An unexpected error occurred",
            "status_code": 500
        }
    )


if __name__ == "__main__":
    import uvicorn
    
    uvicorn.run(
        "main:app",
        host="0.0.0.0",
        port=8000,
        reload=settings.ENVIRONMENT == "development"
    )

