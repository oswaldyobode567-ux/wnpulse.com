import ast
import os
import unittest
from pathlib import Path
from unittest.mock import patch


class WeeklyFedaPayTests(unittest.TestCase):
    def setUp(self):
        tree = ast.parse((Path(__file__).parents[1] / "server.py").read_text())
        names = {
            "WINPULSE_MONTHLY_PRICE_XOF", "SUBSCRIPTION_PLANS", "WEEKLY_FEDAPAY_PLAN",
            "INTERNATIONAL_PAYMENT_COUNTRIES", "EUROPE_PAYMENT_COUNTRIES", "AFRICA_PAYMENT_COUNTRIES", "_payment_country",
            "_canonical_subscription_plans", "_regional_plans",
            "_regional_payment_config", "PAYMENT_WHATSAPP_NUMBER", "WERO_TRANSFER_NUMBER", "_fedapay_configured",
        }
        nodes = [
            node for node in tree.body
            if (isinstance(node, ast.FunctionDef) and node.name in names)
            or (isinstance(node, ast.Assign) and any(
                isinstance(target, ast.Name) and target.id in names for target in node.targets
            ))
        ]
        self.scope = {
            "os": os, "FEDAPAY_ENABLED": True, "FEDAPAY_ENV": "sandbox",
            "FEDAPAY_SECRET_KEY": "test-key",
        }
        exec(compile(ast.Module(body=nodes, type_ignores=[]), "payment-config", "exec"), self.scope)

    @patch.dict(os.environ, {"FEDAPAY_WEEKLY_COUNTRIES": " bj, TG, FR "})
    def test_monthly_only_even_if_old_weekly_country_setting_remains(self):
        config = self.scope["_regional_payment_config"]
        get_plans = self.scope["_regional_plans"]
        for country in self.scope["AFRICA_PAYMENT_COUNTRIES"]:
            offer = config(country)
            self.assertEqual((offer["plan_id"], offer["amount_minor"], offer["duration_days"]),
                             ("pro", 10500, 30))
            monthly, = get_plans(country)
            self.assertEqual(monthly["id"], "pro")
            self.assertEqual(monthly["price_fcfa"], 10500)
        self.assertEqual(self.scope["WEEKLY_FEDAPAY_PLAN"]["duration_days"], 7)
        self.assertEqual(config("FR")["amount_minor"], 2500)
        self.assertEqual(config("ML")["plan_id"], "pro")
        self.assertEqual(config("FR")["currency"], "EUR")
        self.assertEqual(config("FR")["duration_days"], 30)

    @patch.dict(os.environ, {"FEDAPAY_WEEKLY_COUNTRIES": "BJ"})
    def test_weekly_plan_is_hidden_when_fedapay_is_unavailable(self):
        self.scope["FEDAPAY_SECRET_KEY"] = ""
        self.assertEqual(self.scope["_regional_payment_config"]("BJ")["plan_id"], "pro")
        self.assertEqual(len(self.scope["_regional_plans"]("BJ")), 1)
