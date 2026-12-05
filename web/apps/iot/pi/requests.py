"""FoCT Virtual Labs - IoT Lab: requests (its main functions) for the lab's Raspberry Pi. The lab has no internet: the
lab cloud answers for api.thingspeak.com (and as the lab server)."""
import json as _json
from urllib.parse import urlencode
import _lab
import foct_pi as _js


class RequestException(OSError):
    pass


class ConnectionError(RequestException):  # noqa: A001 - requests' own name
    pass


class HTTPError(RequestException):
    pass


class Timeout(RequestException):
    pass


exceptions = type("exceptions", (), {"RequestException": RequestException, "ConnectionError": ConnectionError, "HTTPError": HTTPError, "Timeout": Timeout})


class Response:
    def __init__(self, status, text, url):
        self.status_code, self.text, self.url = status, text, url
        self.content = text.encode("utf-8")
        self.ok = 200 <= status < 400
        self.reason = "OK" if self.ok else "Error"
        self.headers = {}

    def json(self):
        return _json.loads(self.text)

    def raise_for_status(self):
        if not self.ok:
            raise HTTPError("%d Error for url: %s" % (self.status_code, self.url))

    def __repr__(self):
        return "<Response [%d]>" % self.status_code


def request(method, url, params=None, data=None, json=None, headers=None, timeout=None, **kw):
    _lab.check()
    if params:
        url += ("&" if "?" in url else "?") + urlencode(params)
    body = ""
    hdrs = dict(headers or {})
    if json is not None:
        body = _json.dumps(json)
        hdrs.setdefault("Content-Type", "application/json")
    elif isinstance(data, dict):
        body = urlencode(data)
        hdrs.setdefault("Content-Type", "application/x-www-form-urlencoded")
    elif data is not None:
        body = data.decode() if isinstance(data, bytes) else str(data)
    r = _lab.wait(_js.http(method.upper(), url, _json.dumps(hdrs), body))
    status, text = int(r[0]), str(r[1])
    if status < 0:
        raise ConnectionError(text or "No route to %s: the lab has no internet." % url)
    return Response(status, text, url)


def get(url, params=None, **kw):
    return request("GET", url, params=params, **kw)


def post(url, data=None, json=None, **kw):
    return request("POST", url, data=data, json=json, **kw)


def put(url, data=None, **kw):
    return request("PUT", url, data=data, **kw)


def delete(url, **kw):
    return request("DELETE", url, **kw)
