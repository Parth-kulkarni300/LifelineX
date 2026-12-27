"""Run with: .venv/bin/python -m unittest backend.test_triage"""

import unittest

from backend.ai_agent import _fallback_triage


def severity(text: str) -> str:
    return _fallback_triage("flood", "en", [], text, {})["triage"]["severity"]


class FallbackTriageTest(unittest.TestCase):
    def test_distress_is_critical(self):
        for text in (
            "my leg is broken",
            "I am not okay",
            "no I am not fine",
            "I'm not ok",
            "this isn't safe",
            "I don\u2019t feel very good",
            "I am not safe",
            "please help",
            "there is a fire in my house",
            "I am hurt",
            "मैं ठीक नहीं हूँ",
            "मैं सुरक्षित नहीं हूँ",
        ):
            with self.subTest(text=text):
                self.assertEqual(severity(text), "CRITICAL")

    def test_clear_reassurance_is_safe(self):
        for text in (
            "I am safe",
            "ok",
            "yes I'm fine",
            "we are all good",
            "I am completely safe",
            "I am safe, I do not need help",
            "estoy bien",
            "मैं सुरक्षित हूँ",
        ):
            with self.subTest(text=text):
                self.assertEqual(severity(text), "SAFE")

    def test_words_containing_ok_are_not_reassurance(self):
        for text in ("look outside", "the window broke", "I woke up just now"):
            with self.subTest(text=text):
                self.assertNotEqual(severity(text), "SAFE")


if __name__ == "__main__":
    unittest.main()
