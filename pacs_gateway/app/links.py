"""Süreli dosya linkleri. İmza adresi değil yolu kapsar; aynı link iç ve dış adreste geçerlidir."""

import hashlib
import hmac


def _signature(path: str, expires: int, secret: str) -> str:
    return hmac.new(secret.encode(), f"{path}\n{expires}".encode(), hashlib.sha256).hexdigest()


def sign_path(path: str, expires: int, secret: str) -> str:
    return f"{path}?expires={expires}&signature={_signature(path, expires, secret)}"


def verify(path: str, expires: int, signature: str, secret: str, now: float) -> bool:
    expected = _signature(path, expires, secret)
    return now < expires and hmac.compare_digest(expected.encode(), signature.encode())
