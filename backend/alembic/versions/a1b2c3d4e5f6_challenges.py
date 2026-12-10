"""challenges table (weekly/seasonal quests with XP rewards)

Revision ID: a1b2c3d4e5f6
Revises: 64a1a540134e
Create Date: 2026-09-22

"""
from alembic import op
import sqlalchemy as sa


revision = 'a1b2c3d4e5f6'
down_revision = '64a1a540134e'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        'challenges',
        sa.Column('id', sa.String(36), primary_key=True),
        sa.Column('user_id', sa.String(36), sa.ForeignKey('users.id'),
                  index=True),
        sa.Column('kind', sa.String(20), nullable=False,
                  server_default='weekly'),
        sa.Column('slug', sa.String(60), nullable=False),
        sa.Column('title', sa.String(200), nullable=False),
        sa.Column('description', sa.String(300), nullable=False,
                  server_default=''),
        sa.Column('metric', sa.String(30), nullable=False),
        sa.Column('target', sa.BigInteger(), nullable=False, server_default='0'),
        sa.Column('progress', sa.BigInteger(), nullable=False,
                  server_default='0'),
        sa.Column('baseline', sa.BigInteger(), nullable=False,
                  server_default='0'),
        sa.Column('category_id', sa.String(36),
                  sa.ForeignKey('categories.id'), nullable=True),
        sa.Column('goal_id', sa.String(36), sa.ForeignKey('goals.id'),
                  nullable=True),
        sa.Column('start_date', sa.Date(), nullable=False),
        sa.Column('end_date', sa.Date(), nullable=False),
        sa.Column('status', sa.String(15), nullable=False,
                  server_default='active'),
        sa.Column('xp_reward', sa.Integer(), nullable=False,
                  server_default='50'),
        sa.Column('badge', sa.String(60), nullable=False, server_default=''),
        sa.Column('completed_at', sa.DateTime(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('updated_at', sa.DateTime(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table('challenges')
