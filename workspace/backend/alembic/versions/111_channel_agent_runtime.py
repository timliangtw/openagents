"""Store model and reasoning overrides on each thread's agent membership."""
from alembic import op
import sqlalchemy as sa

deployment_backward_compatible = True
revision = "111"
down_revision = "110"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("channel_members", sa.Column("runtime_model", sa.Text()))
    op.add_column("channel_members", sa.Column("runtime_effort", sa.Text()))


def downgrade():
    op.drop_column("channel_members", "runtime_effort")
    op.drop_column("channel_members", "runtime_model")
