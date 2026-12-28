"""Tests for GPS Haversine auto-stage updates and stage coordinate CRUD (Task 06)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from conftest import auth
from models import AuditLog, BusLocationLog
from services.gps import haversine_m


def _set_stage_coords(world, db):
    coords = [
        (8.3350, 80.4109),  # Alpha
        (8.3526, 80.5063),  # Bravo
        (8.1981, 80.5204),  # Charlie
        (8.1333, 80.5667),  # Delta
    ]
    for stage, (lat, lon) in zip(world["stages"], coords):
        stage.latitude = lat
        stage.longitude = lon
    db.commit()


def test_haversine_distance_sanity():
    assert haversine_m(8.3350, 80.4109, 8.3350, 80.4109) < 0.01
    # ~0.001 deg latitude is ~111 m
    d = haversine_m(8.3350, 80.4109, 8.3360, 80.4109)
    assert 105 < d < 120


def test_auto_stage_update_rules_and_audit_log(client, world, db):
    _set_stage_coords(world, db)
    headers = auth(world["conductor_token"])

    # Accurate ping within 150 m of Alpha updates current_stage_id
    r = client.post("/api/v1/conductor/location", headers=headers, json={
        "latitude": 8.3355, "longitude": 80.4109, "accuracy_m": 20, "speed_kmh": 18, "heading": 90,
    })
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["accepted"] is True and body["stage_changed"] is True
    assert body["stage_status"] == "updated"
    assert body["current_stage_id"] == world["stages"][0].id
    assert body["current_stage_source"] == "gps"

    # Immediate repeat ping is rate-limited
    r_fast = client.post("/api/v1/conductor/location", headers=headers, json={
        "latitude": 8.3526, "longitude": 80.5063, "accuracy_m": 15,
    })
    assert r_fast.status_code == 200 and r_fast.json()["rate_limited"] is True

    # Age last_location_at past min ping interval
    world["bus"].last_location_at = datetime.now(timezone.utc) - timedelta(seconds=20)
    db.commit()

    # Low accuracy (> 50 m) stores live location but does NOT change stage
    r_low = client.post("/api/v1/conductor/location", headers=headers, json={
        "latitude": 8.3526, "longitude": 80.5063, "accuracy_m": 95,
    })
    assert r_low.status_code == 200, r_low.text
    assert r_low.json()["stage_status"] == "low_accuracy"
    assert r_low.json()["stage_changed"] is False
    assert r_low.json()["current_stage_id"] == world["stages"][0].id

    # Between stages (> 150 m) stores live location but does NOT change stage
    world["bus"].last_location_at = datetime.now(timezone.utc) - timedelta(seconds=20)
    db.commit()
    r_far = client.post("/api/v1/conductor/location", headers=headers, json={
        "latitude": 8.3440, "longitude": 80.4600, "accuracy_m": 15,
    })
    assert r_far.status_code == 200, r_far.text
    assert r_far.json()["stage_status"] == "between_stages"
    assert r_far.json()["current_stage_id"] == world["stages"][0].id

    # Manual stage override takes precedence during cooldown
    r_manual = client.put("/api/v1/conductor/current-stage", headers=headers,
                          json={"stage_id": world["stages"][2].id})
    assert r_manual.status_code == 200 and r_manual.json()["current_stage_source"] == "manual"
    world["bus"].last_location_at = datetime.now(timezone.utc) - timedelta(seconds=20)
    db.commit()
    r_cd = client.post("/api/v1/conductor/location", headers=headers, json={
        "latitude": 8.3526, "longitude": 80.5063, "accuracy_m": 15,
    })
    assert r_cd.status_code == 200 and r_cd.json()["stage_status"] == "manual_override_cooldown"
    assert r_cd.json()["current_stage_id"] == world["stages"][2].id

    # Both GPS and manual stage updates are audited, and logs are persisted
    actions = db.scalars(select(AuditLog.action)).all()
    assert "bus.stage_auto_updated" in actions
    assert "bus.stage_manual_updated" in actions
    assert db.query(BusLocationLog).filter_by(bus_id=world["bus"].id).count() == 4


def test_invalid_coordinates_and_admin_stage_crud(client, world):
    assert client.post(
        "/api/v1/conductor/location",
        headers=auth(world["conductor_token"]),
        json={"latitude": 120, "longitude": 80.4, "accuracy_m": 20},
    ).status_code == 422

    admin_h = auth(world["admin_token"])
    route_id = world["route"].id
    # Missing longitude rejected
    assert client.post(
        f"/api/v1/admin/routes/{route_id}/stages", headers=admin_h,
        json={"name": "Echo", "latitude": 8.1},
    ).status_code == 422
    # Create with paired coords
    r = client.post(
        f"/api/v1/admin/routes/{route_id}/stages", headers=admin_h,
        json={"name": "Echo", "distance_from_origin_km": 40, "latitude": 8.1001, "longitude": 80.6002},
    )
    assert r.status_code == 201, r.text
    stage = next(s for s in r.json()["stages"] if s["name"] == "Echo")
    assert stage["latitude"] == 8.1001 and stage["longitude"] == 80.6002

    # Clear both coords cleanly via PATCH null
    r2 = client.patch(
        f"/api/v1/admin/routes/{route_id}/stages/{stage['id']}", headers=admin_h,
        json={"latitude": None, "longitude": None},
    )
    assert r2.status_code == 200, r2.text
    cleared = next(s for s in r2.json()["stages"] if s["id"] == stage["id"])
    assert cleared["latitude"] is None and cleared["longitude"] is None
