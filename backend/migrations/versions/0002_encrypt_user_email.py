"""encrypt user email at rest (TAP-142)

Revision ID: 7c1f9a2e4b01
Revises: fc2dbc726f33
Create Date: 2026-12-25 21:30:00.000000

"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

from security import blind_index, decrypt_pii, encrypt_pii

# revision identifiers, used by Alembic.
revision: str = "7c1f9a2e4b01"
down_revision: Union[str, Sequence[str], None] = "fc2dbc726f33"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("email_enc", sa.Text(), nullable=True))
    op.add_column("users", sa.Column("email_hash", sa.String(length=64), nullable=True))

    conn = op.get_bind()
    rows = conn.execute(sa.text("SELECT id, email FROM users WHERE email IS NOT NULL")).fetchall()
    for user_id, raw_email in rows:
        normalised = raw_email.strip().lower()
        if not normalised:
            continue
        conn.execute(
            sa.text("UPDATE users SET email_enc = :enc, email_hash = :h WHERE id = :id"),
            {"enc": encrypt_pii(normalised), "h": blind_index(normalised, "email"), "id": user_id},
        )

    op.create_unique_constraint("users_email_hash_key", "users", ["email_hash"])
    op.drop_column("users", "email")


def downgrade() -> None:
    op.add_column("users", sa.Column("email", sa.Text(), nullable=True))

    conn = op.get_bind()
    rows = conn.execute(sa.text("SELECT id, email_enc FROM users WHERE email_enc IS NOT NULL")).fetchall()
    for user_id, email_enc in rows:
        conn.execute(
            sa.text("UPDATE users SET email = :email WHERE id = :id"),
            {"email": decrypt_pii(email_enc), "id": user_id},
        )

    op.create_unique_constraint("users_email_key", "users", ["email"])
    op.drop_constraint("users_email_hash_key", "users", type_="unique")
    op.drop_column("users", "email_hash")
    op.drop_column("users", "email_enc")
