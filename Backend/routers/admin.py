"""
Admin API routes for LexiFlow AI
Provides administrative functionality for user management, system health, and analytics
"""
from fastapi import APIRouter, Depends, HTTPException, status, Query, Header
from fastapi.responses import JSONResponse, StreamingResponse
from typing import Optional, List, Dict, Any
import sqlite3
from datetime import datetime, timedelta
import csv
import io
import os
import psutil
import json

from database import get_db_connection
from mongodb import MongoDB

router = APIRouter(prefix="/api/admin", tags=["Admin"])


def verify_admin_auth(x_admin_auth: Optional[str] = Header(None), 
                     x_admin_email: Optional[str] = Header(None)):
    """
    Verify admin authentication
    For now, this is a simple check - in production, use proper JWT tokens
    """
    if not x_admin_auth or x_admin_auth != "true":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Admin authentication required"
        )
    
    if not x_admin_email or x_admin_email != "admin@lexiflow":
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid admin credentials"
        )
    
    return x_admin_email


# User Management Endpoints
@router.get("/users")
async def get_users(
    page: int = Query(1, ge=1),
    limit: int = Query(50, ge=1, le=100),
    search: Optional[str] = Query(None),
    admin_email: str = Depends(verify_admin_auth),
    db: sqlite3.Connection = Depends(get_db_connection)
):
    """
    Get all users from the database with pagination and search
    """
    try:
        cursor = db.cursor()
        
        # Base query
        base_query = """
            SELECT 
                id, 
                full_name,
                email, 
                CASE WHEN is_active = 1 THEN 'user' ELSE 'inactive' END as role,
                created_at,
                updated_at as last_login
            FROM users
        """
        
        # Add search filter if provided
        params = []
        if search:
            base_query += " WHERE email LIKE ? OR full_name LIKE ?"
            search_param = f"%{search}%"
            params.extend([search_param, search_param])
        
        # Add pagination
        offset = (page - 1) * limit
        query = base_query + " ORDER BY created_at DESC LIMIT ? OFFSET ?"
        params.extend([limit, offset])
        
        # Execute query
        cursor.execute(query, params)
        users = []
        
        for row in cursor.fetchall():
            user_dict = dict(row)
            # Format dates for frontend
            if user_dict['created_at']:
                user_dict['created_at'] = user_dict['created_at'][:10]  # YYYY-MM-DD
            if user_dict['last_login']:
                user_dict['last_login'] = user_dict['last_login'][:16].replace('T', ' ')  # YYYY-MM-DD HH:MM
            
            users.append(user_dict)
        
        # Get total count for pagination
        count_query = "SELECT COUNT(*) as total FROM users"
        count_params = []
        if search:
            count_query += " WHERE email LIKE ? OR full_name LIKE ?"
            count_params.extend([search_param, search_param])
        
        cursor.execute(count_query, count_params)
        total = cursor.fetchone()['total']
        
        return {
            "users": users,
            "total": total,
            "page": page,
            "limit": limit,
            "pages": (total + limit - 1) // limit
        }
        
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch users: {str(e)}"
        )


@router.get("/users/{user_id}")
async def get_user(
    user_id: int,
    admin_email: str = Depends(verify_admin_auth),
    db: sqlite3.Connection = Depends(get_db_connection)
):
    """Get a specific user by ID"""
    try:
        cursor = db.cursor()
        cursor.execute("""
            SELECT id, full_name, email, is_active, created_at, updated_at
            FROM users WHERE id = ?
        """, (user_id,))
        
        user = cursor.fetchone()
        if not user:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        
        return dict(user)
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch user: {str(e)}"
        )


@router.put("/users/{user_id}")
async def update_user(
    user_id: int,
    user_data: Dict[str, Any],
    admin_email: str = Depends(verify_admin_auth),
    db: sqlite3.Connection = Depends(get_db_connection)
):
    """Update a user's information"""
    try:
        cursor = db.cursor()
        
        # Check if user exists
        cursor.execute("SELECT id FROM users WHERE id = ?", (user_id,))
        if not cursor.fetchone():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        
        # Build update query dynamically
        allowed_fields = ['full_name', 'email', 'is_active']
        update_fields = []
        params = []
        
        for field, value in user_data.items():
            if field in allowed_fields:
                update_fields.append(f"{field} = ?")
                params.append(value)
        
        if not update_fields:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No valid fields to update"
            )
        
        # Add updated_at timestamp
        update_fields.append("updated_at = CURRENT_TIMESTAMP")
        params.append(user_id)
        
        query = f"UPDATE users SET {', '.join(update_fields)} WHERE id = ?"
        cursor.execute(query, params)
        
        return {"message": "User updated successfully"}
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to update user: {str(e)}"
        )


@router.delete("/users/{user_id}")
async def delete_user(
    user_id: int,
    admin_email: str = Depends(verify_admin_auth),
    db: sqlite3.Connection = Depends(get_db_connection)
):
    """Delete a user (soft delete by setting is_active = 0)"""
    try:
        cursor = db.cursor()
        
        # Check if user exists
        cursor.execute("SELECT id FROM users WHERE id = ?", (user_id,))
        if not cursor.fetchone():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User not found"
            )
        
        # Soft delete - set is_active to 0
        cursor.execute("""
            UPDATE users 
            SET is_active = 0, updated_at = CURRENT_TIMESTAMP 
            WHERE id = ?
        """, (user_id,))
        
        return {"message": "User deactivated successfully"}
        
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete user: {str(e)}"
        )


# System Health Endpoints
@router.get("/health/mongodb")
async def get_mongodb_health(admin_email: str = Depends(verify_admin_auth)):
    """Get MongoDB connection health"""
    try:
        # Test MongoDB connection
        db = MongoDB.get_database()
        stats = db.command("serverStatus")
        
        return {
            "status": "healthy",
            "connections": stats.get("connections", {}).get("current", 0),
            "last_check": datetime.now().isoformat(),
            "version": stats.get("version", "unknown"),
            "uptime": stats.get("uptime", 0)
        }
    except Exception as e:
        return {
            "status": "unhealthy",
            "error": str(e),
            "last_check": datetime.now().isoformat()
        }


@router.get("/health/sqlite")
async def get_sqlite_health(
    admin_email: str = Depends(verify_admin_auth),
    db: sqlite3.Connection = Depends(get_db_connection)
):
    """Get SQLite database health"""
    try:
        cursor = db.cursor()
        
        # Test connection and get database info
        cursor.execute("SELECT COUNT(*) as user_count FROM users")
        user_count = cursor.fetchone()['user_count']
        
        # Get database file size
        db_path = "lexiflow.db"
        db_size = os.path.getsize(db_path) if os.path.exists(db_path) else 0
        db_size_mb = round(db_size / (1024 * 1024), 2)
        
        return {
            "status": "healthy",
            "size": f"{db_size_mb}MB",
            "user_count": user_count,
            "last_backup": "2024-10-26 03:00",  # Placeholder
            "last_check": datetime.now().isoformat()
        }
    except Exception as e:
        return {
            "status": "unhealthy",
            "error": str(e),
            "last_check": datetime.now().isoformat()
        }


@router.get("/health/server")
async def get_server_health(admin_email: str = Depends(verify_admin_auth)):
    """Get server system health"""
    try:
        # Get system information
        cpu_percent = psutil.cpu_percent(interval=1)
        memory = psutil.virtual_memory()
        disk = psutil.disk_usage('/')
        boot_time = psutil.boot_time()
        
        # Calculate uptime
        uptime_seconds = datetime.now().timestamp() - boot_time
        uptime_days = int(uptime_seconds // 86400)
        uptime_hours = int((uptime_seconds % 86400) // 3600)
        uptime_minutes = int((uptime_seconds % 3600) // 60)
        
        return {
            "status": "healthy",
            "uptime": f"{uptime_days}d {uptime_hours}h {uptime_minutes}m",
            "cpu": f"{cpu_percent}%",
            "memory": f"{round(memory.used / (1024**3), 1)}GB/{round(memory.total / (1024**3), 1)}GB",
            "disk": f"{round(disk.used / (1024**3), 1)}GB/{round(disk.total / (1024**3), 1)}GB",
            "last_check": datetime.now().isoformat()
        }
    except Exception as e:
        return {
            "status": "unhealthy",
            "error": str(e),
            "last_check": datetime.now().isoformat()
        }


# Documents and Analytics Endpoints
@router.get("/documents/stats")
async def get_document_stats(
    admin_email: str = Depends(verify_admin_auth),
    db: sqlite3.Connection = Depends(get_db_connection)
):
    """Get document processing statistics"""
    try:
        # For now, return mock data since document tables aren't defined yet
        # In a real implementation, you'd query your documents table
        
        cursor = db.cursor()
        cursor.execute("SELECT COUNT(*) as user_count FROM users")
        user_count = cursor.fetchone()['user_count']
        
        return {
            "total_documents": user_count * 10,  # Mock calculation
            "total_pages": user_count * 150,     # Mock calculation
            "ocr_completed": user_count * 8,     # Mock calculation
            "ocr_pending": 5,
            "ocr_failed": 2,
            "storage_used": f"{round(user_count * 0.5, 1)}GB"
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch document stats: {str(e)}"
        )


@router.get("/logs")
async def get_logs(
    limit: int = Query(100, ge=1, le=1000),
    admin_email: str = Depends(verify_admin_auth)
):
    """Get recent API logs"""
    try:
        # Mock log data - in production, you'd read from actual log files
        logs = []
        for i in range(min(limit, 20)):
            logs.append({
                "id": i + 1,
                "method": ["GET", "POST", "PUT", "DELETE"][i % 4],
                "endpoint": ["/api/auth/login", "/api/documents", "/api/upload", "/api/health"][i % 4],
                "status": [200, 201, 400, 500][i % 4],
                "timestamp": (datetime.now() - timedelta(minutes=i*5)).isoformat(),
                "ip": f"192.168.1.{100 + (i % 10)}"
            })
        
        return logs
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch logs: {str(e)}"
        )


@router.get("/config")
async def get_config(admin_email: str = Depends(verify_admin_auth)):
    """Get system configuration"""
    try:
        return {
            "environment": os.getenv("ENVIRONMENT", "development"),
            "ai_model": "gpt-4-vision-preview",
            "api_keys": {
                "openai": "sk-proj-*********************",
                "mongodb": "mongodb+srv://***:***@cluster",
                "jwt_secret": "*********************"
            },
            "version": "1.2.3",
            "build": f"build-{datetime.now().strftime('%Y.%m.%d')}"
        }
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch config: {str(e)}"
        )


# Export Endpoints
@router.get("/export/users")
async def export_users(
    format: str = Query("csv", regex="^(csv|json)$"),
    admin_email: str = Depends(verify_admin_auth),
    db: sqlite3.Connection = Depends(get_db_connection)
):
    """Export users data as CSV or JSON"""
    try:
        cursor = db.cursor()
        cursor.execute("""
            SELECT id, full_name, email, is_active, created_at, updated_at
            FROM users ORDER BY created_at DESC
        """)
        
        users = [dict(row) for row in cursor.fetchall()]
        
        if format == "csv":
            # Create CSV
            output = io.StringIO()
            if users:
                writer = csv.DictWriter(output, fieldnames=users[0].keys())
                writer.writeheader()
                writer.writerows(users)
            
            response = StreamingResponse(
                io.BytesIO(output.getvalue().encode()),
                media_type="text/csv",
                headers={"Content-Disposition": f"attachment; filename=users_export_{datetime.now().strftime('%Y%m%d')}.csv"}
            )
            return response
        
        else:  # JSON format
            response = StreamingResponse(
                io.BytesIO(json.dumps(users, indent=2).encode()),
                media_type="application/json",
                headers={"Content-Disposition": f"attachment; filename=users_export_{datetime.now().strftime('%Y%m%d')}.json"}
            )
            return response
            
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to export users: {str(e)}"
        )


@router.get("/export/logs")
async def export_logs(
    format: str = Query("csv", regex="^(csv|json)$"),
    admin_email: str = Depends(verify_admin_auth)
):
    """Export logs data as CSV or JSON"""
    try:
        # Get logs data (using the same mock data for now)
        logs = []
        for i in range(100):
            logs.append({
                "id": i + 1,
                "method": ["GET", "POST", "PUT", "DELETE"][i % 4],
                "endpoint": ["/api/auth/login", "/api/documents", "/api/upload", "/api/health"][i % 4],
                "status": [200, 201, 400, 500][i % 4],
                "timestamp": (datetime.now() - timedelta(minutes=i*5)).isoformat(),
                "ip": f"192.168.1.{100 + (i % 10)}"
            })
        
        if format == "csv":
            # Create CSV
            output = io.StringIO()
            if logs:
                writer = csv.DictWriter(output, fieldnames=logs[0].keys())
                writer.writeheader()
                writer.writerows(logs)
            
            response = StreamingResponse(
                io.BytesIO(output.getvalue().encode()),
                media_type="text/csv",
                headers={"Content-Disposition": f"attachment; filename=logs_export_{datetime.now().strftime('%Y%m%d')}.csv"}
            )
            return response
        
        else:  # JSON format
            response = StreamingResponse(
                io.BytesIO(json.dumps(logs, indent=2).encode()),
                media_type="application/json",
                headers={"Content-Disposition": f"attachment; filename=logs_export_{datetime.now().strftime('%Y%m%d')}.json"}
            )
            return response
            
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to export logs: {str(e)}"
        )
