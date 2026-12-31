from app.config import config
from app.models import WorkspaceMember


def test_workspace_operator_sets_each_local_agents_browser(client, workspace, db, monkeypatch):
    wid = workspace['id']
    first = db.get(WorkspaceMember, (wid, 'agent-alpha'))
    first.agent_type = 'claude'
    db.add(WorkspaceMember(workspace_id=wid, agent_name='other-agent', agent_type='codex', status='offline'))
    db.commit()
    route = '/v1/agents/agent-alpha/browser-settings'
    other_route = '/v1/agents/other-agent/browser-settings'
    params = {'network': wid}
    headers = {'X-Workspace-Token': workspace['token']}
    body = {**params, 'mode': 'chrome'}
    monkeypatch.setattr(config, 'AGENT_LOCAL_BROWSER_ENABLED', False)
    assert client.get(route, headers=headers, params=params).status_code == 404
    monkeypatch.setattr(config, 'AGENT_LOCAL_BROWSER_ENABLED', True)
    assert client.put(route, json=body).status_code == 401
    actor = {**headers, 'X-Agent-Name': 'agent-alpha'}
    assert client.put(route, headers=actor, json=body).status_code == 403
    assert client.get(other_route, headers=actor, params=params).status_code == 403
    assert client.put(route, headers=headers, json=body).status_code == 200
    assert client.get(route, headers=actor, params=params).json()['data'] == {'mode': 'chrome', 'can_edit': False}
    assert client.get(other_route, headers=headers, params=params).json()['data']['mode'] == 'workspace'
    assert client.put(route, headers=headers, json={**params, 'mode': 'workspace'}).status_code == 200
    assert client.get(route, headers=headers, params=params).json()['data']['mode'] == 'workspace'
