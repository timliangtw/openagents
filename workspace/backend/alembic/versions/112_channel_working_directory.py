"""Store an optional working directory for a channel."""
from alembic import op
import sqlalchemy as sa

deployment_backward_compatible = True
revision = "112"
down_revision = "111"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("channels", sa.Column("working_directory", sa.Text()))


def downgrade():
    op.drop_column("channels", "working_directory")
