"""Owner payout bank details (account number encrypted at rest)."""

from __future__ import annotations

import re
from datetime import datetime, timezone

from deps import AppError
from models import BusOwner
from security import decrypt_pii, encrypt_pii

_ACCOUNT_RE = re.compile(r"^\d{6,20}$")


def clean_text(value: str, label: str) -> str:
    value = " ".join((value or "").split())
    if len(value) < 2 or len(value) > 100:
        raise AppError(422, f"{label} must be between 2 and 100 characters.")
    return value


def clean_account_number(value: str) -> str:
    value = re.sub(r"[\s-]", "", value or "")
    if not _ACCOUNT_RE.match(value):
        raise AppError(422, "Account number must contain 6 to 20 digits only.")
    return value


def is_configured(owner: BusOwner) -> bool:
    return bool(owner.account_number_enc and owner.bank_name and owner.account_holder_name)


def save(owner: BusOwner, bank_name: str, bank_branch: str, holder: str, account_number: str | None) -> None:
    """Save the details. When editing, a blank account number keeps the saved one."""
    keep_number = is_configured(owner) and not (account_number or "").strip()
    number = None if keep_number else clean_account_number(account_number or "")
    owner.bank_name = clean_text(bank_name, "Bank name")
    owner.bank_branch = clean_text(bank_branch, "Branch")
    owner.account_holder_name = clean_text(holder, "Account holder name")
    if number is not None:
        owner.account_number_enc = encrypt_pii(number)
        owner.account_last4 = number[-4:]
    owner.bank_details_updated_at = datetime.now(timezone.utc)


def masked(owner: BusOwner) -> str | None:
    return f"****{owner.account_last4}" if owner.account_last4 else None


def owner_view(owner: BusOwner) -> dict:
    """What the owner sees: never the full account number."""
    if not is_configured(owner):
        return {"configured": False}
    return {
        "configured": True,
        "bank_name": owner.bank_name,
        "bank_branch": owner.bank_branch,
        "account_holder_name": owner.account_holder_name,
        "account_number_masked": masked(owner),
        "bank_details_updated_at": owner.bank_details_updated_at.isoformat()
        if owner.bank_details_updated_at else None,
    }


def admin_view(owner: BusOwner) -> dict:
    """What an administrator sees when paying the owner: includes the full account number."""
    if not is_configured(owner):
        return {"configured": False}
    return {**owner_view(owner), "account_number": decrypt_pii(owner.account_number_enc)}


def snapshot(owner: BusOwner) -> str:
    """Masked text stored on a payout batch (the full number is never copied there)."""
    return f"{owner.bank_name} - {owner.account_holder_name} - {masked(owner)}"
