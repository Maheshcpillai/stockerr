"""Read-only Paytm Money proxy. The API secret is never returned or logged."""

import json
import logging
import math
import os
import re
import time
from datetime import datetime, timezone
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

import azure.functions as func

app = func.FunctionApp(http_auth_level=func.AuthLevel.ANONYMOUS)

PAYTM_BASE = "https://developer.paytmmoney.com"
PRODUCTION_ORIGIN = "https://kind-river-016143e00.8.azurestaticapps.net"
TIMEOUT_SECONDS = 12
MAX_BODY_BYTES = 16384
MAX_UPSTREAM_BYTES = 4 * 1024 * 1024
QUOTE_BATCH_SIZE = 20
MAX_HOLDINGS = 100


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


urlopen = build_opener(NoRedirect()).open


class ProxyError(Exception):
    def __init__(self, status: int, code: str, message: str):
        super().__init__(message)
        self.status = status
        self.code = code
        self.message = message


def response(req: func.HttpRequest, body: dict, status: int = 200) -> func.HttpResponse:
    headers = {"Cache-Control": "no-store", "Vary": "Origin"}
    origin = req.headers.get("Origin")
    if origin in allowed_origins():
        headers["Access-Control-Allow-Origin"] = origin
        headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
        headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization, access_token"
    return func.HttpResponse(
        "" if status == 204 else json.dumps(body, allow_nan=False), status_code=status,
        mimetype="application/json", headers=headers,
    )


def allowed_origins() -> set[str]:
    return {PRODUCTION_ORIGIN} | {
        origin.strip().rstrip("/")
        for origin in os.getenv("PAYTM_ALLOWED_ORIGINS", "").split(",") if origin.strip()
    }


def check_origin(req: func.HttpRequest) -> None:
    origin = req.headers.get("Origin")
    if origin and origin not in allowed_origins():
        raise ProxyError(403, "origin_denied", "This origin is not allowed to use the Paytm proxy.")


def token_text(value: object, name: str, status: int = 400) -> str:
    if not isinstance(value, str) or not value or len(value) > 8192 or re.search(r"\s", value):
        raise ProxyError(status, "invalid_token", f"A valid {name} is required.")
    return value


def number(value: object, field: str, *, minimum: float = 0) -> float:
    if isinstance(value, bool) or not isinstance(value, (str, int, float)):
        raise ProxyError(502, "invalid_paytm_data", f"Paytm returned an invalid {field}.")
    try:
        result = float(value)
    except (ValueError, OverflowError):
        raise ProxyError(502, "invalid_paytm_data", f"Paytm returned an invalid {field}.") from None
    if not math.isfinite(result) or result < minimum:
        raise ProxyError(502, "invalid_paytm_data", f"Paytm returned an invalid {field}.")
    return result


def paytm_request(path: str, *, token: str | None = None, body: dict | None = None,
                  params: dict | None = None, deadline: float | None = None) -> dict:
    url = PAYTM_BASE + path
    if params:
        url += "?" + urlencode(params)
    headers = {"Content-Type": "application/json", "openapi-client-src": "folio"}
    if token:
        headers["x-jwt-token"] = token
    request = Request(url, headers=headers, method="POST" if body is not None else "GET",
                      data=json.dumps(body).encode("utf-8") if body is not None else None)
    timeout = TIMEOUT_SECONDS if deadline is None else min(TIMEOUT_SECONDS, deadline - time.monotonic())
    if timeout <= 0:
        raise ProxyError(504, "portfolio_timeout", "Fetching the portfolio took too long. Please try again.")
    try:
        with urlopen(request, timeout=timeout) as upstream:
            raw = upstream.read(MAX_UPSTREAM_BYTES + 1)
    except HTTPError as error:
        logging.warning("Paytm endpoint %s returned HTTP %s", path, error.code)
        if error.code == 401:
            raise ProxyError(401, "session_expired", "Your Paytm session expired. Please reconnect.") from None
        if error.code == 400 and body is not None:
            raise ProxyError(400, "request_token_rejected", "Paytm rejected the login token. Please connect again.") from None
        if error.code == 429:
            raise ProxyError(429, "paytm_rate_limited", "Paytm rate limit reached. Wait before refreshing.") from None
        raise ProxyError(502, "paytm_request_failed", f"Paytm returned HTTP {error.code}. The proxy could not complete the request.") from None
    except (URLError, TimeoutError):
        logging.warning("Paytm endpoint %s was unreachable or timed out", path)
        raise ProxyError(502, "paytm_unavailable", "Paytm is temporarily unavailable. Please try again.") from None
    if len(raw) > MAX_UPSTREAM_BYTES:
        raise ProxyError(502, "invalid_paytm_data", "Paytm returned an oversized response.")
    try:
        payload = json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        raise ProxyError(502, "invalid_paytm_data", "Paytm returned a non-JSON response.") from None
    if not isinstance(payload, dict):
        raise ProxyError(502, "invalid_paytm_data", "Paytm returned an unexpected response.")
    # Paytm can also report errors inside an HTTP 200 envelope.
    status = payload.get("status")
    if isinstance(status, str) and status.lower() in {"error", "failure", "failed"}:
        raise ProxyError(502, "paytm_request_failed", "Paytm reported an API error. Check permissions or reconnect.")
    return payload


def security(holding: dict) -> tuple[str, str, str]:
    nse_id = str(holding.get("nse_security_id", ""))
    exchange = "NSE" if re.fullmatch(r"[1-9]\d*", nse_id) and holding.get("exchange") != "BSE" else "BSE"
    security_id = str(holding.get(f"{exchange.lower()}_security_id", ""))
    symbol = holding.get(f"{exchange.lower()}_symbol") or holding.get("display_name")
    if not re.fullmatch(r"[1-9]\d*", security_id) or not isinstance(symbol, str) or not symbol:
        raise ProxyError(502, "invalid_paytm_data", "Paytm returned a holding without a valid exchange security.")
    return exchange, security_id, symbol


def fetch_portfolio(token: str) -> dict:
    deadline = time.monotonic() + 40
    payload = paytm_request("/holdings/v1/get-user-holdings-data", token=token, deadline=deadline)
    data = payload.get("data")
    results = data.get("results") if isinstance(data, dict) else None
    if not isinstance(results, list) or any(not isinstance(item, dict) for item in results):
        raise ProxyError(502, "invalid_paytm_data", "Paytm holdings must contain data.results.")
    if len(results) > MAX_HOLDINGS:
        raise ProxyError(422, "portfolio_too_large", "This proxy supports up to 100 holdings per request.")

    equities = []
    seen = set()
    for item in results:
        quantity = number(item.get("quantity"), "holding quantity")
        if quantity == 0:
            continue
        exchange, security_id, symbol = security(item)
        key = (exchange, security_id)
        if key in seen:
            raise ProxyError(502, "invalid_paytm_data", "Paytm returned duplicate holdings.")
        seen.add(key)
        equities.append((item, exchange, security_id, symbol, quantity))

    quotes = {}
    # One exchange per request avoids ambiguity: quote DTOs identify securities by ID, not exchange.
    for exchange in ("NSE", "BSE"):
        ids = [item[2] for item in equities if item[1] == exchange]
        for start in range(0, len(ids), QUOTE_BATCH_SIZE):
            batch = ids[start:start + QUOTE_BATCH_SIZE]
            quote_payload = paytm_request("/data/v1/price/live", token=token, deadline=deadline, params={
                "mode": "QUOTE",
                "pref": ",".join(f"{exchange}:{security_id}:EQUITY" for security_id in batch),
            })
            ticks = quote_payload.get("data")
            if not isinstance(ticks, list):
                raise ProxyError(502, "invalid_paytm_data", "Paytm returned an invalid quote list.")
            for tick in ticks:
                if not isinstance(tick, dict):
                    raise ProxyError(502, "invalid_paytm_data", "Paytm returned an invalid quote.")
                security_id = str(tick.get("security_id", ""))
                if security_id in batch:
                    if (exchange, security_id) in quotes:
                        raise ProxyError(502, "invalid_paytm_data", "Paytm returned duplicate quotes.")
                    quotes[(exchange, security_id)] = tick

    holdings = []
    for item, exchange, security_id, symbol, quantity in equities:
        tick = quotes.get((exchange, security_id))
        if not tick or tick.get("found") is False:
            raise ProxyError(502, "quote_unavailable", "A live quote is unavailable. No estimated prices were substituted.")
        current_price = number(tick.get("last_price"), "last price", minimum=0.000001)
        average_price = number(item.get("cost_price"), "cost price")
        day_change = number(tick.get("change_percent"), "day change", minimum=-99.999999)
        holdings.append({
            "id": f"paytm-{exchange}-{security_id}",
            "ticker": symbol,
            "name": item.get("display_name") if isinstance(item.get("display_name"), str) else symbol,
            "type": "stock",
            "logo": symbol[:2].upper(),
            "color": "mint",
            "quantity": quantity,
            "averagePrice": average_price,
            "currentPrice": current_price,
            "dayChange": day_change,
            "trend": [],
            "exchange": exchange,
        })
    return {
        "holdings": holdings,
        "fetchedAt": datetime.now(timezone.utc).isoformat(),
        "source": "paytm",
        "historyAvailable": False,
    }


def error_response(req: func.HttpRequest, error: ProxyError) -> func.HttpResponse:
    logging.warning("Paytm proxy failed: %s", error.code)
    return response(req, {"error": {"code": error.code, "message": error.message}}, error.status)


@app.route(route="paytm/config", methods=["GET", "OPTIONS"])
def paytm_config(req: func.HttpRequest) -> func.HttpResponse:
    try:
        check_origin(req)
        if req.method == "OPTIONS":
            return response(req, {}, 204)
        api_key = os.getenv("PAYTM_API_KEY")
        if not api_key or not api_key.strip() or len(api_key) > 8192 or re.search(r"\s", api_key):
            raise ProxyError(503, "proxy_not_configured", "PAYTM_API_KEY is missing or invalid in the backend settings.")
        return response(req, {"api_key": api_key})
    except ProxyError as error:
        return error_response(req, error)


@app.route(route="paytm/auth", methods=["POST", "OPTIONS"])
def paytm_auth(req: func.HttpRequest) -> func.HttpResponse:
    try:
        check_origin(req)
        if req.method == "OPTIONS":
            return response(req, {}, 204)
        raw = req.get_body()
        if len(raw) > MAX_BODY_BYTES:
            raise ProxyError(413, "body_too_large", "The authentication request is too large.")
        if req.headers.get("Content-Type", "").split(";")[0].strip().lower() != "application/json":
            raise ProxyError(415, "invalid_content_type", "Use application/json for authentication.")
        try:
            body = json.loads(raw)
        except (ValueError, UnicodeDecodeError):
            raise ProxyError(400, "invalid_json", "A valid JSON request is required.") from None
        if not isinstance(body, dict):
            raise ProxyError(400, "invalid_json", "A JSON object is required.")
        request_token = token_text(body.get("request_token"), "request_token")
        api_key = os.getenv("PAYTM_API_KEY")
        api_secret = os.getenv("PAYTM_API_SECRET")
        if not api_key or not api_secret:
            raise ProxyError(503, "proxy_not_configured", "The Paytm proxy credentials are not configured in Azure.")
        tokens = paytm_request("/accounts/v2/gettoken", body={
            "api_key": api_key, "api_secret_key": api_secret, "request_token": request_token,
        })
        return response(req, {"access_token": token_text(tokens.get("access_token"), "access_token", 502)})
    except ProxyError as error:
        return error_response(req, error)


@app.route(route="paytm/portfolio", methods=["GET", "OPTIONS"])
def paytm_portfolio(req: func.HttpRequest) -> func.HttpResponse:
    try:
        check_origin(req)
        if req.method == "OPTIONS":
            return response(req, {}, 204)
        authorization = req.headers.get("Authorization", "")
        if authorization:
            scheme, separator, value = authorization.partition(" ")
            if not separator or scheme.lower() != "bearer":
                raise ProxyError(401, "invalid_token", "Use Authorization: Bearer <access_token>.")
            token = token_text(value, "access_token", 401)
        else:
            token = token_text(req.headers.get("access_token"), "access_token", 401)
        return response(req, fetch_portfolio(token))
    except ProxyError as error:
        return error_response(req, error)
