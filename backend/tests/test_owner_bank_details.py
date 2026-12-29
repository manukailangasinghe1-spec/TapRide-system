"""Owner payout bank details, payouts using them, and the bank receipt number."""

from __future__ import annotations

from sqlalchemy import select

from conftest import auth

ACCOUNT = "123456789012"
DETAILS = {"bank_name": "Bank of Ceylon", "bank_branch": "Polonnaruwa",
           "account_holder_name": "Alpha Transport", "account_number": ACCOUNT}


def _save(client, world, **override):
    return client.put("/api/v1/owner/bank-details", headers=auth(world["owner_token"]),
                      json={**DETAILS, **override})


def _disburse(client, world, amount=1000):
    return client.post("/api/v1/admin/settlements/disburse", headers=auth(world["admin_token"]), json={
        "owner_id": world["owner"].id, "gross_amount": amount, "period_month": "2026-12"})


def test_owner_without_details_sees_not_configured(client, world):
    r = client.get("/api/v1/owner/bank-details", headers=auth(world["owner_token"]))
    assert r.status_code == 200
    assert r.json() == {"configured": False}


def test_owner_saves_details_and_number_is_masked_and_encrypted(client, world, db):
    from models import BusOwner
    r = _save(client, world)
    assert r.status_code == 200, r.text
    assert r.json()["account_number_masked"] == "****9012"
    got = client.get("/api/v1/owner/bank-details", headers=auth(world["owner_token"]))
    assert got.json()["configured"] is True
    assert ACCOUNT not in got.text and ACCOUNT not in r.text
    db.expire_all()
    owner = db.scalar(select(BusOwner).where(BusOwner.id == world["owner"].id))
    assert owner.account_number_enc.startswith("v1:") and ACCOUNT not in owner.account_number_enc
    assert owner.account_last4 == "9012"


def test_owner_edits_details_and_can_keep_the_saved_number(client, world):
    # The first save still needs an account number.
    assert _save(client, world, account_number="").status_code == 422
    assert _save(client, world).status_code == 200
    admin_url = f"/api/v1/admin/owners/{world['owner'].id}/bank-details"

    for blank in ("", "  ", None):
        r = _save(client, world, bank_branch="Kandy", account_number=blank)
        assert r.status_code == 200, r.text
        assert r.json()["bank_branch"] == "Kandy" and r.json()["account_number_masked"] == "****9012"
    assert client.get(admin_url, headers=auth(world["admin_token"])).json()["account_number"] == ACCOUNT

    assert _save(client, world, account_number="123").status_code == 422
    assert _save(client, world, account_number="5550001234").json()["account_number_masked"] == "****1234"
    assert client.get(admin_url, headers=auth(world["admin_token"])).json()["account_number"] == "5550001234"


def test_validation_errors(client, world):
    assert _save(client, world, account_number="12ab56").status_code == 422
    assert _save(client, world, account_number="12345").status_code == 422
    assert _save(client, world, bank_name=" ").status_code == 422
    assert _save(client, world, account_holder_name="").status_code == 422
    # spaces and dashes in the number are accepted and removed
    ok = _save(client, world, account_number="1234 5678-9012")
    assert ok.status_code == 200 and ok.json()["account_number_masked"] == "****9012"


def test_only_owners_can_use_owner_endpoints(client, world):
    for token in ("pax_token", "conductor_token", "driver_token", "admin_token"):
        h = auth(world[token])
        assert client.get("/api/v1/owner/bank-details", headers=h).status_code == 403, token
        assert client.put("/api/v1/owner/bank-details", headers=h, json=DETAILS).status_code == 403, token


def test_admin_sees_full_number_and_view_is_audited(client, world):
    assert _save(client, world).status_code == 200
    h = auth(world["admin_token"])
    r = client.get(f"/api/v1/admin/owners/{world['owner'].id}/bank-details", headers=h)
    assert r.status_code == 200, r.text
    assert r.json()["account_number"] == ACCOUNT and r.json()["bank_name"] == "Bank of Ceylon"
    logs = client.get("/api/v1/admin/audit-logs", headers=h)
    assert "owner.bank_details_viewed" in logs.text and "owner.bank_details_updated" in logs.text
    assert ACCOUNT not in logs.text, "the account number must never be written to the audit log"


def test_admin_bank_endpoint_rules(client, world):
    h = auth(world["admin_token"])
    assert client.get("/api/v1/admin/owners/999999/bank-details", headers=h).status_code == 404
    assert client.get(f"/api/v1/admin/owners/{world['owner'].id}/bank-details", headers=h).json() == {"configured": False}
    for token in ("owner_token", "pax_token", "conductor_token"):
        r = client.get(f"/api/v1/admin/owners/{world['owner'].id}/bank-details", headers=auth(world[token]))
        assert r.status_code == 403, token


def test_payout_needs_saved_bank_details_and_stores_masked_snapshot(client, world):
    blocked = _disburse(client, world)
    assert blocked.status_code == 409
    assert "bank details" in blocked.json()["detail"]
    assert _save(client, world).status_code == 200
    ok = _disburse(client, world)
    assert ok.status_code == 201, ok.text
    body = ok.json()
    assert body["bank_account"] == "Bank of Ceylon - Alpha Transport - ****9012"
    assert ACCOUNT not in ok.text
    assert body["status"] == "PROCESSING" and body["bank_receipt_number"] is None


def test_receipt_number_is_recorded_once_and_owner_sees_it(client, world):
    _save(client, world)
    batch = _disburse(client, world).json()
    h = auth(world["admin_token"])
    url = f"/api/v1/admin/settlements/{batch['id']}/receipt"
    assert client.post(url, headers=h, json={"bank_receipt_number": "ab"}).status_code == 422
    assert client.post(url, headers=h, json={"bank_receipt_number": "bad receipt!"}).status_code == 422
    ok = client.post(url, headers=h, json={"bank_receipt_number": "BOC/2026-12345"})
    assert ok.status_code == 200, ok.text
    assert ok.json()["bank_receipt_number"] == "BOC/2026-12345" and ok.json()["receipt_recorded_at"]
    assert ok.json()["status"] == "PROCESSING"
    assert client.post(url, headers=h, json={"bank_receipt_number": "BOC/OTHER-1"}).status_code == 409
    mine = client.get("/api/v1/owner/payouts", headers=auth(world["owner_token"])).json()["items"]
    assert [p["bank_receipt_number"] for p in mine] == ["BOC/2026-12345"]


def test_receipt_endpoint_rules(client, world, db):
    from models import Settlement
    h = auth(world["admin_token"])
    assert client.post("/api/v1/admin/settlements/999999/receipt", headers=h,
                       json={"bank_receipt_number": "REF-0001"}).status_code == 404
    _save(client, world)
    batch = _disburse(client, world).json()
    url = f"/api/v1/admin/settlements/{batch['id']}/receipt"
    assert client.post(url, headers=auth(world["owner_token"]),
                       json={"bank_receipt_number": "REF-0001"}).status_code == 403
    row = db.scalar(select(Settlement).where(Settlement.id == batch["id"]))
    row.status = "FAILED"
    db.commit()
    assert client.post(url, headers=h, json={"bank_receipt_number": "REF-0001"}).status_code == 409


def test_owner_payouts_empty_and_role_protected(client, world):
    r = client.get("/api/v1/owner/payouts", headers=auth(world["owner_token"]))
    assert r.status_code == 200 and r.json() == {"items": []}
    assert client.get("/api/v1/owner/payouts", headers=auth(world["pax_token"])).status_code == 403
