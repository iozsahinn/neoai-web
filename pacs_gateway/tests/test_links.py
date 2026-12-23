from urllib.parse import parse_qs, urlsplit

from app.links import sign_path, verify

PATH = "/files/1.2.3/R1.mp4"


def parts(link):
    split = urlsplit(link)
    query = parse_qs(split.query)
    return split.path, int(query["expires"][0]), query["signature"][0]


def test_signed_path_verifies_until_it_expires():
    path, expires, signature = parts(sign_path(PATH, 1000, "secret"))
    assert (path, expires) == (PATH, 1000)
    assert verify(path, expires, signature, "secret", now=999)
    assert not verify(path, expires, signature, "secret", now=1000)


def test_changed_path_expiry_or_secret_is_rejected():
    _, _, signature = parts(sign_path(PATH, 1000, "secret"))
    assert not verify("/files/1.2.3/R2.mp4", 1000, signature, "secret", now=1)
    assert not verify(PATH, 2000, signature, "secret", now=1)
    assert not verify(PATH, 1000, signature, "other", now=1)
    assert not verify(PATH, 1000, "ğ", "secret", now=1)
