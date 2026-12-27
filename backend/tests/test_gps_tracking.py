"""Tests for public, owner and admin live bus GPS tracking read APIs (Task 07)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from conftest import PASSWORD, auth, login
from models import Bus, BusOwner
from services import accounts


def test_live_bus_read_apis_isolation_stale_and_no_pii(client, world, db):
    now = datetime.now(timezone.utc)
    bus = world["bus"]
    bus.last_latitude = 8.3350
    bus.last_longitude = 80.4109
    bus.last_gps_accuracy_m = 12.5
    bus.last_location_at = now
    bus.current_stage_id = world["stages"][0].id
    bus.current_stage_source = "gps"

    bus2 = world["bus2"]
    bus2.last_latitude = 8.3526
    bus2.last_longitude = 80.5063
    bus2.last_gps_accuracy_m = 20.0
    bus2.last_location_at = now - timedelta(seconds=120)  # stale (> 60 s)

    # Create a second owner with a bus that must stay isolated
    other_u = accounts.build_user(
        db, role="owner", full_name="Other Owner", mobile="0711000099",
        nic="198112345679", email="other@example.com", password=PASSWORD, status="active",
    )
    other_owner = BusOwner(user_id=other_u.id, business_name="Other Lines", brn="PV-99", status="approved")
    db.add(other_owner)
    db.flush()
    other_bus = Bus(
        owner_id=other_owner.id, plate_number="NP-9999", chassis_number="CHASSIS-99",
        route_id=world["route"].id, seat_capacity=40, status="active",
        last_latitude=8.2, last_longitude=80.5, last_gps_accuracy_m=15, last_location_at=now,
    )
    db.add(other_bus)
    db.commit()

    # Public endpoint: no PII, marks stale bus correctly
    pub = client.get(f"/api/v1/routes/{world['route'].id}/live-buses")
    assert pub.status_code == 200, pub.text
    pub_items = {i["plate_number"]: i for i in pub.json()["items"]}
    assert pub_items["NB-1111"]["is_live"] is True
    assert pub_items["NB-2222"]["is_live"] is False
    for item in pub_items.values():
        assert set(item.keys()) == {
            "bus_id", "plate_number", "latitude", "longitude", "current_stage_id",
            "current_stage_name", "current_stage_source", "last_location_at", "is_live",
        }

    # Owner endpoint: strictly scoped to own fleet
    other_tok = login(client, "0711000099")
    owner1_plates = {i["plate_number"] for i in client.get(
        "/api/v1/owner/fleet/locations", headers=auth(world["owner_token"])
    ).json()["items"]}
    owner2_plates = {i["plate_number"] for i in client.get(
        "/api/v1/owner/fleet/locations", headers=auth(other_tok)
    ).json()["items"]}
    assert owner1_plates == {"NB-1111", "NB-2222"}
    assert owner2_plates == {"NP-9999"}

    # Admin endpoint: sees all, supports live_only and route_id filters
    all_live = client.get(
        f"/api/v1/admin/fleet/locations?route_id={world['route'].id}&live_only=true",
        headers=auth(world["admin_token"]),
    )
    assert all_live.status_code == 200
    assert {i["plate_number"] for i in all_live.json()["items"]} == {"NB-1111", "NP-9999"}
