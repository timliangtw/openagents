"""Honor explicitly configured reviewer duties once per human request."""
import re
from sqlalchemy import select
from app.models import Channel, EventRecord, WorkspaceMember
from app.services.thread_activity import sender_email
from app.services.thread_agent_requests import request_access

TOKEN_REVIEW_REQUEST = 'workspace_token_review_request'


def reviews_agent(description, agent_name):
    text = (description or '').strip()
    prefix = r'(?:(?:请|帮我|请帮我|负责|你负责|主要负责)\s*)?(?:审核|审查|复核|检查)|(?:(?:please|you should|your role is to)\s+)?(?:review|audit|verify)\s+'
    return bool(re.match(rf'^(?:{prefix})\s*@?{re.escape(agent_name)}(?![\w-])', text, re.I)) or bool(
        re.match(rf'^(?:请|帮我|请帮我|负责|你负责|主要负责)?\s*(?:审核|审查|复核|检查)\s*@?{re.escape(agent_name)}(?=这|的|所|\s|$)', text))


def reviewer_targets(db, workspace, channel, event):
    from app.config import config
    if not (config.THREAD_COLLABORATION_ENABLED or config.AUTOMATIC_REVIEW_HANDOFF_ENABLED):
        return []
    if channel.response_mode == 'passive' or channel.orchestration_mode == 'workflow' or channel.service_id:
        return []
    if not event.source.startswith('openagents:') or (event.payload or {}).get('message_type', 'chat') != 'chat':
        return []
    if not str((event.payload or {}).get('content') or '').strip():
        return []
    executor = event.source.removeprefix('openagents:')
    # Settings edits and completion processing use the same channel lock.
    db.execute(select(Channel).where(Channel.id == channel.id).with_for_update()).scalar_one()
    from app.services.thread_collaboration import settings
    roles = settings(db, workspace.id, channel.name) if config.THREAD_COLLABORATION_ENABLED else {}
    reviewer = (roles.get(executor) or {}).get('review_after')
    if not reviewer and not config.AUTOMATIC_REVIEW_HANDOFF_ENABLED:
        return []
    from app.services.completion_routing import latest_human
    db.flush()
    root = latest_human(db, workspace.id, f'channel/{channel.name}')
    if not root:
        return []
    meta = root.metadata_ or {}
    if meta.get('recalled') or meta.get('target_agents') != [executor] or 'review_dispatched' in meta:
        return []
    reply_to = event.metadata.get('in_reply_to')
    if reply_to and reply_to != root.id:
        return []
    if reviewer and (event.metadata.get('status_kind') != 'completed' or reply_to != root.id):
        return []
    text = re.sub(r'^@[\w.-]+\s*', '', str((root.payload or {}).get('content') or '').strip())
    if re.fullmatch(r'(?:hi|hello|hey|thanks|thank you|ok|test|你好|谢谢|好的|测试)[\s!.?！。？]*', text, re.I):
        return []
    requester = sender_email(root)
    token_request = (reviewer and not requester and config.THREAD_COLLABORATION_WORKSPACE_TOKEN_ENABLED
                     and meta.get(TOKEN_REVIEW_REQUEST) is True)
    if not requester and not token_request:
        return []
    names = [p.agent_name for p in channel.participants or [] if p.agent_name != executor]
    if reviewer:
        if reviewer not in names:
            return []
        names = [reviewer]
        # The agent may already have used an explicit handoff before its final turn.
        earlier_messages = db.execute(select(EventRecord.metadata_).where(
            EventRecord.network_id == workspace.id, EventRecord.target == root.target,
            EventRecord.type == root.type, EventRecord.source == event.source,
            EventRecord.timestamp >= root.timestamp,
        )).scalars()
        if any(reviewer in ((item or {}).get('target_agents') or []) for item in earlier_messages):
            return []
    members = db.execute(select(WorkspaceMember).where(WorkspaceMember.workspace_id == workspace.id,
        WorkspaceMember.agent_name.in_(names), WorkspaceMember.status != 'removed')).scalars().all()
    from app.services.personal_assistant import is_yumi
    targets, blocked = [], []
    for member in members:
        configured = roles.get(member.agent_name)
        should_review = reviewer == member.agent_name if reviewer else (
            configured.get('review_after') == executor if configured is not None else reviews_agent(member.description, executor)
        )
        if not should_review:
            continue
        # Never bypass per-request owner approval during an automatic follow-up.
        if (is_yumi(db, workspace.id, member.agent_name) or member.request_approver_email
                or (not token_request and request_access(db, workspace.id, channel, member, requester) != 'yes')):
            blocked.append(member.agent_name)
        else:
            targets.append(member.agent_name)
    if targets or blocked:
        root.metadata_ = {**meta, 'review_dispatched': targets, 'review_blocked': blocked}
        event.metadata['review_handoff'] = {'request_id': root.id, 'reviewers': targets, 'blocked': blocked}
        if requester:
            event.metadata['requester_email'] = requester
    if reviewer in targets:
        event.metadata['orchestration'] = {
            'action': 'next', 'root_id': root.id, 'agent': reviewer,
            'task': f'Review the completed response from {executor} against the original request. '
                    'Report your findings and answer any open questions you can in this thread.',
        }
    return targets
