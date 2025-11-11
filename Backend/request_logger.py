"""
Lightweight in-memory request logger for admin insights.
Stores recent API requests with method, path, status, ip, and timestamp.
"""
from collections import deque
from datetime import datetime
from typing import Deque, Dict, Any, List


# Keep only the most recent N requests in memory
MAX_REQUESTS: int = 1000
_requests: Deque[Dict[str, Any]] = deque(maxlen=MAX_REQUESTS)


def log_request(method: str, path: str, status: int, ip: str) -> None:
    _requests.appendleft({
        "id": int(datetime.utcnow().timestamp() * 1000),
        "method": method,
        "endpoint": path,
        "status": status,
        "ip": ip,
        "timestamp": datetime.utcnow().isoformat()
    })


def get_recent_requests(limit: int = 100) -> List[Dict[str, Any]]:
    if limit <= 0:
        return []
    return list(list(_requests)[:limit])


