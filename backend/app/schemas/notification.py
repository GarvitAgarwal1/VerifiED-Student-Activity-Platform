from pydantic import BaseModel, Field
from typing import List, Optional
from datetime import datetime


class NotificationItem(BaseModel):
    id: str
    title: str
    message: str
    type: str = "info"
    entity_type: Optional[str] = None
    entity_id: Optional[int] = None
    is_read: bool = False
    created_at: Optional[datetime] = None


class NotificationListResponse(BaseModel):
    items: List[NotificationItem] = Field(default_factory=list)
    total: int
    unread_count: int
