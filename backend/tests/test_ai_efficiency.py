from concurrent.futures import ThreadPoolExecutor, Future
from threading import Barrier, Event, Lock
from types import SimpleNamespace
import pytest
from app import ai_client
from tests.test_ai_client import _FakeResponse


@pytest.fixture(autouse=True)
def isolated(monkeypatch):
    monkeypatch.setattr(ai_client.settings, "ai_service_url", "http://ai.invalid")
    monkeypatch.setattr(ai_client, "_VISUAL_CACHE", {})
    monkeypatch.setattr(ai_client, "_VISUAL_PENDING", {})


@pytest.mark.parametrize("fail", [False, True])
def test_twenty_simultaneous_identical_requests_share_one_inference_and_failures_retry(monkeypatch, fail):
    start = Barrier(20)
    entered, waiting, release = Event(), Event(), Event()
    calls, waiter_count = [], [0]
    lock = Lock()
    class ObservedFuture(Future):
        def result(self, timeout=None):
            if not self.done():
                with lock:
                    waiter_count[0] += 1
                    if waiter_count[0] == 19: waiting.set()
            return super().result(timeout)
    monkeypatch.setattr(ai_client, "Future", ObservedFuture)
    def post(path, payload):
        calls.append(payload)
        entered.set()
        assert release.wait(5)
        if fail: raise RuntimeError("AI offline")
        return _FakeResponse({"results": [{"visual": {"state": "clear", "base_color": "#123456"}}]})
    monkeypatch.setattr(ai_client, "_post", post)
    def query():
        start.wait(timeout=5)
        return ai_client.planet_visuals(["shared", "shared"])
    with ThreadPoolExecutor(max_workers=20) as pool:
        tasks = [pool.submit(query) for _ in range(20)]
        try:
            assert entered.wait(5)
            assert waiting.wait(5)
        finally:
            release.set()
        results = [task.result(timeout=5) for task in tasks]
    assert len(calls) == 1
    assert not ai_client._VISUAL_PENDING
    assert all(result == results[0] for result in results)
    if fail:
        assert results[0] == [None, None]
        assert not ai_client._VISUAL_CACHE
        monkeypatch.setattr(ai_client, "_post", lambda *args: _FakeResponse({"results": [{"visual": {"state": "soft"}}]}))
        assert ai_client.planet_visuals(["shared"])[0]["state"] == "soft"
    else:
        assert results[0][0] == results[0][1]
        ai_client.planet_visuals(["shared"])
        assert len(calls) == 1


def test_overlapping_batches_keep_order_and_do_not_wait_on_each_other_before_own_work(monkeypatch):
    barrier = Barrier(2)
    calls = []
    def post(path, payload):
        calls.extend(payload["texts"])
        barrier.wait(timeout=5)
        return _FakeResponse({"results": [{"visual": {"state": "clear", "source": text}} for text in payload["texts"]]})
    monkeypatch.setattr(ai_client, "_post", post)
    with ThreadPoolExecutor(max_workers=2) as pool:
        a = pool.submit(ai_client.planet_visuals, ["a", "b", "a"])
        b = pool.submit(ai_client.planet_visuals, ["b", "c"])
        assert [v["source"] for v in a.result(timeout=5)] == ["a", "b", "a"]
        assert [v["source"] for v in b.result(timeout=5)] == ["b", "c"]
    assert sorted(calls) == ["a", "b", "c"]
    assert not ai_client._VISUAL_PENDING


def test_ai_connection_pool_is_created_once_even_with_concurrent_calls_and_closes(monkeypatch):
    clients = []
    class Client:
        def __init__(self, **kwargs):
            self.closed = False
            clients.append(self)
        def close(self): self.closed = True
        def post(self, url, **kwargs):
            return _FakeResponse({"url": url, "token": kwargs["headers"].get("X-AI-Token")})
    monkeypatch.setattr(ai_client, "_HTTP_CLIENT", None)
    monkeypatch.setattr(ai_client.httpx, "Client", Client)
    with ThreadPoolExecutor(max_workers=20) as pool:
        results = list(pool.map(lambda _: ai_client._get_client(), range(20)))
    assert len(clients) == 1 and all(client is clients[0] for client in results)
    monkeypatch.setattr(ai_client.settings, "ai_service_token", "first")
    assert ai_client._post("/analyze", {}).json()["token"] == "first"
    monkeypatch.setattr(ai_client.settings, "ai_service_token", "second")
    assert ai_client._post("/analyze", {}).json()["token"] == "second"
    ai_client.close_ai_client()
    assert clients[0].closed and ai_client._HTTP_CLIENT is None
    assert ai_client._get_client() is not clients[0]
    ai_client.close_ai_client()
