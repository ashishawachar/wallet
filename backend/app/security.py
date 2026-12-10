"""Auth: bcrypt hashing + JWT bearer tokens + request deps."""
import time
from collections import defaultdict, deque
from datetime import datetime, timedelta
from typing import Optional

import jwt
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from app.config import get_settings
from app.db.session import get_db
from app.models import User

pwd_ctx = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer = HTTPBearer(auto_error=False)
settings = get_settings()


def hash_password(pw: str) -> str:
    return pwd_ctx.hash(pw)


def verify_password(pw: str, hashed: str) -> bool:
    try:
        return pwd_ctx.verify(pw, hashed)
    except Exception:
        return False


def create_token(user_id) -> str:
    now = datetime.utcnow()
    payload = {"sub": str(user_id), "iat": now,
               "exp": now + timedelta(minutes=settings.access_token_minutes)}
    return jwt.encode(payload, settings.secret_key, algorithm="HS256")


def decode_token(token: str) -> Optional[str]:
    try:
        return jwt.decode(token, settings.secret_key,
                          algorithms=["HS256"]).get("sub")
    except jwt.PyJWTError:
        return None


def current_user(creds: HTTPAuthorizationCredentials = Depends(bearer),
                 db: Session = Depends(get_db)) -> User:
    if not creds:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Not authenticated")
    uid = decode_token(creds.credentials)
    user = db.get(User, uid) if uid else None
    if not user or user.deleted_at:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Invalid token")
    return user


# ---- tiny in-memory rate limiter -------------------------------------------

_hits = defaultdict(deque)


def rate_limit(key: str, limit: int, window: int) -> bool:
    now = time.time()
    q = _hits[key]
    while q and q[0] < now - window:
        q.popleft()
    if len(q) >= limit:
        return False
    q.append(now)
    return True


def rate_limit_dep(kind: str):
    def dep(request: Request, user: User = Depends(current_user)):
        s = get_settings()
        limit = s.rate_limit_chat if kind == "chat" else s.rate_limit_auth
        key = f"{kind}:{user.id}:{request.client.host if request.client else '?'}"
        if not rate_limit(key, limit, s.rate_limit_window):
            raise HTTPException(429, "Too many requests — slow down a little.")
        return user
    return dep
