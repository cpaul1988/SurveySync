"""Offline synthetic security/regression tests: never contact an AI provider."""

import copy
import json
import time
from urllib.parse import parse_qs, urlsplit

import pytest

from fieldbook_sync import chatgpt_auth as module
from fieldbook_sync.chatgpt_auth import ChatGPTAuth, ConnectionError
from fieldbook_sync.cloud_review import NoteResult, ReviewService, cross_validate


class Store:
    def __init__(self):
        self.data = {"host": "urn:uuid:test", "profiles": {}, "active": ""}

    def load(self):
        return copy.deepcopy(self.data)

    def save(self, data):
        self.data = copy.deepcopy(data)


class Response:
    def __init__(self, data):
        self.data = data

    def __enter__(self):
        return self

    def __exit__(self, *args):
        pass

    def json(self):
        return self.data


@pytest.fixture
def setup_auth(monkeypatch):
    store = Store()
    auth = ChatGPTAuth(lambda: store)
    urls = []
    monkeypatch.setattr(module.webbrowser, "open", lambda url: urls.append(url) or True)
    yield auth, store, urls
    auth.cancel()


def tokens():
    return dict(
        access_token="SECRET_ACCESS",
        refresh_token="SECRET_REFRESH",
        id_token="SECRET_ID",
        token_type="Bearer",
        expires_in=3600,
        scope=module.SCOPE,
    )


def connect(auth, monkeypatch):
    auth.begin()
    pending = auth.pending
    monkeypatch.setattr(module, "request", lambda *a, **k: Response(tokens()))
    monkeypatch.setattr(
        module, "verify_identity", lambda *a: {"sub": "subject", "email": "a@example.test"}
    )
    assert auth.complete(
        {"state": pending["state"], "code": "code", "client_id": "oaiapp_test"}, pending
    )


def test_signin_no_upload_and_official_pkce(setup_auth, monkeypatch):
    auth, store, urls = setup_auth
    monkeypatch.setattr(module, "request", lambda *a, **k: pytest.fail("Network before callback"))
    auth.begin()
    parsed = urlsplit(urls[0])
    q = parse_qs(parsed.query)
    assert parsed.netloc == "auth.openai.com"
    assert q["client_id"] == ["dynamic_agent_client"]
    assert q["code_challenge_method"] == ["S256"]
    assert q["ext_agent_host_id"] == [store.data["host"]]
    assert urlsplit(q["redirect_uri"][0]).hostname == "127.0.0.1"
    assert q["state"][0] != q["nonce"][0]
    assert not store.data["profiles"]


def test_invalid_state_does_not_consume_and_replay_blocked(setup_auth, monkeypatch):
    auth, _, _ = setup_auth
    auth.begin()
    pending = auth.pending
    monkeypatch.setattr(
        module, "request", lambda *a, **k: pytest.fail("Invalid callback exchanged")
    )
    assert not auth.complete({"state": "wrong"}, pending)
    assert auth.pending is pending
    assert not auth.complete({"state": pending["state"], "error": "access_denied"}, pending)
    assert auth.pending is None
    assert not auth.complete({"state": pending["state"], "code": "replay"}, pending)


def test_success_redaction_disconnect_and_registration_reuse(setup_auth, monkeypatch):
    auth, store, urls = setup_auth
    connect(auth, monkeypatch)
    assert auth.status()["sharing"]
    assert "SECRET" not in json.dumps(auth.status())
    auth.disconnect()
    assert not auth.status()["connected"]
    assert store.data["profiles"]["oaiapp_test"]["subject"] == "subject"
    auth.begin("oaiapp_test")
    q = parse_qs(urlsplit(urls[-1]).query)
    assert q["client_id"] == ["oaiapp_test"]
    assert "agent_name_hint" not in q


@pytest.mark.parametrize("failure", ["client", "nonce", "timeout", "no_token"])
def test_bad_signin_never_connects(setup_auth, monkeypatch, failure):
    auth, _, _ = setup_auth
    auth.begin()
    pending = auth.pending
    data = tokens()
    if failure == "no_token":
        data.pop("access_token")
    if failure == "timeout":
        pending["deadline"] = 0
    monkeypatch.setattr(module, "request", lambda *a, **k: Response(data))

    def identity(*a):
        if failure == "nonce":
            raise ValueError("SECRET")
        return {"sub": "s"}

    monkeypatch.setattr(module, "verify_identity", identity)
    assert not auth.complete(
        {
            "state": pending["state"],
            "code": "c",
            "client_id": "dynamic_agent_client" if failure == "client" else "oaiapp_test",
        },
        pending,
    )
    assert not auth.status()["connected"]
    assert "SECRET" not in auth.status()["message"]


def test_refresh_rotation_and_scope_revocation(setup_auth, monkeypatch):
    auth, store, _ = setup_auth
    connect(auth, monkeypatch)
    store.data["profiles"]["oaiapp_test"]["expires_at"] = 0
    renewed = tokens() | {"refresh_token": "ROTATED", "scope": "openid"}
    monkeypatch.setattr(module, "request", lambda *a, **k: Response(renewed))
    with pytest.raises(ConnectionError, match="permission"):
        auth.credentials()
    assert store.data["profiles"]["oaiapp_test"]["refresh_token"] == "ROTATED"


def test_actual_signature_issuer_audience_nonce_validation(monkeypatch):
    import jwt
    from cryptography.hazmat.primitives.asymmetric import rsa

    private = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    jwk = json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(private.public_key())) | {
        "kid": "test",
        "alg": "RS256",
    }
    monkeypatch.setattr(module, "request", lambda *a, **k: Response({"keys": [jwk]}))
    claims = {
        "iss": module.ISSUER,
        "aud": "oaiapp_test",
        "sub": "s",
        "iat": int(time.time()),
        "exp": int(time.time()) + 600,
        "nonce": "nonce",
    }

    def encode(c, key=private):
        return jwt.encode(c, key, algorithm="RS256", headers={"kid": "test"})

    assert module.verify_identity(encode(claims), "oaiapp_test", "nonce")["sub"] == "s"
    for changed in (
        {"iss": "https://evil.test"},
        {"aud": "other"},
        {"exp": 1},
        {"nonce": "bad"},
        {"sub": ""},
    ):
        with pytest.raises(Exception):
            module.verify_identity(encode(claims | changed), "oaiapp_test", "nonce")
    other = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    with pytest.raises(Exception):
        module.verify_identity(encode(claims, other), "oaiapp_test", "nonce")


def test_plaintext_vault_rejected(monkeypatch):
    import keyring

    monkeypatch.setattr(keyring, "get_keyring", lambda: object())
    with pytest.raises(ConnectionError, match="native OS"):
        module.CredentialStore()


class FakeAuth:
    def credentials(self):
        return "oaiapp_test", "SECRET"


def result():
    return NoteResult.model_validate(
        {
            "entries": [
                {
                    "point_id": "001A",
                    "text": "rod 1.83 ft",
                    "measurements": ["1.83"],
                    "uncertainty": "",
                }
            ]
        }
    )


def test_exact_point_id_and_measurement_comparison():
    assert cross_validate(result(), "001A 1.83")["entries"][0]["comparison"] == "agreement"
    assert cross_validate(result(), "1A 1.38")["entries"][0]["comparison"] != "agreement"
    assert cross_validate(result(), "")["review_required"]


def test_consent_binding_one_use_and_cache(monkeypatch):
    service = ReviewService(FakeAuth())
    calls = []
    monkeypatch.setattr(service, "_infer", lambda *a: calls.append(a) or result())
    p = service.preview("project", "page", b"image", "001A 1.83", "model")
    with pytest.raises(ConnectionError):
        service.run(p["approval_token"], "project", b"image", False)
    output = service.run(p["approval_token"], "project", b"image", True)
    assert output["provider"] == "chatgpt" and len(calls) == 1
    with pytest.raises(ConnectionError):
        service.run(p["approval_token"], "project", b"image", True)
    p = service.preview("project", "page", b"image", "001A 1.83", "model")
    assert service.run(p["approval_token"], "project", b"image", True)["cached"]
    assert len(calls) == 1


@pytest.mark.parametrize("changed", ["project", "image", "expired", "account"])
def test_approval_cannot_follow_changed_context(monkeypatch, changed):
    service = ReviewService(FakeAuth())
    monkeypatch.setattr(service, "_infer", lambda *a: pytest.fail("Unapproved upload"))
    p = service.preview("project", "page", b"image", "", "model")
    if changed == "expired":
        service.pending[p["approval_token"]]["expires"] = 0
    if changed == "account":
        monkeypatch.setattr(service.auth, "credentials", lambda: ("other", "secret"))
    with pytest.raises(ConnectionError):
        service.run(
            p["approval_token"],
            "other" if changed == "project" else "project",
            b"changed" if changed == "image" else b"image",
            True,
        )


def test_cloud_error_local_fallback_is_redacted(monkeypatch):
    service = ReviewService(FakeAuth())

    def fail(*a):
        raise RuntimeError("SECRET provider body")

    monkeypatch.setattr(service, "_infer", fail)
    p = service.preview("project", "page", b"image", "local OCR", "model")
    output = service.run(p["approval_token"], "project", b"image", True)
    assert output["provider"] == "local" and output["local_text"] == "local OCR"
    assert "SECRET" not in json.dumps(output)
    assert not service.cache


@pytest.mark.parametrize(
    "ending", ["response.completed", "response.incomplete", "response.failed", None]
)
def test_stream_completion_and_no_partial_acceptance(monkeypatch, ending):
    from fieldbook_sync import cloud_review

    class Stream(Response):
        def iter_lines(self):
            yield (
                b"data: "
                + json.dumps(
                    {"type": "response.output_text.delta", "delta": result().model_dump_json()}
                ).encode()
            )
            if ending:
                yield b"data: " + json.dumps({"type": ending}).encode()

    def transport(*args, **kwargs):
        assert kwargs["json"]["store"] is False and kwargs["json"]["stream"] is True
        assert "tools" not in kwargs["json"] and "max_output_tokens" not in kwargs["json"]
        return Stream({})

    monkeypatch.setattr(cloud_review, "request", transport)
    service = ReviewService(FakeAuth())
    if ending == "response.completed":
        assert service._infer("m", "s", b"image").entries
    else:
        with pytest.raises(ConnectionError):
            service._infer("m", "s", b"image")


def test_cloud_route_csrf_and_host_guards(tmp_path):
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from fieldbook_sync.cloud_review import build_router

    app = FastAPI()
    app.include_router(build_router(lambda: None, app_root=tmp_path / "install"))
    with TestClient(app, base_url="http://127.0.0.1") as client:
        assert client.post("/api/chatgpt/signin", json={}).status_code == 403
        assert (
            client.get("/api/chatgpt/status", headers={"Origin": "https://evil.test"}).status_code
            == 403
        )
        assert client.get("/api/chatgpt/status", headers={"Host": "evil.test"}).status_code == 403
        assert client.get("/api/chatgpt/status").status_code == 200


def test_encrypted_vault_handles_large_windows_tokens(tmp_path, monkeypatch):
    import keyring
    from fieldbook_sync.chatgpt_auth import CredentialStore

    class Vault:
        values = {}

        def get_password(self, service, account):
            return self.values.get((service, account))

        def set_password(self, service, account, value):
            assert len(value) < 2560
            self.values[service, account] = value

    Vault.__module__ = "keyring.backends.Windows"
    monkeypatch.setattr(keyring, "get_keyring", Vault)
    monkeypatch.setenv("LOCALAPPDATA", str(tmp_path))
    store = CredentialStore()
    data = store.load()
    data["profiles"]["oaiapp_test"] = {"access_token": "SECRET" * 2000}
    store.save(data)
    assert store.load() == data
    assert b"SECRET" not in store.path.read_bytes()
    assert not list(store.path.parent.glob("*.tmp"))
    store.path.write_bytes(b"corrupted")
    with pytest.raises(Exception):
        store.load()


def test_ui_routes_validate_payloads_and_preview_local_only(tmp_path, monkeypatch):
    from types import SimpleNamespace
    from threading import RLock
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from PIL import Image
    from fieldbook_sync import cloud_review, ocr_local
    from fieldbook_sync.models import FieldBookPage

    path = tmp_path / "page.png"
    import base64
    import io

    exif = Image.Exif()
    exif[270] = "private job"
    Image.new("RGB", (10, 10), "white").save(path, exif=exif, icc_profile=b"private profile")
    page = FieldBookPage(
        page_id="page",
        source_name="synthetic",
        page_number=1,
        image_path=str(path),
        mime_type="image/png",
    )
    runtime = SimpleNamespace(
        storage=SimpleNamespace(
            root=tmp_path, lock=RLock(), state=SimpleNamespace(fieldbook_pages=[page])
        )
    )

    class Auth(FakeAuth):
        def status(self):
            return {"connected": True}

        def begin(self, profile):
            return {"started": True}

    monkeypatch.setattr(cloud_review, "ChatGPTAuth", Auth)

    def read_local(page, app_root, timeout, **options):
        assert app_root == tmp_path / "install"
        assert page.image_path == str(path)
        return {"results": [{"views": [{"block_content": "001A 1.83"}]}]}

    monkeypatch.setattr(ocr_local, "run_paddle_page", read_local)
    monkeypatch.setattr(cloud_review, "request", lambda *a, **k: pytest.fail("Preview uploaded"))
    app = FastAPI()
    app.include_router(cloud_review.build_router(lambda: runtime, app_root=tmp_path / "install"))
    with TestClient(app, base_url="http://127.0.0.1") as client:
        csrf = client.get("/api/chatgpt/status").json()["csrf"]
        headers = {"X-SurveySync-AI": csrf}
        assert client.post("/api/chatgpt/signin", json={}, headers=headers).json() == {
            "started": True
        }
        assert client.get("/api/chatgpt/pages").json()["pages"][0]["id"] == "page"
        with monkeypatch.context() as ctx:
            ctx.setattr(ocr_local, "run_paddle_page", lambda *a, **kw: pytest.fail("Early OCR"))
            payload = {"page_id": "page", "model": "m"}
            assert client.post("/api/chatgpt/preview-image", json=payload).status_code == 403
            early = client.post("/api/chatgpt/preview-image", json=payload, headers=headers)
            assert early.status_code == 200
            assert set(early.json()) == {"page_id", "image_png"}
            assert early.headers["cache-control"] == "no-store"
        response = client.post(
            "/api/chatgpt/preview", json={"page_id": "page", "model": "m"}, headers=headers
        )
        assert early.json()["image_png"] == response.json()["image_png"]
        assert response.status_code == 200, response.text
        p = response.json()
        assert p["local_ocr_available"] and p["local_ocr_status"] == "available"
        assert response.headers["cache-control"] == "no-store"
        prepared = base64.b64decode(p["image_png"])
        assert len(prepared) == p["bytes"]
        with Image.open(io.BytesIO(prepared)) as png:
            assert not png.getexif() and "icc_profile" not in png.info
        assert (
            client.post(
                "/api/chatgpt/review",
                json={"page_id": "page", "approval_token": p["approval_token"], "approved": "yes"},
                headers=headers,
            ).status_code
            == 422
        )

        actual = []
        monkeypatch.setattr(
            ReviewService,
            "_infer",
            lambda self, model, access, image: actual.append(image) or result(),
        )
        approved = {"page_id": "page", "approval_token": p["approval_token"], "approved": True}
        reviewed = client.post("/api/chatgpt/review", json=approved, headers=headers)
        assert reviewed.status_code == 200
        assert reviewed.json()["entries"][0]["comparison"] == "agreement"
        assert actual == [prepared]
        runtime.storage.root = tmp_path / "other"
        runtime.storage.root.mkdir()
        assert (
            client.post(
                "/api/chatgpt/preview", json={"page_id": "page", "model": "m"}, headers=headers
            ).status_code
            == 400
        )


@pytest.mark.skipif(
    __import__("sys").platform != "win32", reason="Native Windows credential vault acceptance"
)
def test_windows_native_credential_vault_round_trip():
    import keyring
    from uuid import uuid4

    service = "SurveySync.Tests." + uuid4().hex
    backend = keyring.get_keyring()
    assert type(backend).__module__ == "keyring.backends.Windows"
    try:
        backend.set_password(service, "synthetic", "synthetic-test-key")
        assert backend.get_password(service, "synthetic") == "synthetic-test-key"
    finally:
        backend.delete_password(service, "synthetic")


def test_remote_revocation_discovered_and_credentials_cleared(setup_auth, monkeypatch):
    auth, store, _ = setup_auth
    connect(auth, monkeypatch)
    calls = []

    def transport(method, url, **kwargs):
        calls.append((method, url, kwargs))
        return Response({"revocation_endpoint": module.ISSUER + "/test-revoke"})

    monkeypatch.setattr(module, "request", transport)
    auth.disconnect()
    assert calls[-1][2]["data"]["token"] == "SECRET_REFRESH"
    assert "revoked" in auth.status()["message"]
    assert "access_token" not in store.data["profiles"]["oaiapp_test"]


def test_transport_disables_proxies_and_redirects(monkeypatch):
    class Session:
        trust_env = True

        def request(self, method, url, **kwargs):
            assert self.trust_env is False
            assert kwargs["allow_redirects"] is False
            assert kwargs["timeout"] == (10, 60)
            return type("Redirect", (), {"status_code": 302, "close": lambda self: None})()

        def close(self):
            pass

    monkeypatch.setattr(module.requests, "Session", Session)
    with pytest.raises(ConnectionError):
        module.request("GET", module.RESOURCE + "/models")
    for url in [
        "https://evil.test/revoke",
        "https://auth.openai.com.evil.test/revoke",
        "https://auth.openai.com@evil.test/revoke",
        "http://auth.openai.com/revoke",
    ]:
        with pytest.raises(ConnectionError):
            module.request("POST", url, revocation=True)


def test_reauthorization_discards_old_refresh_token(setup_auth, monkeypatch):
    auth, store, _ = setup_auth
    connect(auth, monkeypatch)
    auth.begin("oaiapp_test")
    pending = auth.pending
    replacement = tokens()
    replacement.pop("refresh_token")
    monkeypatch.setattr(module, "request", lambda *a, **k: Response(replacement))
    assert auth.complete({"state": pending["state"], "code": "new"}, pending)
    assert "refresh_token" not in store.data["profiles"]["oaiapp_test"]
    assert "Connected" in ChatGPTAuth(lambda: store).status()["message"]


def test_repeat_preview_supersedes_prior_approval_and_expired_login_falls_back(monkeypatch):
    service = ReviewService(FakeAuth())
    first = service.preview("project", "page", b"image", "local", "model")
    for _ in range(10):
        last = service.preview("project", "page", b"image", "local", "model")
    monkeypatch.setattr(service, "_infer", lambda *a: pytest.fail("Unexpected upload"))
    with pytest.raises(ConnectionError):
        service.run(first["approval_token"], "project", b"image", True)

    def expired():
        raise ConnectionError("Sign in again")

    monkeypatch.setattr(service.auth, "credentials", expired)
    output = service.run(last["approval_token"], "project", b"image", True)
    assert output["provider"] == "local" and output["local_text"] == "local"


def test_uncertainty_and_missing_measurements_are_never_agreement():
    data = result()
    data.entries[0].uncertainty = "pipe unclear"
    assert cross_validate(data, "001A 1.83")["entries"][0]["comparison"] != "agreement"
    data.entries[0].uncertainty = ""
    data.entries[0].measurements = []
    assert cross_validate(data, "001A 1.83")["entries"][0]["comparison"] != "agreement"


def test_project_switch_rebinds_catalog_preview_and_approval(tmp_path, monkeypatch):
    from types import SimpleNamespace
    from fastapi import FastAPI
    from fastapi.testclient import TestClient
    from PIL import Image
    from fieldbook_sync import cloud_review, ocr_local
    from fieldbook_sync.models import FieldBookPage
    from fieldbook_sync.storage import AppStorage

    def project(name):
        storage = AppStorage(tmp_path / name)
        path = storage.page_dir / "same.png"
        Image.new("RGB", (15, 20), "white").save(path)
        storage.state.fieldbook_pages = [
            FieldBookPage(
                page_id="same",
                source_name=name,
                page_number=1,
                image_path=str(path),
                mime_type="image/png",
            )
        ]
        return SimpleNamespace(storage=storage)

    class Auth(FakeAuth):
        def status(self):
            return {"connected": True}

    monkeypatch.setattr(cloud_review, "ChatGPTAuth", Auth)
    monkeypatch.setattr(ocr_local, "run_paddle_page", lambda *a, **k: {})
    monkeypatch.setattr(cloud_review, "request", lambda *a, **k: pytest.fail("Unapproved upload"))
    current = project("first")
    app = FastAPI()
    app.include_router(cloud_review.build_router(lambda: current, app_root=tmp_path / "install"))
    with TestClient(app, base_url="http://127.0.0.1") as client:
        headers = {"X-SurveySync-AI": client.get("/api/chatgpt/status").json()["csrf"]}
        prepared = client.post(
            "/api/chatgpt/preview", headers=headers, json={"page_id": "same", "model": "m"}
        ).json()
        current = project("second")
        assert client.get("/api/chatgpt/pages").json()["pages"][0]["label"].startswith("second")
        attempted = client.post(
            "/api/chatgpt/review",
            headers=headers,
            json={
                "page_id": "same",
                "approved": True,
                "approval_token": prepared["approval_token"],
            },
        )
        assert attempted.status_code == 400 and "project changed" in attempted.json()["detail"]


def test_measurement_phrases_are_exact_page_evidence():
    data = result()
    data.entries[0].measurements = ["Dip=2.10", '8" PVC', "AZ=45°", "AZ=to 902"]
    page = '001A\nDip = 2.10\n8 " PVC\nAZ=45°\nAZ = to 902'
    checked = cross_validate(data, page)
    row = checked["entries"][0]
    assert row["measurements_in_local_ocr"] == data.entries[0].measurements
    assert checked["comparison_scope"] == "page_text_only"
    assert row["comparison"] == "agreement"
    assert row["review_required"] and checked["review_required"]
    wrong = '001A\nDip=2.101\n18" PVC\nAZ=145°\nAZ=to 9021'
    assert cross_validate(data, wrong)["entries"][0]["measurements_in_local_ocr"] == []
    data.entries[0].measurements = ['8" PVC', '8" PVC']
    for evidence in ['001A 8" PVC', '001A 8"\nPVC']:
        assert cross_validate(data, evidence)["entries"][0]["comparison"] != "agreement"
    assert cross_validate(data, '001A 8" PVC 8" PVC')["entries"][0]["comparison"] == "agreement"


def test_no_text_is_not_a_disagreement(monkeypatch, tmp_path):
    from fieldbook_sync import cloud_review, ocr_local

    monkeypatch.setattr(ocr_local, "run_paddle_page", lambda *a, **k: {})
    assert cloud_review._local_preview(None, tmp_path) == ("", "no_text")
    checked = cross_validate(result(), "  ")
    assert not checked["local_ocr_available"]
    assert checked["entries"][0]["comparison"] == "local_ocr_unavailable"
    assert checked["entries"][0]["review_required"]

    def failed(*args, **kwargs):
        raise RuntimeError("private project name and secret paths")

    monkeypatch.setattr(ocr_local, "run_paddle_page", failed)
    assert cloud_review._local_preview(None, tmp_path) == ("", "missing_runtime")
    python = ocr_local.paddle_python_path(tmp_path)
    python.parent.mkdir(parents=True)
    python.touch()
    assert cloud_review._local_preview(None, tmp_path) == ("", "missing_bridge")
    (tmp_path / "paddle_bridge.py").touch()
    assert cloud_review._local_preview(None, tmp_path) == ("", "worker_error")


def test_preview_uses_project_cache_and_bounds_worker(monkeypatch, tmp_path):
    from fieldbook_sync import cloud_review, ocr_local

    cache = tmp_path / "job" / "ocr_cache_v1"

    def simulate(page, app_root, timeout, *, cache_dir, cancel_check):
        assert app_root == tmp_path / "install" and timeout == 90
        assert cache_dir == cache and not cancel_check()
        raise ocr_local.PaddleCancelled("sensitive input path")

    monkeypatch.setattr(ocr_local, "run_paddle_page", simulate)
    assert cloud_review._local_preview(None, tmp_path / "install", cache) == ("", "timeout")
