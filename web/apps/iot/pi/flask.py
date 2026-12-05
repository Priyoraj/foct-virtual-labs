"""FoCT Virtual Labs - IoT Lab: a small Flask for the lab's Raspberry Pi (routes, request, templates; written for the lab,
MIT). app.run() serves the Pi's web page: the lab's Web page view visits it.

    from flask import Flask, request
    app = Flask(__name__)
    @app.route("/")
    def home(): return "<h1>Hello from the Pi</h1>"
    app.run(host="0.0.0.0", port=5000)
"""
import json as _json
import re
from urllib.parse import parse_qs
import _lab
import foct_pi as _js


class _Args(dict):
    def get(self, key, default=None, type=None):
        v = dict.get(self, key, default)
        if type is not None and v is not None and v is not default:
            try:
                return type(v)
            except (TypeError, ValueError):
                return default
        return v

    def getlist(self, key):
        return self.all.get(key, [])


class _Request:
    def __init__(self):
        self._set("GET", "/", "", "", {})

    def _set(self, method, path, query, body, headers):
        self.method, self.path, self.headers = method, path, headers
        self.query_string = query.encode()
        self.args = _Args({k: v[-1] for k, v in parse_qs(query, keep_blank_values=True).items()})
        self.args.all = parse_qs(query, keep_blank_values=True)
        self.data = body.encode()
        ctype = headers.get("content-type", "")
        self.form = _Args({k: v[-1] for k, v in parse_qs(body, keep_blank_values=True).items()} if "form" in ctype or (body and "=" in body and not body.lstrip().startswith("{")) else {})
        self.form.all = {}
        self.is_json = "json" in ctype or body.lstrip().startswith("{")
        self.values = _Args({**self.args, **self.form})

    def get_json(self, silent=False, force=False):
        try:
            return _json.loads(self.data or b"null")
        except ValueError:
            if silent:
                return None
            raise

    @property
    def json(self):
        return self.get_json(silent=True)


request = _Request()


class Response:
    def __init__(self, response="", status=200, mimetype=None, content_type=None, headers=None):
        self.body = response if isinstance(response, str) else (response.decode() if isinstance(response, bytes) else str(response))
        self.status_code = status
        self.mimetype = content_type or mimetype or "text/html"
        self.headers = headers or {}


def jsonify(*args, **kw):
    data = args[0] if len(args) == 1 else (list(args) if args else kw)
    return Response(_json.dumps(data), mimetype="application/json")


def redirect(location, code=302):
    return Response('<meta http-equiv="refresh" content="0; url=%s"><a href="%s">%s</a>' % (location, location, location), status=200)


def abort(code):
    raise _Abort(code)


class _Abort(Exception):
    def __init__(self, code):
        self.code = code


def render_template_string(source, **ctx):
    """{{ name }} and {{ name.attr }} filled in ({% %} blocks are not supported)."""
    def value(m):
        expr = m.group(1).strip()
        try:
            return str(eval(expr, {}, ctx))       # noqa: S307 - the student's own template
        except Exception:
            return ""
    return re.sub(r"\{\{(.*?)\}\}", value, source)


def render_template(name, **ctx):
    for path in ("templates/" + name, name):
        try:
            with open(path, encoding="utf-8") as f:
                return render_template_string(f.read(), **ctx)
        except OSError:
            pass
    raise FileNotFoundError("Template %s not found: put it in a tab called templates/%s or %s" % (name, name, name))


def url_for(endpoint, **values):
    app = Flask._current
    for rule, (fn, methods) in (app._rules.items() if app else []):
        if fn.__name__ == endpoint:
            return re.sub(r"<(?:\w+:)?(\w+)>", lambda m: str(values.get(m.group(1), "")), rule)
    return "/" + endpoint


class Flask:
    _current = None

    def __init__(self, import_name="__main__", **kw):
        self.name = import_name
        self._rules = {}
        self.config = {}
        Flask._current = self

    def route(self, rule, methods=None, **kw):
        def deco(fn):
            self._rules[rule] = (fn, [m.upper() for m in (methods or ["GET"])])
            return fn
        return deco

    def get(self, rule, **kw):
        return self.route(rule, methods=["GET"])

    def post(self, rule, **kw):
        return self.route(rule, methods=["POST"])

    def _match(self, path):
        for rule, (fn, methods) in self._rules.items():
            names = []
            pattern = "^" + re.sub(r"<(?:(int|float|path|string):)?(\w+)>", lambda m: (names.append((m.group(2), m.group(1))) or ("(\\d+)" if m.group(1) == "int" else "([\\d.]+)" if m.group(1) == "float" else "(.+)" if m.group(1) == "path" else "([^/]+)")), re.escape(rule).replace("\\<", "<").replace("\\>", ">").replace("\\:", ":")) + "$"
            m = re.match(pattern, path)
            if m:
                args = {}
                for (name, kind), v in zip(names, m.groups()):
                    args[name] = int(v) if kind == "int" else float(v) if kind == "float" else v
                return fn, methods, args
        return None, None, None

    def _handle(self, method, path, query, body, headers):
        request._set(method, path, query, body, headers)
        fn, methods, args = self._match(path)
        if fn is None:
            return 404, "text/html", "<h1>Not Found</h1><p>The requested URL %s was not found on this server.</p>" % path
        if method not in methods and not (method == "HEAD" and "GET" in methods):
            return 405, "text/html", "<h1>Method Not Allowed</h1>"
        try:
            rv = fn(**args)
        except _Abort as a:
            return a.code, "text/html", "<h1>%d</h1>" % a.code
        status = 200
        if isinstance(rv, tuple):
            rv, status = rv[0], rv[1] if len(rv) > 1 else 200
        if isinstance(rv, Response):
            return rv.status_code if status == 200 else status, rv.mimetype, rv.body
        if isinstance(rv, (dict, list)):
            return status, "application/json", _json.dumps(rv)
        return status, "text/html", "" if rv is None else str(rv)

    def run(self, host="127.0.0.1", port=5000, debug=False, **kw):
        _js.web_listen(port)
        print(" * Serving Flask app '%s'" % self.name)
        print(" * Running on http://%s:%d (open the lab's Web page view)" % (_js.ip(), port))
        while True:
            req = _js.web_next(port)
            if req is None:
                _lab.sleep(0.02)
                continue
            r = _json.loads(req)
            try:
                status, ctype, body = self._handle(r["method"], r["path"], r["query"], r["body"], r["headers"])
            except _lab.Stopped:
                raise
            except Exception as e:
                import traceback
                traceback.print_exc()
                status, ctype, body = 500, "text/html", "<h1>Internal Server Error</h1><pre>%s</pre>" % e
            _js.web_reply(r["id"], int(status), ctype, body)
            print('%s - - "%s %s" %d -' % ("192.168.1.2", r["method"], r["path"] + ("?" + r["query"] if r["query"] else ""), status))
