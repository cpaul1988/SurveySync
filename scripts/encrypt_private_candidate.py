"""Encrypt the private Windows acceptance artifact before it leaves the runner."""

from __future__ import annotations

import io
import os
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

from cryptography.hazmat.primitives import hashes, serialization
from cryptography.hazmat.primitives.asymmetric import padding, rsa
from cryptography.hazmat.primitives.ciphers.aead import AESGCM

PUBLIC_KEY = b"""-----BEGIN PUBLIC KEY-----
MIIBojANBgkqhkiG9w0BAQEFAAOCAY8AMIIBigKCAYEAtKoG0E2FIeG1JD+TP7qP
fLvRC3tLCL3Sn2w155nMzCBu9N1Mh0s67r7AcsOiT5IXDaQ+fkiW2Ab0HiqpBqIE
k/tIhrW7QNWpJlYKz38G/8y8R/IOEoIcz7fgk+XMCjzzHTY2BY9QEMtMCiQFYpxB
zFtaX/OMgI5frvT6AMV+l52tXdgoVlzp9aedgs3PrYdAIuIvDlvyvlxHwAd9dSG2
99x+Nx48Xz2DM2JSUbW8bp1d/TPkABQnu21YxzmAhH90laAH1OB33hHBf8FuTFZl
/eDj8356BilPHYRBCHRjs//zaWhVw7t94Q1DVJwW/L3Nh3MirbL9azBtJxg1eAXg
IuSiGHc556srvYbAoYWdcQKWumkkAe1Kj83e1Dv5gl/JDANnAoQJllc0hDVd4ZRM
MqH8nvf5eI1D0p1wRiKzl0x5sR+cBBi2T1QkX4lB97WUBFbQpmZv/7gYGMXmMOE4
v6BMc60qwsLVZI+AJ1+5jfkCWEkviot9izWsCN2zM7xjAgMBAAE=
-----END PUBLIC KEY-----
"""
AAD = b"SurveySync private installer v1"


def main() -> None:
    stage, output = map(Path, sys.argv[1:])
    files = sorted(p for p in stage.iterdir() if p.is_file())
    if not any(p.suffix.lower() == ".exe" for p in files):
        raise SystemExit("No verified installer present")
    content = io.BytesIO()
    with ZipFile(content, "w", compression=ZIP_DEFLATED) as z:
        for p in files:
            z.write(p, p.name)
        z.writestr(
            "PRIVATE_TEST_README.txt",
            "SurveySync 10 private test only (application source ae241ea).\n"
            "Internal release ID: 9.5.4-beta.4. Unsigned; Pillow 13.0.0 retains "
            "CVE-2026-137940. Use only trusted synthetic data in a disposable test "
            "environment. No public release or automatic update. Do not share.\n",
        )
    public = serialization.load_pem_public_key(PUBLIC_KEY)
    if not isinstance(public, rsa.RSAPublicKey):
        raise SystemExit("Invalid recipient key")
    key = AESGCM.generate_key(bit_length=256)
    nonce = os.urandom(12)
    wrapped = public.encrypt(
        key,
        padding.OAEP(
            mgf=padding.MGF1(algorithm=hashes.SHA256()),
            algorithm=hashes.SHA256(),
            label=None,
        ),
    )
    encrypted = AESGCM(key).encrypt(nonce, content.getvalue(), AAD)
    with output.open("xb") as file:
        file.write(b"SSPRIVATE1" + len(wrapped).to_bytes(2, "big") + wrapped + nonce + encrypted)
    print("Encrypted approved private acceptance artifact; no plaintext artifact uploaded.")


if __name__ == "__main__":
    main()
