"""13주차: 상황(참석 / 불참)에 따라 달라지는 시작 안내가 화면 코드에 연결돼 있는지 확인한다."""
import re
from pathlib import Path

STATIC = Path(__file__).resolve().parent.parent / "app" / "static"
GUIDE = (STATIC / "guide.js").read_text(encoding="utf-8")
APP = (STATIC / "app.js").read_text(encoding="utf-8")
HTML = (STATIC / "index.html").read_text(encoding="utf-8")


def _mode_block(name: str) -> str:
    start = GUIDE.index(f"    {name}: {{")
    end = GUIDE.index("\n    },\n", start)
    return GUIDE[start:end]


def test_two_modes_have_three_cards_each_with_help():
    for name in ("attend", "away"):
        block = _mode_block(name)
        assert block.count("title: [") == 3, name
        assert block.count("help: [") == 3, name
        for key in ("예시", "판단 기준", "다음 행동"):
            assert block.count(f"['{key}'") == 3, (name, key)


def test_modes_show_different_content():
    assert "밑줄 친 문장을 누르면" in _mode_block("attend")  # 출처는 발언 아래 칩이 아니라 밑줄 친 문장이다
    assert "출처부터 확인해요" in _mode_block("attend") and "출처부터 확인해요" not in _mode_block("away")
    assert "내 입장을 남겨요" in _mode_block("away") and "내 입장을 남겨요" not in _mode_block("attend")
    assert _mode_block("attend").count("cta: '회의방 들어가기'") == 1
    assert _mode_block("away").count("cta: '내 미니미 준비하기'") == 1


def test_lobby_and_seat_follow_the_chosen_mode():
    assert re.search(r"LOBBY_STEPS = \{\s*attend: \[.*?\],\s*away: \[.*?\],\s*\}", APP, re.S)
    assert "function afterSeat(" in APP and "mode === 'away'" in APP
    assert 'id="lobbyNext"' in HTML


def test_demo_controls_are_out_of_the_default_screens():
    """시연 도구는 첫 화면과 회의방 위쪽에 없고 관리자 화면(비밀번호 뒤)에만 있다."""
    head = HTML[HTML.index('<div class="head-actions">'):HTML.index('<div class="pop-wrap">')]
    assert "demoBtn" not in head and "시연" not in head
    lobby = HTML[HTML.index('<main id="lobby"'):HTML.index("</main>")]
    assert "시연" not in lobby and "예시 회의방" not in lobby
    assert 'id="adminBtn"' in lobby and 'id="tabJoin"' in lobby and 'id="tabCreate"' in lobby
    assert "예시 회의방 열기" in APP and "admin-tools" in APP


def test_profile_avatar_and_open_room_list(tmp_path, monkeypatch):
    """프로필 캐릭터는 준비된 그림 이름만 받고, 열린 방 목록은 팀원 이름 없이 인원만 보여 준다."""
    from fastapi.testclient import TestClient
    from app.main import app
    c = TestClient(app)
    assert c.post("/api/rooms", json={"room_id": "w13open", "title": "열린 방"}).status_code == 200
    assert c.post("/api/rooms", json={"room_id": "w13hidden", "title": "숨긴 방", "listed": False}).status_code == 200
    m = c.post("/api/rooms/w13open/members", json={"name": "여우", "avatar": "fox"}).json()
    assert m["avatar"] == "fox"
    bad = c.put(f"/api/rooms/w13open/members/{m['user_id']}/avatar", json={"avatar": "../x.png"})
    assert bad.status_code == 400
    assert c.put(f"/api/rooms/w13open/members/{m['user_id']}/avatar", json={"avatar": "owl"}).json()["avatar"] == "owl"
    rooms = c.get("/api/lobby/rooms").json()
    ids = [r["room_id"] for r in rooms]
    assert "w13open" in ids and "w13hidden" not in ids and "demo" not in ids
    row = next(r for r in rooms if r["room_id"] == "w13open")
    assert row["members"] == 1 and "names" not in row
    for r in ("w13open", "w13hidden"):
        c.delete(f"/api/rooms/{r}", headers={"x-admin-password": "0301"})
