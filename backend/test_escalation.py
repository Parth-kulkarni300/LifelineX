"""Run with: .venv/bin/python -m unittest backend.test_escalation"""

import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

from backend.escalation import escalation_for, sweep


def call(**extra):
    return {"status": "calling", "tags": [], **extra}


class EscalationRuleTest(unittest.TestCase):
    def test_unanswered_call_escalates_after_45s(self):
        self.assertIsNone(escalation_for(call(), 44, 50))
        self.assertEqual(escalation_for(call(), 46, 50)["status"], "no_answer")

    def test_answered_call_gets_longer(self):
        answered = call(answeredAt="2026-01-01T00:00:00Z")
        self.assertIsNone(escalation_for(answered, 119, 50))
        self.assertEqual(escalation_for(answered, 121, 50)["status"], "no_answer")

    def test_resolved_calls_are_left_alone(self):
        for status in ("safe", "help", "no_answer", "skipped_out_of_zone"):
            self.assertIsNone(escalation_for(call(status=status), 999, 50))


class SweepTest(unittest.TestCase):
    def test_writes_only_overdue_calls_with_a_precondition(self):
        now = datetime.now(timezone.utc)
        old, fresh = MagicMock(), MagicMock()
        old.update_time, fresh.update_time = now - timedelta(seconds=90), now
        old.to_dict.return_value = fresh.to_dict.return_value = call()
        campaign = MagicMock()
        campaign.to_dict.return_value = {"hazardScore": 80}
        campaign.reference.collection.return_value.where.return_value.stream.return_value = [old, fresh]
        db = MagicMock()
        db.collection.return_value.where.return_value.stream.return_value = [campaign]

        self.assertEqual(sweep(db), 1)
        db.write_option.assert_called_once_with(last_update_time=old.update_time)
        old.reference.update.assert_called_once()
        fresh.reference.update.assert_not_called()


if __name__ == "__main__":
    unittest.main()
