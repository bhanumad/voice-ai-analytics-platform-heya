"""
admin_router.py  —  Heya AI Voice Analytics
Admin-only endpoints: user management, enhanced client overview.

Endpoints:
    GET    /admin/users              list all platform users
    POST   /admin/users              create a new user
    DELETE /admin/users/{user_id}    delete a user
    GET    /admin/clients/overview   clients with quality + queue + last activity
"""

import uuid
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func

from sqlalchemy import text as sa_text

from auth import CurrentUser, get_current_user, hash_password
from database import Client, User, Call, AudioInsight, get_db

router = APIRouter(prefix="/admin", tags=["admin"])


def _require_admin(user: CurrentUser) -> None:
    if not user.is_admin:
        raise HTTPException(status_code=403, detail="Admin access required")


# ── Models ────────────────────────────────────────────────────────────────────

class CreateUserRequest(BaseModel):
    email:     str
    password:  str
    role:      str            # 'client' | 'heya_admin'
    client_id: Optional[str] = None   # required when role='client'


# ── Users ─────────────────────────────────────────────────────────────────────

@router.get("/users")
def list_users(user: CurrentUser = Depends(get_current_user)):
    _require_admin(user)
    with get_db() as db:
        rows = (
            db.query(User, Client)
            .outerjoin(Client, User.client_id == Client.id)
            .order_by(User.created_at.desc())
            .all()
        )
        return {
            "total": len(rows),
            "users": [
                {
                    "user_id":     u.id,
                    "email":       u.email,
                    "role":        u.role,
                    "client_id":   u.client_id,
                    "client_name": c.name if c else None,
                    "created_at":  str(u.created_at),
                }
                for u, c in rows
            ],
        }


@router.post("/users", status_code=201)
def create_user(
    req:  CreateUserRequest,
    user: CurrentUser = Depends(get_current_user),
):
    _require_admin(user)

    if req.role not in ("client", "heya_admin"):
        raise HTTPException(400, "role must be 'client' or 'heya_admin'")
    if req.role == "client" and not req.client_id:
        raise HTTPException(400, "client_id is required for role='client'")
    if not req.email.strip() or not req.password:
        raise HTTPException(400, "email and password are required")

    with get_db() as db:
        if db.query(User).filter(User.email == req.email).first():
            raise HTTPException(409, f"User with email '{req.email}' already exists")

        if req.client_id:
            if not db.query(Client).filter(Client.id == req.client_id).first():
                raise HTTPException(404, f"Client '{req.client_id}' not found")

        new_user = User(
            id              = str(uuid.uuid4()),
            email           = req.email.strip().lower(),
            hashed_password = hash_password(req.password),
            role            = req.role,
            client_id       = req.client_id or None,
        )
        db.add(new_user)

    return {"status": "created", "user_id": new_user.id, "email": new_user.email}


@router.delete("/users/{user_id}")
def delete_user(
    user_id: str,
    user:    CurrentUser = Depends(get_current_user),
):
    _require_admin(user)
    if user_id == user.user_id:
        raise HTTPException(400, "Cannot delete your own account")

    with get_db() as db:
        target = db.query(User).filter(User.id == user_id).first()
        if not target:
            raise HTTPException(404, "User not found")
        db.delete(target)

    return {"status": "deleted", "user_id": user_id}


# ── Enhanced client overview ──────────────────────────────────────────────────

@router.get("/feed")
def platform_feed(
    limit: int = 50,
    user:  CurrentUser = Depends(get_current_user),
):
    """Recent calls across ALL clients — God View live feed."""
    _require_admin(user)
    limit = max(1, min(limit, 100))

    with get_db() as db:
        rows = db.execute(sa_text("""
            SELECT
                c.id             AS call_id,
                c.client_id,
                cl.name          AS client_name,
                c.direction,
                c.start_timstamp AS start_timestamp,
                c.duration_ms,
                c.processing_status,
                c.call_successful,
                ai.engagement_score,
                ai.conversation_flow,
                ai.dominant_emotion
            FROM calls c
            LEFT JOIN audio_insights ai ON ai.call_id = c.id
            LEFT JOIN clients cl ON cl.id = c.client_id
            ORDER BY c.start_timstamp DESC NULLS LAST, c.id DESC
            LIMIT :lim
        """), {"lim": limit}).fetchall()

    from quality import compute_quality_score, quality_grade

    result = []
    for r in rows:
        qs = qg = None
        if r.engagement_score is not None:
            qs = compute_quality_score(
                float(r.engagement_score), r.conversation_flow,
                r.call_successful, r.dominant_emotion,
            )
            qg = quality_grade(qs)
        result.append({
            "call_id":           r.call_id,
            "client_id":         r.client_id,
            "client_name":       r.client_name,
            "direction":         r.direction,
            "start_timestamp":   r.start_timestamp,
            "duration_ms":       r.duration_ms,
            "processing_status": r.processing_status,
            "call_successful":   r.call_successful,
            "engagement_score":  float(r.engagement_score) if r.engagement_score else None,
            "conversation_flow": r.conversation_flow,
            "dominant_emotion":  r.dominant_emotion,
            "quality_score":     qs,
            "quality_grade":     qg,
        })

    return {"count": len(result), "calls": result}


@router.get("/clients/overview")
def clients_overview(user: CurrentUser = Depends(get_current_user)):
    """
    All clients enriched with:
      - last_call_at      most recent call timestamp
      - pending_queue     calls waiting for audio pipeline
      - avg_quality       platform quality score average
    """
    _require_admin(user)

    with get_db() as db:
        clients = db.query(Client).order_by(Client.name).all()

        result = []
        for c in clients:
            total_calls = (
                db.query(func.count(Call.id))
                .filter(Call.client_id == c.id).scalar() or 0
            )
            processed = (
                db.query(func.count(AudioInsight.id))
                .join(Call, AudioInsight.call_id == Call.id)
                .filter(Call.client_id == c.id).scalar() or 0
            )
            successful = (
                db.query(func.count(Call.id))
                .filter(Call.client_id == c.id, Call.call_successful == True)
                .scalar() or 0
            )
            avg_eng = (
                db.query(func.avg(AudioInsight.engagement_score))
                .join(Call, AudioInsight.call_id == Call.id)
                .filter(Call.client_id == c.id).scalar()
            )
            last_call = (
                db.query(func.max(Call.start_timstamp))
                .filter(Call.client_id == c.id).scalar()
            )
            pending = (
                db.query(func.count(Call.id))
                .filter(Call.client_id == c.id,
                        Call.processing_status == "pending_audio").scalar() or 0
            )
            user_count = (
                db.query(func.count(User.id))
                .filter(User.client_id == c.id).scalar() or 0
            )

            result.append({
                "client_id":       c.id,
                "name":            c.name,
                "folder_name":     c.folder_name,
                "total_calls":     total_calls,
                "processed_calls": processed,
                "pending_queue":   pending,
                "success_rate":    round(successful / (total_calls or 1) * 100, 1),
                "avg_engagement":  round(float(avg_eng), 1) if avg_eng else None,
                "last_call_at":    str(last_call) if last_call else None,
                "user_count":      user_count,
                "created_at":      str(c.created_at),
            })

        total_pending = sum(r["pending_queue"] for r in result)
        total_users   = db.query(func.count(User.id)).scalar() or 0

    return {
        "total_clients": len(result),
        "total_pending": total_pending,
        "total_users":   total_users,
        "clients":       result,
    }
