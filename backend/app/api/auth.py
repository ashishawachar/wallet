from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models import User
from app.schemas import (RegisterIn, LoginIn, TokenOut, UserOut, OnboardingIn,
                         ProfileUpdateIn)
from app.security import (hash_password, verify_password, create_token,
                          current_user, rate_limit)
from app.services import catalog, ledger
from app.config import get_settings

router = APIRouter(prefix="/api/auth", tags=["auth"])
settings = get_settings()


@router.post("/register", response_model=TokenOut)
def register(body: RegisterIn, request: Request, db: Session = Depends(get_db)):
    if not rate_limit(f"auth:{request.client.host}", settings.rate_limit_auth,
                      settings.rate_limit_window):
        raise HTTPException(429, "Too many attempts.")
    email = body.email.strip().lower()
    if db.execute(select(User).where(User.email == email)).scalar_one_or_none():
        raise HTTPException(409, "An account with that email already exists.")
    user = User(email=email, hashed_password=hash_password(body.password),
                full_name=body.full_name.strip(),
                base_currency=body.base_currency.upper()[:3])
    db.add(user)
    db.flush()
    catalog.seed_default_categories(db, user.id)
    db.commit()
    return TokenOut(access_token=create_token(user.id), user=UserOut.model_validate(user))


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, request: Request, db: Session = Depends(get_db)):
    if not rate_limit(f"auth:{request.client.host}", settings.rate_limit_auth,
                      settings.rate_limit_window):
        raise HTTPException(429, "Too many attempts.")
    user = db.execute(select(User).where(
        User.email == body.email.strip().lower())).scalar_one_or_none()
    if not user or not verify_password(body.password, user.hashed_password):
        raise HTTPException(401, "Incorrect email or password.")
    return TokenOut(access_token=create_token(user.id),
                    user=UserOut.model_validate(user))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user


@router.patch("/me", response_model=UserOut)
def update_me(body: ProfileUpdateIn, user: User = Depends(current_user),
              db: Session = Depends(get_db)):
    if body.full_name is not None and body.full_name.strip():
        user.full_name = body.full_name.strip()
    if body.base_currency:
        cur = body.base_currency.upper()[:3]
        if len(cur) != 3 or not cur.isalpha():
            raise HTTPException(422, "Currency must be a 3-letter ISO code.")
        user.base_currency = cur
    db.commit()
    return user


@router.post("/onboarding", response_model=UserOut)
def onboarding(body: OnboardingIn, user: User = Depends(current_user),
               db: Session = Depends(get_db)):
    if body.full_name:
        user.full_name = body.full_name.strip()
    user.base_currency = body.base_currency.upper()[:3]
    if body.account_name:
        catalog.create_account(db, user.id, name=body.account_name,
                               type="savings", currency=user.base_currency,
                               balance=body.starting_balance or 0,
                               is_primary=True)
    elif body.starting_balance:
        catalog.create_account(db, user.id, name="Primary account",
                               type="savings", currency=user.base_currency,
                               balance=body.starting_balance, is_primary=True)
    if body.monthly_income:
        from datetime import date
        ledger.create_rule(
            db, user.id, kind="income", amount=body.monthly_income,
            merchant="Salary", frequency="monthly",
            day_of_month=body.pay_day or 1, category_name="Income",
            start_date=date.today().replace(day=1))
    user.onboarding_done = True
    db.commit()
    return user
