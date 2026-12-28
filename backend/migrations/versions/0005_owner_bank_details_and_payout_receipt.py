"""owner bank details and payout bank receipt number

Revision ID: c5e7f9b1d024
Revises: b4d2e6a8c013
Create Date: 2026-12-29 09:00:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c5e7f9b1d024"
down_revision: Union[str, Sequence[str], None] = "b4d2e6a8c013"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("bus_owners", sa.Column("bank_name", sa.Text(), nullable=True))
    op.add_column("bus_owners", sa.Column("bank_branch", sa.Text(), nullable=True))
    op.add_column("bus_owners", sa.Column("account_holder_name", sa.Text(), nullable=True))
    op.add_column("bus_owners", sa.Column("account_number_enc", sa.Text(), nullable=True))
    op.add_column("bus_owners", sa.Column("account_last4", sa.String(length=4), nullable=True))
    op.add_column("bus_owners", sa.Column("bank_details_updated_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("settlements", sa.Column("bank_receipt_number", sa.Text(), nullable=True))
    op.add_column("settlements", sa.Column("receipt_recorded_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("settlements", "receipt_recorded_at")
    op.drop_column("settlements", "bank_receipt_number")
    op.drop_column("bus_owners", "bank_details_updated_at")
    op.drop_column("bus_owners", "account_last4")
    op.drop_column("bus_owners", "account_number_enc")
    op.drop_column("bus_owners", "account_holder_name")
    op.drop_column("bus_owners", "bank_branch")
    op.drop_column("bus_owners", "bank_name")
