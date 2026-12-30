from sqlalchemy import select

from app.models import WorkspaceMember
from app.services import agent_registry
from tests.test_presence_profile import _agent, _heartbeat, _join, _tok

USAGE = {"checked_at": 1798620000, "windows": [
    {"minutes": 300, "used_percent": 91.0, "resets_at": 1798632156},
    {"minutes": 10080, "used_percent": 24.0, "resets_at": None},
]}


def test_heartbeat_usage_reaches_discover_and_survives_older_heartbeats(client, workspace):
    _join(client, workspace, "agent-beta")
    assert _agent(client, workspace, "agent-beta")["usage_limits"] is None
    _heartbeat(client, workspace, "agent-beta", usage_limits=USAGE)
    _heartbeat(client, workspace, "agent-beta", presence_state="idle")
    assert _agent(client, workspace, "agent-beta")["usage_limits"] == USAGE


def test_thread_effort_follows_the_model_catalog(client, workspace, db, monkeypatch):
    monkeypatch.setattr(agent_registry, "get_agent", lambda _: {"models": [
        {"id": "big", "efforts": ["high", "xhigh"]}, {"id": "small", "efforts": []},
    ]})
    channel = workspace["channel"]["name"]
    listed = client.get(f"/v1/channels/{channel}/participants", params={"network": workspace["id"]},
                        headers=_tok(workspace)).json()["data"]["agents"]
    agent = listed[0]["agent_name"]
    member = db.execute(select(WorkspaceMember).where(
        WorkspaceMember.workspace_id == workspace["id"], WorkspaceMember.agent_name == agent)).scalar_one()
    member.agent_type = "claude"
    db.commit()

    def save(model, effort):
        return client.put(f"/v1/channels/{channel}/agents/{agent}/runtime-settings", headers=_tok(workspace),
                          json={"network": workspace["id"], "model": model, "reasoning_effort": effort}).json()["code"]

    assert save("big", "xhigh") == 0
    assert save(None, "xhigh") == 0  # a model without levels does not rule the level out
    assert save("small", "xhigh") != 0
    assert save("big", "ultra") != 0
