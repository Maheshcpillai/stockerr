import json
import os
import unittest
from unittest.mock import patch
from urllib.error import HTTPError, URLError
from urllib.parse import parse_qs, urlparse

import azure.functions as func
import function_app as proxy


ORIGIN = proxy.PRODUCTION_ORIGIN
HOLDING = {
    "nse_security_id": "2885", "bse_security_id": "500325", "nse_symbol": "RELIANCE",
    "bse_symbol": "RELIANCE", "display_name": "Reliance Industries", "exchange": "ALL",
    "quantity": "10", "cost_price": "100", "isin_code": "INE002A01018",
}
QUOTE = {"security_id": 2885, "last_price": 110, "change_percent": 10, "found": True}


def request(route, method="GET", body=None, origin=ORIGIN, token="user-token"):
    headers = {"Content-Type": "application/json"}
    if origin:
        headers["Origin"] = origin
    if token:
        headers["Authorization"] = "Bearer " + token
    return func.HttpRequest(method=method, url="https://example.test/api/paytm/" + route,
                            headers=headers, body=json.dumps(body).encode() if body is not None else b"")


def decoded(response):
    return json.loads(response.get_body())


class ProxyTests(unittest.TestCase):
    @patch.dict("os.environ", {"PAYTM_API_KEY": "public-key", "PAYTM_API_SECRET": "private-secret"}, clear=True)
    def test_config_exposes_only_public_key_without_caching(self):
        response = proxy.paytm_config(request("config", token=None))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(decoded(response), {"api_key": "public-key"})
        self.assertNotIn("private-secret", response.get_body().decode())
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertEqual(response.headers["Access-Control-Allow-Origin"], ORIGIN)

    def test_config_rejects_missing_or_invalid_key_and_disallowed_origin(self):
        for value in [None, "", "   ", "key with spaces"]:
            with patch.dict("os.environ", {}, clear=True):
                if value is not None:
                    os.environ["PAYTM_API_KEY"] = value
                response = proxy.paytm_config(request("config", token=None))
                self.assertEqual(response.status_code, 503)
                self.assertEqual(decoded(response)["error"]["code"], "proxy_not_configured")
        with patch.dict("os.environ", {"PAYTM_API_KEY": "public-key"}, clear=True):
            response = proxy.paytm_config(request("config", origin="https://evil.example", token=None))
            self.assertEqual(response.status_code, 403)
            self.assertNotIn("public-key", response.get_body().decode())
            self.assertEqual(proxy.paytm_config(request("config", "OPTIONS", token=None)).status_code, 204)

    @patch.dict("os.environ", {"PAYTM_API_KEY": "server-key", "PAYTM_API_SECRET": "server-secret"})
    @patch("function_app.paytm_request", return_value={"access_token": "user-session", "public_access_token": "not-returned"})
    def test_auth_uses_server_credentials_and_returns_only_access_token(self, upstream):
        response = proxy.paytm_auth(request("auth", "POST", {"request_token": "one-use"}))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(decoded(response), {"access_token": "user-session"})
        upstream.assert_called_once_with("/accounts/v2/gettoken", body={
            "api_key": "server-key", "api_secret_key": "server-secret", "request_token": "one-use",
        })
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertEqual(response.headers["Access-Control-Allow-Origin"], ORIGIN)

    @patch("function_app.paytm_request")
    def test_invalid_auth_and_unapproved_origins_never_contact_paytm(self, upstream):
        for body in [{"request_token": ""}, {"request_token": ["bad"]}, []]:
            self.assertEqual(proxy.paytm_auth(request("auth", "POST", body)).status_code, 400)
        response = proxy.paytm_auth(request("auth", "POST", {"request_token": "one-use"}, origin="https://evil.example"))
        self.assertEqual(response.status_code, 403)
        self.assertNotIn("Access-Control-Allow-Origin", response.headers)
        upstream.assert_not_called()

    def test_preflight_and_missing_credentials_are_explicit(self):
        response = proxy.paytm_auth(request("auth", "OPTIONS", token=None))
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response.get_body(), b"")
        with patch.dict("os.environ", {}, clear=True):
            response = proxy.paytm_auth(request("auth", "POST", {"request_token": "one-use"}))
            self.assertEqual(response.status_code, 503)
        self.assertEqual(proxy.paytm_portfolio(request("portfolio", token=None)).status_code, 401)

    @patch("function_app.paytm_request")
    def test_equity_mapping_uses_quote_price_and_batches_with_correct_preferences(self, upstream):
        upstream.side_effect = [{"data": {"results": [HOLDING]}}, {"data": [QUOTE]}]
        response = proxy.paytm_portfolio(request("portfolio"))
        self.assertEqual(response.status_code, 200)
        data = decoded(response)
        self.assertFalse(data["historyAvailable"])
        self.assertEqual(data["holdings"][0], {
            "id": "paytm-NSE-2885", "ticker": "RELIANCE", "name": "Reliance Industries", "type": "stock",
            "logo": "RE", "color": "mint", "quantity": 10, "averagePrice": 100,
            "currentPrice": 110, "dayChange": 10, "trend": [], "exchange": "NSE",
        })
        self.assertEqual(upstream.call_args.kwargs["params"], {"mode": "QUOTE", "pref": "NSE:2885:EQUITY"})
        self.assertEqual(upstream.call_args.kwargs["token"], "user-token")

    @patch("function_app.paytm_request")
    def test_same_security_id_on_two_exchanges_does_not_cross_match_quotes(self, upstream):
        bse = {**HOLDING, "exchange": "BSE", "bse_security_id": "2885", "bse_symbol": "BSE_STOCK"}
        upstream.side_effect = [
            {"data": {"results": [HOLDING, bse]}},
            {"data": [QUOTE]},
            {"data": [{**QUOTE, "last_price": 220}]},
        ]
        data = decoded(proxy.paytm_portfolio(request("portfolio")))
        self.assertEqual([item["currentPrice"] for item in data["holdings"]], [110, 220])
        self.assertEqual([item["exchange"] for item in data["holdings"]], ["NSE", "BSE"])
        self.assertEqual(proxy.security({**bse, "exchange": "ALL", "nse_security_id": "0"})[0], "BSE")

    @patch("function_app.paytm_request")
    def test_empty_account_is_valid_but_missing_or_invalid_quotes_are_not_zeroed(self, upstream):
        upstream.return_value = {"data": {"results": []}}
        self.assertEqual(decoded(proxy.paytm_portfolio(request("portfolio")))["holdings"], [])
        for quote in [None, {**QUOTE, "found": False}, {**QUOTE, "last_price": None},
                      {**QUOTE, "change_percent": -100}, {**QUOTE, "last_price": "NaN"}]:
            upstream.side_effect = [{"data": {"results": [HOLDING]}}, {"data": [] if quote is None else [quote]}]
            response = proxy.paytm_portfolio(request("portfolio"))
            self.assertEqual(response.status_code, 502)
            self.assertNotIn("holdings", decoded(response))

    @patch("function_app.paytm_request")
    def test_malformed_holdings_duplicates_and_invalid_costs_are_rejected(self, upstream):
        for payload in [{"data": []}, {"data": {"results": [HOLDING, HOLDING]}}]:
            upstream.side_effect = None
            upstream.return_value = payload
            self.assertEqual(proxy.paytm_portfolio(request("portfolio")).status_code, 502)
        upstream.side_effect = [{"data": {"results": [{**HOLDING, "cost_price": None}]}}, {"data": [QUOTE]}]
        self.assertEqual(proxy.paytm_portfolio(request("portfolio")).status_code, 502)
        upstream.side_effect = [{"data": {"results": [{**HOLDING, "cost_price": "0"}]}}, {"data": [QUOTE]}]
        self.assertEqual(decoded(proxy.paytm_portfolio(request("portfolio")))["holdings"][0]["averagePrice"], 0)

    @patch("function_app.urlopen")
    def test_upstream_contract_uses_jwt_header_and_encoded_quote_query(self, urlopen):
        urlopen.return_value.__enter__.return_value.read.return_value = b'{"data":[]}'
        proxy.paytm_request("/data/v1/price/live", token="private-token", params={"mode": "QUOTE", "pref": "NSE:2885:EQUITY"})
        req = urlopen.call_args.args[0]
        self.assertEqual(req.get_header("X-jwt-token"), "private-token")
        self.assertNotIn("private-token", req.full_url)
        self.assertEqual(parse_qs(urlparse(req.full_url).query)["pref"], ["NSE:2885:EQUITY"])

    @patch("function_app.urlopen")
    @patch.dict("os.environ", {"PAYTM_API_KEY": "server-key", "PAYTM_API_SECRET": "server-secret"})
    def test_auth_failure_reports_upstream_status_without_sensitive_details(self, urlopen):
        for code in [302, 403, 500]:
            with self.subTest(code=code):
                urlopen.side_effect = HTTPError("https://example.test", code, "private-response", {}, None)
                response = proxy.paytm_auth(request("auth", "POST", {"request_token": "one-use"}))
                self.assertEqual(response.status_code, 502)
                self.assertEqual(decoded(response)["error"]["code"], "paytm_request_failed")
                self.assertIn(f"Paytm returned HTTP {code}", decoded(response)["error"]["message"])
                for sensitive in ["private-response", "server-key", "server-secret", "one-use"]:
                    self.assertNotIn(sensitive, response.get_body().decode())

    @patch("function_app.urlopen")
    def test_upstream_expiry_rate_limit_and_timeout_do_not_leak_response_bodies(self, urlopen):
        for code, expected in [(302, 502), (401, 401), (429, 429), (500, 502)]:
            urlopen.side_effect = HTTPError("https://example.test", code, "private-response", {}, None)
            response = proxy.paytm_portfolio(request("portfolio"))
            self.assertEqual(response.status_code, expected)
            self.assertNotIn("private-response", response.get_body().decode())
        urlopen.side_effect = URLError("private-network-detail")
        self.assertEqual(proxy.paytm_portfolio(request("portfolio")).status_code, 502)

    @patch("function_app.paytm_request")
    def test_quote_batches_are_bounded(self, upstream):
        holdings = [{**HOLDING, "nse_security_id": str(index + 1), "nse_symbol": f"STOCK{index}"} for index in range(21)]
        upstream.side_effect = [
            {"data": {"results": holdings}},
            {"data": [{**QUOTE, "security_id": index + 1} for index in range(20)]},
            {"data": [{**QUOTE, "security_id": 21}]},
        ]
        self.assertEqual(len(decoded(proxy.paytm_portfolio(request("portfolio")))["holdings"]), 21)
        self.assertEqual(len(upstream.call_args_list[1].kwargs["params"]["pref"].split(",")), 20)
        self.assertEqual(upstream.call_args_list[2].kwargs["params"]["pref"], "NSE:21:EQUITY")
    @patch("function_app.urlopen")
    def test_expired_portfolio_deadline_stops_before_another_network_call(self, urlopen):
        with self.assertRaises(proxy.ProxyError) as error:
            proxy.paytm_request("/holdings/v1/get-user-holdings-data", token="user-token", deadline=0)
        self.assertEqual(error.exception.status, 504)
        urlopen.assert_not_called()


if __name__ == "__main__":
    unittest.main()
