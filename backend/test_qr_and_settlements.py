"""Unit tests for TAP-97 (QR boarding) and TAP-98 (settlements & tax compliance)."""

import sqlite3
import pytest

from wallet_db import create_passenger, init_db, record_topup, get_wallet_balance
from qr_boarding import generate_qr_token, init_boarding_db, verify_and_consume_qr_token
from settlements import (
    disburse_settlement,
    generate_tax_report,
    init_settlements_db,
    process_payout_webhook,
)


def _make_db() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    init_db(conn)
    init_boarding_db(conn)
    init_settlements_db(conn)
    return conn


def test_qr_token_generation_and_valid_boarding() -> None:
    conn = _make_db()
    pid = create_passenger(conn, "p101@tapride.lk")
    record_topup(conn, passenger_id=pid, amount=500.0, reference="INIT")

    qr = generate_qr_token(passenger_id=pid, route_id="R-138", now=1_700_000_000)
    assert qr["expires_in"] == 30
    assert "." in qr["token"]

    result = verify_and_consume_qr_token(
        conn,
        token=qr["token"],
        conductor_id=12,
        stage_from="Anuradhapura",
        stage_to="Polonnaruwa",
        fare=150.0,
        now=1_700_000_010,
    )
    assert result["status"] == "BOARDED"
    assert result["fare_deducted"] == 150.0
    assert result["balance_after"] == 350.0
    assert get_wallet_balance(conn, pid) == 350.0


def test_qr_token_rejects_replay_expired_and_tampered() -> None:
    conn = _make_db()
    pid = create_passenger(conn, "p102@tapride.lk")
    record_topup(conn, passenger_id=pid, amount=500.0, reference="INIT")

    qr = generate_qr_token(passenger_id=pid, route_id="R-138", now=1_700_000_000)

    # First scan succeeds
    verify_and_consume_qr_token(
        conn, token=qr["token"], conductor_id=12,
        stage_from="A", stage_to="B", fare=50.0, now=1_700_000_005,
    )

    # Replay attempt fails
    with pytest.raises(ValueError, match="already used"):
        verify_and_consume_qr_token(
            conn, token=qr["token"], conductor_id=12,
            stage_from="A", stage_to="B", fare=50.0, now=1_700_000_006,
        )

    # Expired token fails
    qr_exp = generate_qr_token(passenger_id=pid, route_id="R-138", now=1_700_000_000)
    with pytest.raises(ValueError, match="expired"):
        verify_and_consume_qr_token(
            conn, token=qr_exp["token"], conductor_id=12,
            stage_from="A", stage_to="B", fare=50.0, now=1_700_000_031,
        )

    # Tampered token fails
    tampered = qr_exp["token"][:-4] + "dead"
    with pytest.raises(ValueError, match="signature"):
        verify_and_consume_qr_token(
            conn, token=tampered, conductor_id=12,
            stage_from="A", stage_to="B", fare=50.0, now=1_700_000_005,
        )


def test_settlement_disbursement_webhook_and_tax_report() -> None:
    conn = _make_db()

    batch = disburse_settlement(
        conn,
        owner_id=7,
        gross_amount=10000.0,
        bank_account="BOC-001234567",
        period_month="2026-12",
    )
    assert batch["status"] == "PROCESSING"
    assert batch["commission_amount"] == 500.0
    assert batch["tax_amount"] == 200.0
    assert batch["net_payout"] == 9300.0

    updated = process_payout_webhook(
        conn,
        batch_ref=batch["batch_ref"],
        status="COMPLETED",
        gateway_reference="GW-TXN-9988",
    )
    assert updated["status"] == "COMPLETED"
    assert updated["gateway_reference"] == "GW-TXN-9988"

    report = generate_tax_report(conn, period_month="2026-12")
    assert report["settlement_count"] == 1
    assert report["total_gross"] == 10000.0
    assert report["total_commission"] == 500.0
    assert report["total_tax"] == 200.0
    assert report["total_net_payout"] == 9300.0
    assert batch["batch_ref"] in report["csv_export"]
