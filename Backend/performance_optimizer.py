"""
Performance Optimization System
Caching, memory management, and processing optimizations
"""
import asyncio
import hashlib
import json
import time
from typing import Dict, Any, Optional, List, Tuple
from datetime import datetime, timedelta
import logging
import psutil
import gc
from functools import wraps
from pathlib import Path

logger = logging.getLogger(__name__)


class MemoryCache:
    """In-memory cache with TTL and size limits"""
    
    def __init__(self, max_size: int = 100, default_ttl: int = 3600):
        self.cache: Dict[str, Dict[str, Any]] = {}
        self.max_size = max_size
        self.default_ttl = default_ttl
        self.access_times: Dict[str, float] = {}
    
    def _generate_key(self, *args, **kwargs) -> str:
        """Generate cache key from arguments"""
        key_data = {
            'args': args,
            'kwargs': sorted(kwargs.items())
        }
        key_string = json.dumps(key_data, sort_keys=True, default=str)
        return hashlib.md5(key_string.encode()).hexdigest()
    
    def get(self, key: str) -> Optional[Any]:
        """Get value from cache"""
        if key not in self.cache:
            return None
        
        entry = self.cache[key]
        
        # Check TTL
        if time.time() > entry['expires_at']:
            self.delete(key)
            return None
        
        # Update access time
        self.access_times[key] = time.time()
        
        logger.debug(f"Cache hit: {key}")
        return entry['value']
    
    def set(self, key: str, value: Any, ttl: Optional[int] = None) -> None:
        """Set value in cache"""
        ttl = ttl or self.default_ttl
        
        # Clean up if cache is full
        if len(self.cache) >= self.max_size:
            self._evict_lru()
        
        self.cache[key] = {
            'value': value,
            'created_at': time.time(),
            'expires_at': time.time() + ttl
        }
        self.access_times[key] = time.time()
        
        logger.debug(f"Cache set: {key}")
    
    def delete(self, key: str) -> None:
        """Delete key from cache"""
        if key in self.cache:
            del self.cache[key]
        if key in self.access_times:
            del self.access_times[key]
    
    def _evict_lru(self) -> None:
        """Evict least recently used item"""
        if not self.access_times:
            return
        
        lru_key = min(self.access_times.keys(), key=lambda k: self.access_times[k])
        self.delete(lru_key)
        logger.debug(f"Cache evicted LRU: {lru_key}")
    
    def clear(self) -> None:
        """Clear all cache"""
        self.cache.clear()
        self.access_times.clear()
    
    def cleanup_expired(self) -> int:
        """Remove expired entries"""
        current_time = time.time()
        expired_keys = [
            key for key, entry in self.cache.items()
            if current_time > entry['expires_at']
        ]
        
        for key in expired_keys:
            self.delete(key)
        
        if expired_keys:
            logger.debug(f"Cache cleanup: removed {len(expired_keys)} expired entries")
        
        return len(expired_keys)
    
    def stats(self) -> Dict[str, Any]:
        """Get cache statistics"""
        return {
            'size': len(self.cache),
            'max_size': self.max_size,
            'hit_ratio': getattr(self, '_hit_count', 0) / max(getattr(self, '_total_requests', 1), 1),
            'memory_usage_mb': sum(
                len(str(entry).encode()) for entry in self.cache.values()
            ) / (1024 * 1024)
        }


class PerformanceMonitor:
    """Monitor system performance and resource usage"""
    
    def __init__(self):
        self.metrics: Dict[str, List[float]] = {}
        self.start_time = time.time()
    
    def record_metric(self, name: str, value: float) -> None:
        """Record a performance metric"""
        if name not in self.metrics:
            self.metrics[name] = []
        
        self.metrics[name].append(value)
        
        # Keep only last 100 measurements
        if len(self.metrics[name]) > 100:
            self.metrics[name] = self.metrics[name][-100:]
    
    def get_system_stats(self) -> Dict[str, Any]:
        """Get current system statistics"""
        try:
            memory = psutil.virtual_memory()
            cpu_percent = psutil.cpu_percent(interval=0.1)
            
            return {
                'memory': {
                    'total_gb': round(memory.total / (1024**3), 2),
                    'available_gb': round(memory.available / (1024**3), 2),
                    'used_percent': memory.percent,
                    'free_gb': round(memory.free / (1024**3), 2)
                },
                'cpu': {
                    'usage_percent': cpu_percent,
                    'count': psutil.cpu_count()
                },
                'uptime_hours': round((time.time() - self.start_time) / 3600, 2)
            }
        except Exception as e:
            logger.warning(f"Failed to get system stats: {e}")
            return {}
    
    def get_metric_summary(self, name: str) -> Dict[str, float]:
        """Get summary statistics for a metric"""
        if name not in self.metrics or not self.metrics[name]:
            return {}
        
        values = self.metrics[name]
        return {
            'count': len(values),
            'avg': sum(values) / len(values),
            'min': min(values),
            'max': max(values),
            'recent': values[-1] if values else 0
        }
    
    def should_throttle(self) -> bool:
        """Check if system should throttle processing"""
        try:
            memory = psutil.virtual_memory()
            cpu_percent = psutil.cpu_percent(interval=0.1)
            
            # Throttle if memory usage > 85% or CPU > 90%
            return memory.percent > 85 or cpu_percent > 90
        except Exception:
            return False


class PerformanceOptimizer:
    """Main performance optimization system"""
    
    def __init__(self):
        self.cache = MemoryCache(max_size=200, default_ttl=1800)  # 30 minutes
        self.monitor = PerformanceMonitor()
        self.processing_queue_size = 0
        self.max_concurrent_tasks = 3
        self.cleanup_interval = 300  # 5 minutes
        self.last_cleanup = time.time()
    
    def cache_result(self, ttl: Optional[int] = None):
        """Decorator to cache function results"""
        def decorator(func):
            @wraps(func)
            async def wrapper(*args, **kwargs):
                # Generate cache key
                cache_key = self.cache._generate_key(func.__name__, *args, **kwargs)
                
                # Try to get from cache
                cached_result = self.cache.get(cache_key)
                if cached_result is not None:
                    return cached_result
                
                # Execute function and cache result
                start_time = time.time()
                result = await func(*args, **kwargs)
                execution_time = time.time() - start_time
                
                # Record performance metric
                self.monitor.record_metric(f"{func.__name__}_execution_time", execution_time)
                
                # Cache the result
                self.cache.set(cache_key, result, ttl)
                
                return result
            return wrapper
        return decorator
    
    def monitor_performance(self, metric_name: str = None):
        """Decorator to monitor function performance"""
        def decorator(func):
            @wraps(func)
            async def wrapper(*args, **kwargs):
                name = metric_name or func.__name__
                
                start_time = time.time()
                start_memory = self._get_memory_usage()
                
                try:
                    result = await func(*args, **kwargs)
                    
                    # Record successful execution
                    execution_time = time.time() - start_time
                    memory_used = self._get_memory_usage() - start_memory
                    
                    self.monitor.record_metric(f"{name}_time", execution_time)
                    self.monitor.record_metric(f"{name}_memory", memory_used)
                    
                    logger.debug(f"Performance: {name} took {execution_time:.2f}s, used {memory_used:.2f}MB")
                    
                    return result
                    
                except Exception as e:
                    # Record failed execution
                    execution_time = time.time() - start_time
                    self.monitor.record_metric(f"{name}_error_time", execution_time)
                    raise
                    
            return wrapper
        return decorator
    
    def _get_memory_usage(self) -> float:
        """Get current memory usage in MB"""
        try:
            process = psutil.Process()
            return process.memory_info().rss / (1024 * 1024)
        except Exception:
            return 0.0
    
    async def optimize_processing(self, task_func, *args, **kwargs):
        """Optimize task processing with throttling and resource management"""
        # Check if we should throttle
        if self.monitor.should_throttle():
            logger.warning("System under high load, throttling processing")
            await asyncio.sleep(1)
        
        # Limit concurrent tasks
        if self.processing_queue_size >= self.max_concurrent_tasks:
            logger.info("Processing queue full, waiting...")
            await asyncio.sleep(0.5)
        
        self.processing_queue_size += 1
        
        try:
            # Force garbage collection before heavy processing
            gc.collect()
            
            # Execute the task
            result = await task_func(*args, **kwargs)
            
            return result
            
        finally:
            self.processing_queue_size -= 1
            
            # Periodic cleanup
            if time.time() - self.last_cleanup > self.cleanup_interval:
                await self._periodic_cleanup()
    
    async def _periodic_cleanup(self):
        """Perform periodic cleanup tasks"""
        logger.debug("Performing periodic cleanup")
        
        # Clean expired cache entries
        expired_count = self.cache.cleanup_expired()
        
        # Force garbage collection
        collected = gc.collect()
        
        # Update cleanup time
        self.last_cleanup = time.time()
        
        logger.debug(f"Cleanup completed: {expired_count} cache entries, {collected} objects collected")
    
    def get_performance_report(self) -> Dict[str, Any]:
        """Get comprehensive performance report"""
        return {
            'system': self.monitor.get_system_stats(),
            'cache': self.cache.stats(),
            'processing': {
                'queue_size': self.processing_queue_size,
                'max_concurrent': self.max_concurrent_tasks
            },
            'metrics': {
                name: self.monitor.get_metric_summary(name)
                for name in self.monitor.metrics.keys()
            }
        }
    
    def optimize_memory(self):
        """Optimize memory usage"""
        # Clear cache if memory usage is high
        memory = psutil.virtual_memory()
        if memory.percent > 80:
            logger.warning("High memory usage, clearing cache")
            self.cache.clear()
        
        # Force garbage collection
        collected = gc.collect()
        logger.debug(f"Memory optimization: collected {collected} objects")
    
    async def preload_common_data(self):
        """Preload commonly used data into cache"""
        # This could include:
        # - Frequently used OCR models
        # - Common document templates
        # - User preferences
        logger.info("Preloading common data (placeholder)")
    
    def configure_for_load(self, expected_load: str):
        """Configure optimizer for expected load"""
        if expected_load == "high":
            self.max_concurrent_tasks = 2
            self.cache.max_size = 50
            logger.info("Configured for high load")
        elif expected_load == "medium":
            self.max_concurrent_tasks = 3
            self.cache.max_size = 100
            logger.info("Configured for medium load")
        else:  # low
            self.max_concurrent_tasks = 5
            self.cache.max_size = 200
            logger.info("Configured for low load")


# Global performance optimizer instance
performance_optimizer = PerformanceOptimizer()
