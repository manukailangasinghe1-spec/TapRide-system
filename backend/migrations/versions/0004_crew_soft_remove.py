"""add removed_at to crew_members (owner removes crew member)

Revision ID: b4d2e6a8c013
Revises: 9a3e5c1f7d02
Create Date: 2026-12-28 22:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "b4d2e6a8c013"
down_revision: Union[str, Sequence[str], None] = "9a3e5c1f7d02"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("crew_members", sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("crew_members", "removed_at")
