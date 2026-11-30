"""최종 발표용 방: 대본(docs/11-최종-발표-대본.md)의 입력을 규칙 모드로 그대로 실행해 확인한다."""
import asyncio

from fastapi.testclient import TestClient

from app import orchestrator, seed
from app.main import app
from app.store import hub

RID = "t-final"


def _room() -> dict:
    with TestClient(app) as c:
        c.delete(f"/api/rooms/{RID}", headers={"x-admin-password": "0301"})
        assert c.post("/api/rooms", json={"room_id": RID, "seed": "final"}).status_code == 200
        ids = {n: c.post(f"/api/rooms/{RID}/members", json={"name": n, "avatar": a}).json()["user_id"]
               for n, a in (("수달", "otter"), ("여우", "fox"), ("펭귄", "penguin"))}
        base = f"/api/rooms/{RID}/members/{ids['수달']}"
        ex = c.get(base).json()["example"]
        assert ex and ex["report_title"] == "발표 영상 의견 메모"
        c.post(base + "/reports", json={"title": ex["report_title"], "text": ex["report_text"]})
        st = c.get(base).json()["stances"]
        assert {s["issue_id"] for s in st} == {"i1", "i2", "i3"}
        for s in st:
            c.post(base + f"/stances/{s['id']}/confirm", json={"ok": True})
    return ids


async def _flow():
    ids = _room()
    room = hub.room(RID)
    away = ids["수달"]
    await orchestrator.set_away(RID, away, True)

    _, t = await orchestrator.handle_human(RID, ids["여우"], "수달 미니미, 촬영은 어떻게 하자는 의견이야?")
    await t
    said = [m for m in room.messages if m.kind == "mini" and not m.meta.get("abstain")]
    assert said and "Zoom 녹화" in said[-1].text and said[-1].meta["citations"]

    _, t = await orchestrator.handle_human(RID, ids["펭귄"], "수달 미니미, 영상 길이는 6분이어도 괜찮아?")
    await t
    said = [m for m in room.messages if m.kind == "mini" and not m.meta.get("abstain")]
    assert "5분 이내" in said[-1].text

    n = len(said)
    _, t = await orchestrator.handle_human(RID, ids["여우"], "수달 미니미, 촬영을 토요일로 바꿔도 괜찮아?")
    await t
    last = [m for m in room.messages if m.kind == "mini"][-1]
    assert last.meta.get("abstain")
    assert len([m for m in room.messages if m.kind == "mini" and not m.meta.get("abstain")]) == n

    _, t = await orchestrator.handle_human(RID, ids["펭귄"], "그럼 편집은 수달이 맡는 걸로 하자.")
    await t
    assert room.decisions and room.decisions[-1].status == "pending" and away in room.decisions[-1].affected


def test_final_demo_script():
    asyncio.run(_flow())
    assert seed.FINAL_EXAMPLE["report_text"].count("과제 안내문") >= 3


def test_number_option_label_does_not_break_the_room():
    """선택지에 숫자가 들어와도 글자로 바꿔 받는다 (전에는 방 전체가 500으로 멈췄다)."""
    with TestClient(app) as c:
        c.delete("/api/rooms/t-opt", headers={"x-admin-password": "0301"})
        r = c.post("/api/rooms", json={"room_id": "t-opt", "agenda": "a", "issues": [{"title": "t", "options": [{"label": 5}, 7]}]})
        assert r.status_code == 200
        assert c.post("/api/rooms/t-opt/members", json={"name": "곰"}).status_code == 200
        assert [o["label"] for o in c.get("/api/rooms/t-opt").json()["room"]["issues"][0]["options"]] == ["5", "7"]
        assert c.post("/api/rooms", json={"room_id": "bad\n"}).status_code == 400
        c.delete("/api/rooms/t-opt", headers={"x-admin-password": "0301"})
