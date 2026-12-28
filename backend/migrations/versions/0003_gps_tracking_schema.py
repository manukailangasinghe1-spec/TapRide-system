"""add GPS tracking schema for stages and buses (Task 05)

Revision ID: 9a3e5c1f7d02
Revises: 7c1f9a2e4b01
Create Date: 2026-12-26 21:25:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "9a3e5c1f7d02"
down_revision: Union[str, Sequence[str], None] = "7c1f9a2e4b01"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("route_stages", sa.Column("latitude", sa.Numeric(9, 6), nullable=True))
    op.add_column("route_stages", sa.Column("longitude", sa.Numeric(9, 6), nullable=True))
    op.create_check_constraint(
        "ck_stage_coords_pair", "route_stages", "(latitude IS NULL) = (longitude IS NULL)"
    )
    op.create_check_constraint(
        "ck_stage_latitude", "route_stages", "latitude IS NULL OR (latitude >= -90 AND latitude <= 90)"
    )
    op.create_check_constraint(
        "ck_stage_longitude", "route_stages", "longitude IS NULL OR (longitude >= -180 AND longitude <= 180)"
    )

    op.add_column("buses", sa.Column("current_stage_source", sa.Text(), nullable=True))
    op.add_column("buses", sa.Column("last_latitude", sa.Numeric(9, 6), nullable=True))
    op.add_column("buses", sa.Column("last_longitude", sa.Numeric(9, 6), nullable=True))
    op.add_column("buses", sa.Column("last_gps_accuracy_m", sa.Numeric(8, 2), nullable=True))
    op.add_column("buses", sa.Column("last_location_at", sa.DateTime(timezone=True), nullable=True))
    op.create_check_constraint(
        "ck_buses_stage_source",
        "buses",
        "current_stage_source IS NULL OR current_stage_source IN ('manual', 'gps')",
    )
    op.create_check_constraint(
        "ck_buses_coords_pair", "buses", "(last_latitude IS NULL) = (last_longitude IS NULL)"
    )
    op.create_check_constraint(
        "ck_buses_latitude",
        "buses",
        "last_latitude IS NULL OR (last_latitude >= -90 AND last_latitude <= 90)",
    )
    op.create_check_constraint(
        "ck_buses_longitude",
        "buses",
        "last_longitude IS NULL OR (last_longitude >= -180 AND last_longitude <= 180)",
    )
    op.create_check_constraint(
        "ck_buses_gps_accuracy", "buses", "last_gps_accuracy_m IS NULL OR last_gps_accuracy_m > 0"
    )

    op.create_table(
        "bus_location_logs",
        sa.Column("id", sa.BigInteger(), nullable=False),
        sa.Column("bus_id", sa.BigInteger(), nullable=False),
        sa.Column("latitude", sa.Numeric(9, 6), nullable=False),
        sa.Column("longitude", sa.Numeric(9, 6), nullable=False),
        sa.Column("accuracy_m", sa.Numeric(8, 2), nullable=False),
        sa.Column("speed_kmh", sa.Numeric(6, 2), nullable=True),
        sa.Column("heading", sa.Numeric(5, 2), nullable=True),
        sa.Column(
            "recorded_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint("latitude >= -90 AND latitude <= 90", name="ck_bus_loc_latitude"),
        sa.CheckConstraint("longitude >= -180 AND longitude <= 180", name="ck_bus_loc_longitude"),
        sa.CheckConstraint("accuracy_m > 0", name="ck_bus_loc_accuracy"),
        sa.CheckConstraint("speed_kmh IS NULL OR speed_kmh >= 0", name="ck_bus_loc_speed"),
        sa.CheckConstraint(
            "heading IS NULL OR (heading >= 0 AND heading <= 360)", name="ck_bus_loc_heading"
        ),
        sa.ForeignKeyConstraint(["bus_id"], ["buses.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "idx_bus_location_logs_bus_time",
        "bus_location_logs",
        ["bus_id", sa.literal_column("recorded_at DESC")],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("idx_bus_location_logs_bus_time", table_name="bus_location_logs")
    op.drop_table("bus_location_logs")

    op.drop_constraint("ck_buses_gps_accuracy", "buses", type_="check")
    op.drop_constraint("ck_buses_longitude", "buses", type_="check")
    op.drop_constraint("ck_buses_latitude", "buses", type_="check")
    op.drop_constraint("ck_buses_coords_pair", "buses", type_="check")
    op.drop_constraint("ck_buses_stage_source", "buses", type_="check")
    op.drop_column("buses", "last_location_at")
    op.drop_column("buses", "last_gps_accuracy_m")
    op.drop_column("buses", "last_longitude")
    op.drop_column("buses", "last_latitude")
    op.drop_column("buses", "current_stage_source")

    op.drop_constraint("ck_stage_longitude", "route_stages", type_="check")
    op.drop_constraint("ck_stage_latitude", "route_stages", type_="check")
    op.drop_constraint("ck_stage_coords_pair", "route_stages", type_="check")
    op.drop_column("route_stages", "longitude")
    op.drop_column("route_stages", "latitude")
