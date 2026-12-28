"""Owner removes a conductor/driver (soft remove)."""

from __future__ import annotations

import uuid
from datetime import date, timedelta

from sqlalchemy import select

from conftest import PASSWORD, auth
from services.reports import today_local


def _crew_by_mobile(client, world, mobile_tail: str, **params) -> dict:
    rows = client.get("/api/v1/owner/crew", headers=auth(world["owner_token"]), params=params).json()["items"]
    return next(c for c in rows if c["mobile"].endswith(mobile_tail))


def _remove(client, token, crew_id):
    return client.post(f"/api/v1/owner/crew/{crew_id}/remove", headers=auth(token))


def test_owner_can_remove_conductor_and_access_stops(client, world):
    crew = _crew_by_mobile(client, world, "10")
    assert crew["assignments"], "fixture conductor should have an open assignment"
    r = _remove(client, world["owner_token"], crew["id"])
    assert r.status_code == 200, r.text
    assert r.json() == {"status": "removed"}
    # old token stops working, a new sign-in is refused
    assert client.get("/api/v1/conductor/dashboard", headers=auth(world["conductor_token"])).status_code in (401, 403)
    login_r = client.post("/api/v1/auth/login", json={"identifier": "0722000010", "password": PASSWORD})
    assert login_r.status_code in (401, 403)


def test_removed_crew_hidden_from_list_but_available_on_request(client, world):
    crew = _crew_by_mobile(client, world, "10")
    assert _remove(client, world["owner_token"], crew["id"]).status_code == 200
    h = auth(world["owner_token"])
    visible = client.get("/api/v1/owner/crew", headers=h).json()["items"]
    assert crew["id"] not in [c["id"] for c in visible]
    everyone = client.get("/api/v1/owner/crew", headers=h, params={"include_removed": "true"}).json()["items"]
    removed = next(c for c in everyone if c["id"] == crew["id"])
    assert removed["removed_at"] is not None


def test_open_assignment_is_ended_and_future_one_deleted(client, world, db):
    from models import CrewAssignment
    crew = _crew_by_mobile(client, world, "10")
    future = CrewAssignment(crew_id=crew["id"], bus_id=world["bus2"].id,
                            assigned_from=date.today() + timedelta(days=30),
                            assigned_to=date.today() + timedelta(days=40))
    db.add(future)
    db.commit()
    assert _remove(client, world["owner_token"], crew["id"]).status_code == 200
    db.expire_all()
    rows = db.scalars(select(CrewAssignment).where(CrewAssignment.crew_id == crew["id"])).all()
    assert len(rows) == 1, "the future assignment is deleted, the running one is kept as history"
    # The server uses the Colombo calendar day (CI runs in UTC), so compare with the same helper.
    assert rows[0].assigned_to == today_local()


def test_other_owner_gets_404(client, world, db):
    from models import BusOwner
    from services import accounts
    from conftest import PASSWORD, login
    other_user = accounts.build_user(db, role="owner", full_name="Other Owner", mobile="0711000002",
                                     nic="197212345678", email="other@example.com", password=PASSWORD,
                                     status="active")
    db.add(BusOwner(user_id=other_user.id, business_name="Other Transport", brn="PV-2", status="approved"))
    db.commit()
    crew = _crew_by_mobile(client, world, "10")
    r = _remove(client, login(client, "0711000002"), crew["id"])
    assert r.status_code == 404
    # nothing changed for the real owner
    assert _crew_by_mobile(client, world, "10")["removed_at"] is None


def test_remove_twice_returns_409(client, world):
    crew = _crew_by_mobile(client, world, "10")
    assert _remove(client, world["owner_token"], crew["id"]).status_code == 200
    again = _remove(client, world["owner_token"], crew["id"])
    assert again.status_code == 409


def test_unknown_crew_returns_404(client, world):
    assert _remove(client, world["owner_token"], 999999).status_code == 404


def test_other_roles_cannot_remove(client, world):
    crew = _crew_by_mobile(client, world, "10")
    for token in ("pax_token", "conductor_token", "driver_token", "admin_token"):
        assert _remove(client, world[token], crew["id"]).status_code == 403, token


def test_past_cash_tickets_survive_removal(client, world, db):
    from models import CashTicket
    payload = {"client_reference": str(uuid.uuid4()), "from_stage_id": world["stages"][0].id,
               "to_stage_id": world["stages"][2].id, "fare_amount": 120, "passenger_count": 1}
    assert client.post("/api/v1/conductor/cash-tickets", headers=auth(world["conductor_token"]),
                       json=payload).status_code == 201
    crew = _crew_by_mobile(client, world, "10")
    assert _remove(client, world["owner_token"], crew["id"]).status_code == 200
    db.expire_all()
    assert db.scalar(select(CashTicket).where(CashTicket.conductor_id == crew["id"])) is not None


def test_removed_crew_cannot_be_assigned_or_reset(client, world):
    crew = _crew_by_mobile(client, world, "11")  # the driver
    assert _remove(client, world["owner_token"], crew["id"]).status_code == 200
    h = auth(world["owner_token"])
    assign = client.post("/api/v1/owner/assignments", headers=h, json={
        "crew_id": crew["id"], "bus_id": world["bus2"].id,
        "assigned_from": (date.today() + timedelta(days=1)).isoformat()})
    assert assign.status_code == 409
    assert client.post(f"/api/v1/owner/crew/{crew['id']}/reset-password", headers=h).status_code == 409


def test_remove_is_audited(client, world):
    crew = _crew_by_mobile(client, world, "10")
    assert _remove(client, world["owner_token"], crew["id"]).status_code == 200
    logs = client.get("/api/v1/admin/audit-logs", headers=auth(world["admin_token"]))
    assert logs.status_code == 200
    assert "crew.removed" in logs.text


def test_admin_cannot_reactivate_removed_crew(client, world):
    crew = _crew_by_mobile(client, world, "10")
    assert _remove(client, world["owner_token"], crew["id"]).status_code == 200
    r = client.post(f"/api/v1/admin/users/{crew['user_id']}/status", headers=auth(world["admin_token"]),
                    json={"status": "active", "reason": "mistake"})
    assert r.status_code == 409
    assert "removed" in r.json()["detail"]
