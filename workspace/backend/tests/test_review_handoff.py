import pytest
from sqlalchemy import select
from app.models import EventRecord, WorkspaceMember
from app.services.review_handoff import TOKEN_REVIEW_REQUEST, reviewer_targets, reviews_agent
from tests.test_response_mode import multi_agent_workspace, router_workspace
from tests.test_llm_router import _make_event

@pytest.fixture(autouse=True)
def enable_reviews(monkeypatch):
    from app.config import config
    monkeypatch.setattr(config, "AUTOMATIC_REVIEW_HANDOFF_ENABLED", True)


@pytest.mark.parametrize('description,expected', [
    ('帮我审核agent-master这个agent的回答，并做出必要的修改', True),
    ('Review agent-master answers for errors', True),
    ('审核 agent-master 的回答', True),
    ('Do not review agent-master', False),
    ('不要审核agent-master', False),
    ('I work with agent-master', False),
    ('Review agent-master-other', False),
])
def test_only_explicit_positive_review_duties(description, expected):
    assert reviews_agent(description, 'agent-master') is expected


def setup_review(db, setup):
    ws, ch = setup['workspace'], setup['channel']
    reviewer = db.execute(select(WorkspaceMember).where(WorkspaceMember.workspace_id == ws.id, WorkspaceMember.agent_name == 'agent-worker')).scalar_one()
    reviewer.description = '帮我审核agent-master这个agent的回答'
    root = EventRecord(id='review-root', network_id=ws.id, type='workspace.message.posted', source=f'human:{ws.creator_email}', target=f'channel/{ch.name}',
        payload={'content': 'Compare these products'}, metadata_={'target_agents': ['agent-master']}, timestamp=100)
    db.add(root); db.flush()
    event = _make_event('openagents:agent-master', f'channel/{ch.name}', 'Here is the comparison and conclusions.')
    return ws, ch, reviewer, root, event


def test_dispatch_once_and_no_review_loop(db, multi_agent_workspace):
    ws, ch, reviewer, root, event = setup_review(db, multi_agent_workspace)
    assert reviewer_targets(db, ws, ch, event) == ['agent-worker']
    assert event.metadata['review_handoff']['request_id'] == root.id
    assert reviewer_targets(db, ws, ch, event) == []
    event.source = 'openagents:agent-worker'
    assert reviewer_targets(db, ws, ch, event) == []


@pytest.mark.parametrize('case', ['passive', 'status', 'old-reply', 'greeting', 'permission'])
def test_no_unauthorized_or_unrelated_review(db, multi_agent_workspace, monkeypatch, case):
    ws, ch, reviewer, root, event = setup_review(db, multi_agent_workspace)
    if case == 'passive': ch.response_mode = 'passive'
    if case == 'status': event.payload['message_type'] = 'status'
    if case == 'old-reply': event.metadata['in_reply_to'] = 'old-human-request'
    if case == 'greeting': root.payload = {'content': 'Hi!'}
    if case == 'permission': monkeypatch.setattr('app.services.review_handoff.request_access', lambda *args: 'approval')
    assert reviewer_targets(db, ws, ch, event) == []
    if case == 'permission': assert event.metadata['review_handoff']['blocked'] == ['agent-worker']


def test_thread_review_role_overrides_global_description(db, multi_agent_workspace, monkeypatch):
    from app.config import config
    from app.services.thread_collaboration import save
    monkeypatch.setattr(config, 'THREAD_COLLABORATION_ENABLED', True)
    ws, ch, reviewer, root, event = setup_review(db, multi_agent_workspace)
    save(db, ws.id, ch.name, reviewer.agent_name, 'Research only in this thread', None, ws.creator_email)
    db.flush()
    assert reviewer_targets(db, ws, ch, event) == []
    save(db, ws.id, ch.name, reviewer.agent_name, 'Review citations', 'agent-master', ws.creator_email)
    db.flush()
    assert reviewer_targets(db, ws, ch, event) == ['agent-worker']


@pytest.mark.parametrize('case,expected', [
    ('success', ['agent-worker']), ('unverified', []), ('incomplete', []), ('stale', []),
    ('manual_handoff', []), ('approval_required', []),
])
def test_selected_reviewer_runs_after_worker_in_token_workspace(db, multi_agent_workspace, monkeypatch, case, expected):
    from app.config import config
    from app.services.thread_collaboration import instruction_blocks, save
    monkeypatch.setattr(config, 'THREAD_COLLABORATION_ENABLED', True)
    monkeypatch.setattr(config, 'THREAD_COLLABORATION_WORKSPACE_TOKEN_ENABLED', True)
    monkeypatch.setattr(config, 'AUTOMATIC_REVIEW_HANDOFF_ENABLED', False)
    ws, ch, reviewer, root, event = setup_review(db, multi_agent_workspace)
    root.source = 'human:local-browser'
    root.metadata_ = {**root.metadata_, TOKEN_REVIEW_REQUEST: case != 'unverified'}
    event.metadata.update(status_kind='completed', in_reply_to=root.id)
    save(db, ws.id, ch.name, 'agent-master', 'Do the implementation', reviewer.agent_name, None)
    if case == 'incomplete':
        event.metadata.pop('status_kind')
    if case == 'stale':
        event.metadata['in_reply_to'] = 'a-different-turn'
    if case == 'approval_required':
        reviewer.request_approver_email = ws.creator_email
    if case == 'manual_handoff':
        db.add(EventRecord(id='already-handed-off', network_id=ws.id, type=root.type, target=root.target,
                          source=event.source, payload={'content': 'Take over the review'},
                          metadata_={'target_agents': ['agent-worker']}, timestamp=root.timestamp + 1))
    db.flush()

    assert instruction_blocks(db, ws.id, ch.name, ['agent-master']) == {'agent-master': 'Do the implementation'}
    assert reviewer_targets(db, ws, ch, event) == expected
    if expected:
        assert event.metadata['orchestration']['agent'] == 'agent-worker'
        assert event.metadata['orchestration']['action'] == 'next'
        assert reviewer_targets(db, ws, ch, event) == []
