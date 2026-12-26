"""GPS live tracking and Haversine automatic stage updates (Task 06)."""

from __future__ import annotations

import math
from datetime import datetime, timezone
from decimal import Decimal
from typing import Iterable

from sqlalchemy.orm import Session

from config import get_settings
from models import Bus, BusLocationLog, RouteStage, User
from services import audit

EARTH_RADIUS_M = 6_371_000.0


def haversine_m(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance between two WGS-84 coordinates in meters."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def is_location_live(last_location_at: datetime | None, now: datetime | None = None) -> bool:
    if last_location_at is None:
        return False
    ref = now or datetime.now(timezone.utc)
    return (ref - last_location_at).total_seconds() <= get_settings().gps_stale_seconds


def find_nearest_stage(
    stages: Iterable[RouteStage], latitude: float, longitude: float
) -> tuple[RouteStage | None, float | None]:
    nearest: RouteStage | None = None
    best_dist: float | None = None
    for stage in stages:
        if not stage.is_active or stage.latitude is None or stage.longitude is None:
            continue
        dist = haversine_m(latitude, longitude, float(stage.latitude), float(stage.longitude))
        if best_dist is None or dist < best_dist:
            best_dist = dist
            nearest = stage
    return nearest, best_dist


def _coord_float(val: Decimal | None) -> float | None:
    return float(val) if val is not None else None


def bus_location_payload(bus: Bus, *, include_details: bool = True, now: datetime | None = None) -> dict:
    """Serialize bus GPS telemetry; ``include_details=False`` keeps public payload minimal."""
    stage = bus.current_stage
    data = {
        "bus_id": bus.id,
        "plate_number": bus.plate_number,
        "latitude": _coord_float(bus.last_latitude),
        "longitude": _coord_float(bus.last_longitude),
        "current_stage_id": bus.current_stage_id,
        "current_stage_name": stage.name if stage else None,
        "current_stage_source": bus.current_stage_source,
        "last_location_at": bus.last_location_at.isoformat() if bus.last_location_at else None,
        "is_live": is_location_live(bus.last_location_at, now=now),
    }
    if include_details:
        route = bus.route
        data.update(
            {
                "status": bus.status,
                "route_id": bus.route_id,
                "route_code": route.route_code if route else None,
                "route_name": route.name if route else None,
                "accuracy_m": (
                    float(bus.last_gps_accuracy_m) if bus.last_gps_accuracy_m is not None else None
                ),
                "current_stage_updated_at": (
                    bus.current_stage_updated_at.isoformat()
                    if bus.current_stage_updated_at
                    else None
                ),
            }
        )
    return data


def record_location(
    db: Session,
    actor: User,
    bus: Bus,
    *,
    latitude: float,
    longitude: float,
    accuracy_m: float,
    speed_kmh: float | None = None,
    heading: float | None = None,
) -> dict:
    """Store latest bus GPS ping and auto-update stage when accuracy/radius rules pass."""
    settings = get_settings()
    now = datetime.now(timezone.utc)

    current_stage = bus.current_stage
    if (
        bus.last_location_at is not None
        and (now - bus.last_location_at).total_seconds() < settings.gps_min_ping_interval_seconds
    ):
        return {
            "accepted": False,
            "rate_limited": True,
            "stage_changed": False,
            "stage_status": "rate_limited",
            "current_stage_id": bus.current_stage_id,
            "current_stage_name": current_stage.name if current_stage else None,
            "current_stage_source": bus.current_stage_source,
            "nearest_stage_id": None,
            "nearest_stage_name": None,
            "distance_m": None,
            "accuracy_m": accuracy_m,
            "last_location_at": bus.last_location_at.isoformat(),
        }

    bus.last_latitude = Decimal(f"{latitude:.6f}")
    bus.last_longitude = Decimal(f"{longitude:.6f}")
    bus.last_gps_accuracy_m = Decimal(f"{accuracy_m:.2f}")
    bus.last_location_at = now
    db.add(
        BusLocationLog(
            bus_id=bus.id,
            latitude=bus.last_latitude,
            longitude=bus.last_longitude,
            accuracy_m=bus.last_gps_accuracy_m,
            speed_kmh=Decimal(f"{speed_kmh:.2f}") if speed_kmh is not None else None,
            heading=Decimal(f"{heading:.2f}") if heading is not None else None,
            recorded_at=now,
        )
    )

    stages = bus.route.stages if bus.route is not None else []
    nearest, dist_m = find_nearest_stage(stages, latitude, longitude)
    stage_changed = False
    stage_status: str

    in_manual_cooldown = (
        bus.current_stage_source == "manual"
        and bus.current_stage_updated_at is not None
        and (now - bus.current_stage_updated_at).total_seconds()
        < settings.gps_override_cooldown_seconds
    )

    if in_manual_cooldown:
        stage_status = "manual_override_cooldown"
    elif accuracy_m > settings.gps_max_accuracy_m:
        stage_status = "low_accuracy"
    elif nearest is None or dist_m is None:
        stage_status = "no_stage_coords"
    elif dist_m > settings.gps_stage_radius_m:
        stage_status = "between_stages"
    elif bus.current_stage_id == nearest.id:
        stage_status = "unchanged"
    else:
        previous_id = bus.current_stage_id
        previous_name = current_stage.name if current_stage else None
        bus.current_stage_id = nearest.id
        bus.current_stage_source = "gps"
        bus.current_stage_updated_at = now
        current_stage = nearest
        stage_changed = True
        stage_status = "updated"
        audit.record(
            db,
            actor,
            "bus.stage_auto_updated",
            "bus",
            bus.id,
            category="route",
            details=(
                f"{bus.plate_number}: stage auto-updated to '{nearest.name}' "
                f"(distance {round(dist_m)} m, accuracy ±{round(accuracy_m)} m)"
            ),
            before={"current_stage_id": previous_id, "name": previous_name},
            after={
                "current_stage_id": nearest.id,
                "name": nearest.name,
                "source": "gps",
                "distance_m": round(dist_m, 1),
                "accuracy_m": round(accuracy_m, 1),
            },
        )

    db.commit()
    return {
        "accepted": True,
        "rate_limited": False,
        "stage_changed": stage_changed,
        "stage_status": stage_status,
        "current_stage_id": bus.current_stage_id,
        "current_stage_name": current_stage.name if current_stage else None,
        "current_stage_source": bus.current_stage_source,
        "nearest_stage_id": nearest.id if nearest else None,
        "nearest_stage_name": nearest.name if nearest else None,
        "distance_m": round(dist_m, 1) if dist_m is not None else None,
        "accuracy_m": round(accuracy_m, 1),
        "latitude": _coord_float(bus.last_latitude),
        "longitude": _coord_float(bus.last_longitude),
        "last_location_at": now.isoformat(),
    }
