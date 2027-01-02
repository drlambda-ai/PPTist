"""File storage for decks: Vercel Blob when BLOB_READ_WRITE_TOKEN is set, else a local folder (dev).

Every file is written once under a new random name, so nothing is ever overwritten or served stale from a cache.
"""
import json
import os
import urllib.parse
import urllib.request
import uuid

TOKEN = os.environ.get("BLOB_READ_WRITE_TOKEN", "")
LOCAL = os.environ.get("DECK_DATA", os.path.join(os.path.dirname(os.path.dirname(__file__)), ".deck-data"))
LOCAL_PREFIX = "/blob/"  # the dev server serves LOCAL here


class BadRequest(ValueError):
    """Client input validation error safe to return as HTTP 400."""


def _safe_local_path(raw_rel):
    if not isinstance(raw_rel, str) or not raw_rel:
        raise BadRequest("bad path")
    if os.path.isabs(raw_rel) or raw_rel.startswith(("/", "\\")) or "\\" in raw_rel or "\x00" in raw_rel:
        raise BadRequest("bad path")
    base = os.path.realpath(LOCAL)
    target = os.path.realpath(os.path.join(base, raw_rel))
    if os.path.commonpath([base, target]) != base or target == base:
        raise BadRequest("bad path")
    return target


def _is_blob_storage_url(url):
    if not isinstance(url, str) or not url:
        return False
    try:
        parsed = urllib.parse.urlparse(url)
        port = parsed.port
    except ValueError:
        return False
    host = (parsed.hostname or "").lower()
    return (
        parsed.scheme == "https"
        and parsed.username is None
        and parsed.password is None
        and port is None
        and host.endswith(".blob.vercel-storage.com")
    )


def put(name, data, content_type="application/octet-stream"):
    """Store bytes, return the URL the browser and later calls read them from."""
    if not isinstance(name, str):
        raise BadRequest("bad filename")
    safe_name = os.path.basename(name.replace("\\", "/"))
    if not safe_name or safe_name in (".", "..") or "\x00" in safe_name:
        raise BadRequest("bad filename")
    path = f"decks/{uuid.uuid4().hex}/{safe_name}"
    if not TOKEN:
        if os.environ.get("VERCEL"):
            raise RuntimeError("BLOB_READ_WRITE_TOKEN is not configured")
        full = _safe_local_path(path)
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "wb") as f:
            f.write(data)
        return LOCAL_PREFIX + path
    req = urllib.request.Request(
        "https://vercel.com/api/blob/?" + urllib.parse.urlencode({"pathname": path}), data=data, method="PUT",
        headers={"authorization": f"Bearer {TOKEN}", "x-api-version": "13", "x-vercel-blob-access": "public",
                 "x-content-type": content_type, "x-add-random-suffix": "0"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)["url"]


def drop(url):
    """Delete a file this app stored (only our own store's deck/ files; best effort)."""
    if not TOKEN or not _is_blob_storage_url(url) or "/deck/" not in urllib.parse.urlparse(url).path:
        return False
    req = urllib.request.Request("https://vercel.com/api/blob/delete", data=json.dumps({"urls": [url]}).encode(),
                                 method="POST", headers={"authorization": f"Bearer {TOKEN}", "x-api-version": "13",
                                                         "content-type": "application/json"})
    with urllib.request.urlopen(req, timeout=30):
        return True


def get(url):
    if not isinstance(url, str) or not url:
        raise BadRequest("file must be uploaded to this app's storage")
    if not TOKEN and not os.environ.get("VERCEL") and url.startswith(LOCAL_PREFIX):
        target = _safe_local_path(url[len(LOCAL_PREFIX):])
        with open(target, "rb") as f:
            return f.read()
    if not _is_blob_storage_url(url):  # only our own store: never fetch arbitrary URLs
        raise BadRequest("file must be uploaded to this app's storage")
    with urllib.request.urlopen(url, timeout=120) as r:
        return r.read()
