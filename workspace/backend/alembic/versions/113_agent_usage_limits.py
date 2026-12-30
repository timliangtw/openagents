"""Store the account usage limits each agent's CLI last reported."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

deployment_backward_compatible = True
revision = "113"
down_revision = "112"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("workspace_members", sa.Column("usage_limits", JSONB()))


def downgrade():
    op.drop_column("workspace_members", "usage_limits")
