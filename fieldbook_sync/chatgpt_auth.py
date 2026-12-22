"""Official SIWC public-client flow. No project data is accepted by authentication."""

from __future__ import annotations

import base64
import hashlib
import json
import os
from pathlib import Path
import secrets
import threading
import time
import webbrowser
from http.server import BaseHTTPRequestHandler, HTTPServer
from urllib.parse import parse_qs, urlencode, urlsplit
from uuid import uuid4

import requests
from jwt import PyJWTError
from keyring.errors import KeyringError
from cryptography.fernet import InvalidToken
from filelock import FileLock

SAFE_ERRORS = (
    OSError,
    ValueError,
    TypeError,
    KeyError,
    RuntimeError,
    PyJWTError,
    KeyringError,
    InvalidToken,
)

ISSUER = "https://auth.openai.com"
TOKEN = ISSUER + "/api/accounts/oauth/token"
RESOURCE = "https://api.openai.com/v1"
SCOPE = "openid profile email offline_access resource.invoke chatgpt.tokens.use.direct"


class ConnectionError(ValueError):
    """Safe public error; never includes provider bodies, URLs or credentials."""


def request(method, url, *, revocation=False, **kwargs):
    parsed = urlsplit(url)
    trusted_revocation = (
        revocation
        and parsed.scheme == "https"
        and parsed.netloc == "auth.openai.com"
        and not parsed.query
        and not parsed.fragment
        and parsed.path.startswith("/")
    )
    if not trusted_revocation and url not in {
        TOKEN,
        ISSUER + "/.well-known/jwks.json",
        ISSUER + "/.well-known/openid-configuration",
        RESOURCE + "/models",
        RESOURCE + "/responses",
    }:
        raise ConnectionError("Provider endpoint is not allowed.")
    session = requests.Session()
    session.trust_env = False
    try:
        response = session.request(method, url, allow_redirects=False, timeout=(10, 60), **kwargs)
        if not 200 <= response.status_code < 300:
            response.close()
            raise ConnectionError(
                "Provider unavailable, authorization expired, or usage limit reached. Use local processing."
            )
        return response
    except requests.RequestException:
        raise ConnectionError("Provider connection failed. Use local processing.") from None
    finally:
        session.close()


class CredentialStore:
    """Native OS vault only; explicitly reject plaintext and third-party backends."""

    def __init__(self):
        import keyring

        backend = keyring.get_keyring()
        if type(backend).__module__ not in {
            "keyring.backends.Windows",
            "keyring.backends.macOS",
            "keyring.backends.SecretService",
        }:
            raise ConnectionError("An unlocked native OS credential vault is required for sign-in.")
        self.backend = backend
        # Windows Credential Manager blobs are size-limited. Keep only an encryption
        # key in the vault; encrypted tokens live outside all project/export roots.
        self.path = (
            Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".config")
            / "SurveySync"
            / "auth"
            / "chatgpt.enc"
        )

    def _cipher(self):
        from cryptography.fernet import Fernet

        key = self.backend.get_password("SurveySync.ChatGPT", "encryption-key-v1")
        if not key:
            if self.path.exists():
                raise ConnectionError("Credential vault key is unavailable.")
            key = Fernet.generate_key().decode("ascii")
            self.backend.set_password("SurveySync.ChatGPT", "encryption-key-v1", key)
        return Fernet(key.encode("ascii"))

    def load(self):
        if self.path.exists():
            return json.loads(self._cipher().decrypt(self.path.read_bytes()))
        return {"host": "urn:uuid:" + str(uuid4()), "profiles": {}, "active": ""}

    def save(self, value):
        encrypted = self._cipher().encrypt(json.dumps(value).encode())
        self.path.parent.mkdir(parents=True, exist_ok=True, mode=0o700)
        temporary = self.path.with_suffix("." + secrets.token_hex(8) + ".tmp")
        try:
            with open(temporary, "xb") as stream:
                os.chmod(temporary, 0o600)
                stream.write(encrypted)
                stream.flush()
                os.fsync(stream.fileno())
            os.replace(temporary, self.path)
        finally:
            temporary.unlink(missing_ok=True)


def verify_identity(token, client_id, nonce=None):
    import jwt

    with request("GET", ISSUER + "/.well-known/jwks.json") as response:
        keys = jwt.PyJWKSet.from_dict(response.json())
    header = jwt.get_unverified_header(token)
    if header.get("alg") != "RS256":
        raise ConnectionError("Invalid account identity.")
    matching = [k for k in keys.keys if k.key_id == header.get("kid")]
    if len(matching) != 1:
        raise ConnectionError("Invalid account signing key.")
    claims = jwt.decode(
        token,
        matching[0].key,
        algorithms=["RS256"],
        audience=client_id,
        issuer=ISSUER,
        options={"require": ["exp", "iat", "iss", "aud", "sub"]},
    )
    if not claims.get("sub") or (
        nonce is not None and not secrets.compare_digest(str(claims.get("nonce", "")), nonce)
    ):
        raise ConnectionError("Invalid account identity.")
    return claims


class ChatGPTAuth:
    def __init__(self, store_factory=CredentialStore):
        self.store_factory = store_factory
        lock_dir = (
            Path(os.environ.get("LOCALAPPDATA") or Path.home() / ".config") / "SurveySync" / "auth"
        )
        self.lock = FileLock(lock_dir / "chatgpt.lock", timeout=5)
        self.pending = None
        self.message = "Disconnected. Local processing remains available."

    def _load(self):
        store = self.store_factory()
        return store, store.load()

    def status(self):
        try:
            with self.lock:
                _, data = self._load()
        except SAFE_ERRORS:
            return {
                "available": False,
                "connected": False,
                "pending": False,
                "message": "An unlocked native OS credential vault is required.",
                "profiles": [],
            }
        active = data["profiles"].get(data["active"], {})
        connected = bool(active.get("access_token"))
        sharing = "chatgpt.tokens.use.direct" in active.get("scopes", [])
        message = self.message
        if connected and not self.pending:
            message = (
                "Connected. Uploads require separate approval."
                if sharing
                else "Signed in without plan usage permission. Reauthorize to review pages."
            )
        return {
            "available": True,
            "connected": bool(active.get("access_token")),
            "sharing": "chatgpt.tokens.use.direct" in active.get("scopes", []),
            "pending": self.pending is not None,
            "message": message,
            "active": data["active"],
            "profiles": [
                {"id": key, "label": p.get("email") or "ChatGPT account"}
                for key, p in data["profiles"].items()
            ],
        }

    def begin(self, profile_id=""):
        with self.lock:
            if self.pending:
                raise ConnectionError("Sign-in already pending. Cancel it before starting again.")
            store, data = self._load()
            if profile_id and profile_id not in data["profiles"]:
                raise ConnectionError("Unknown account.")
            store.save(data)  # Persist stable host before opening browser.
            profile = data["profiles"].get(profile_id, {})
            pending = {
                "state": secrets.token_urlsafe(32),
                "nonce": secrets.token_urlsafe(32),
                "verifier": secrets.token_urlsafe(64),
                "client": profile_id,
                "subject": profile.get("subject"),
                "deadline": time.monotonic() + 600,
            }
            owner = self

            class Callback(BaseHTTPRequestHandler):
                def log_message(self, *_args):
                    pass  # Authorization codes must never reach HTTP logs.

                def do_GET(self):
                    valid = False
                    try:
                        parsed = urlsplit(self.path)
                        if parsed.path != "/auth/callback" or len(self.path) > 16384:
                            raise ConnectionError("Invalid callback.")
                        params = parse_qs(parsed.query, max_num_fields=12)
                        if any(len(v) != 1 for v in params.values()):
                            raise ConnectionError("Invalid callback.")
                        valid = owner.complete({k: v[0] for k, v in params.items()}, pending)
                    except SAFE_ERRORS:
                        valid = False
                    self.send_response(200 if valid else 400)
                    self.send_header("Content-Type", "text/plain; charset=utf-8")
                    self.send_header("Cache-Control", "no-store")
                    self.send_header("Referrer-Policy", "no-referrer")
                    self.end_headers()
                    self.wfile.write(b"Return to SurveySync to check connection status.")

            class BoundedServer(HTTPServer):
                def get_request(self):
                    connection, address = super().get_request()
                    connection.settimeout(2)
                    return connection, address

            server = BoundedServer(("127.0.0.1", 0), Callback)
            server.timeout = 0.5
            pending["redirect"] = f"http://127.0.0.1:{server.server_port}/auth/callback"
            self.pending = pending

            def listen():
                try:
                    while self.pending is pending and time.monotonic() < pending["deadline"]:
                        server.handle_request()
                finally:
                    server.server_close()
                    with self.lock:
                        if self.pending is pending:
                            self.pending = None
                            self.message = "Sign-in timed out. Local processing remains available."

            threading.Thread(target=listen, daemon=True).start()
            params = dict(
                client_id=profile_id or "dynamic_agent_client",
                ext_agent_host_id=data["host"],
                response_type="code",
                redirect_uri=pending["redirect"],
                scope=SCOPE,
                resource=RESOURCE,
                state=pending["state"],
                nonce=pending["nonce"],
                code_challenge_method="S256",
                code_challenge=base64.urlsafe_b64encode(
                    hashlib.sha256(pending["verifier"].encode()).digest()
                )
                .decode()
                .rstrip("="),
            )
            if not profile_id:
                params["agent_name_hint"] = "SurveySync"
            self.message = "Waiting for browser sign-in. No field notes are sent."
            if not webbrowser.open(ISSUER + "/api/accounts/authorize?" + urlencode(params)):
                self.pending = None
                raise ConnectionError("Could not open the system browser.")
            return self.status()

    def complete(self, params, pending):
        with self.lock:
            if (
                self.pending is not pending
                or time.monotonic() >= pending["deadline"]
                or not secrets.compare_digest(params.get("state", ""), pending["state"])
            ):
                return False
            self.pending = None  # Consume once, including denied consent.
            try:
                if params.get("error") or not params.get("code"):
                    raise ConnectionError("Sign-in was not completed.")
                client = params.get("client_id") or pending["client"]
                if not client.startswith("oaiapp_") or (
                    pending["client"] and client != pending["client"]
                ):
                    raise ConnectionError("Registration did not match.")
                store, data = self._load()
                profile = data["profiles"].setdefault(client, {})
                store.save(data)  # Retain issued client even if code exchange fails.
                with request(
                    "POST",
                    TOKEN,
                    data=dict(
                        grant_type="authorization_code",
                        client_id=client,
                        code=params["code"],
                        code_verifier=pending["verifier"],
                        redirect_uri=pending["redirect"],
                        resource=RESOURCE,
                    ),
                ) as response:
                    tokens = response.json()
                identity = verify_identity(tokens["id_token"], client, pending["nonce"])
                expected = pending["subject"] or profile.get("subject")
                if expected and identity["sub"] != expected:
                    raise ConnectionError("Account identity changed.")
                if tokens.get("token_type", "").lower() != "bearer" or not tokens.get(
                    "access_token"
                ):
                    raise ConnectionError("Invalid credentials.")
                # Never reuse a previous session's refresh token after reauthorization.
                profile.clear()
                profile.update(tokens)
                profile.update(
                    subject=identity["sub"],
                    email=identity.get("email", ""),
                    scopes=tokens.get("scope", "").split(),
                    expires_at=time.time() + float(tokens.get("expires_in", 0)),
                )
                data["active"] = client
                store.save(data)
                self.message = "Connected. Uploads still require separate approval."
                return True
            except SAFE_ERRORS:
                self.message = (
                    "Sign-in could not be verified. Try again; local processing is available."
                )
                return False

    def cancel(self):
        with self.lock:
            self.pending = None
            self.message = "Sign-in cancelled."

    def select(self, profile_id):
        with self.lock:
            if self.pending:
                raise ConnectionError("Finish or cancel sign-in first.")
            store, data = self._load()
            if profile_id not in data["profiles"]:
                raise ConnectionError("Unknown account.")
            data["active"] = profile_id
            store.save(data)

    def disconnect(self):
        with self.lock:
            self.cancel()
            store, data = self._load()
            p = data["profiles"].get(data["active"], {})
            revoked = False
            try:
                if p.get("refresh_token"):
                    with request("GET", ISSUER + "/.well-known/openid-configuration") as response:
                        endpoint = response.json().get("revocation_endpoint", "")
                    with request(
                        "POST",
                        endpoint,
                        revocation=True,
                        data={
                            "token": p["refresh_token"],
                            "token_type_hint": "refresh_token",
                            "client_id": data["active"],
                        },
                    ):
                        revoked = True
            except SAFE_ERRORS:
                revoked = False
            # Local removal is unconditional even if remote revocation is unavailable.
            for key in ("access_token", "refresh_token", "id_token"):
                p.pop(key, None)
            p["scopes"] = []
            store.save(data)
            self.message = (
                "Disconnected and renewable session revoked."
                if revoked
                else "Disconnected locally. Remote revocation not confirmed; remove SurveySync in ChatGPT Settings."
            )

    def credentials(self):
        with self.lock:
            store, data = self._load()
            client = data["active"]
            p = data["profiles"].get(client, {})
            if not p.get("access_token") or "chatgpt.tokens.use.direct" not in p.get("scopes", []):
                raise ConnectionError("Sign in and grant ChatGPT plan usage first.")
            if p.get("expires_at", 0) <= time.time() + 60:
                try:
                    with request(
                        "POST",
                        TOKEN,
                        data=dict(
                            grant_type="refresh_token",
                            client_id=client,
                            refresh_token=p["refresh_token"],
                            resource=RESOURCE,
                        ),
                    ) as response:
                        tokens = response.json()
                    if tokens.get("id_token"):
                        identity = verify_identity(tokens["id_token"], client)
                        if identity["sub"] != p["subject"]:
                            raise ConnectionError("Account identity changed.")
                    if (
                        not tokens.get("access_token")
                        or tokens.get("token_type", "").lower() != "bearer"
                    ):
                        raise ConnectionError("Invalid refreshed credentials.")
                    p.update(tokens)
                    if "scope" in tokens:
                        p["scopes"] = tokens["scope"].split()
                    p["expires_at"] = time.time() + float(tokens.get("expires_in", 0))
                    store.save(data)
                except SAFE_ERRORS:
                    raise ConnectionError(
                        "Sign in again. Local processing remains available."
                    ) from None
            if "chatgpt.tokens.use.direct" not in p["scopes"]:
                raise ConnectionError("ChatGPT plan permission is missing.")
            return client, p["access_token"]
