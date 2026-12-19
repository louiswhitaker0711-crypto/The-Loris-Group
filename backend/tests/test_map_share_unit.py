"""Re-sending the sector map only goes to the hops whose area changed
(the Owner, 19 Dec 2026): routes/sector.changed_hop_colours."""
import sys
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from routes.sector import changed_hop_colours  # noqa: E402

M = [{"id": "a", "colour": "red", "created_at": "2026-12-19T12:00:00"},
     {"id": "b", "colour": "blue", "created_at": "2026-12-19T12:01:00"}]


def test_nothing_changed_sends_nobody():
    sig, _ = changed_hop_colours(M, None, None)
    assert changed_hop_colours(M, "2026-12-19T12:05:00", sig)[1] == set()


def test_only_the_colour_drawn_on_changes():
    sig, _ = changed_hop_colours(M, None, None)
    more = M + [{"id": "c", "colour": "red", "created_at": "2026-12-19T13:00:00"}]
    assert changed_hop_colours(more, "2026-12-19T12:05:00", sig)[1] == {"red"}


def test_rubbing_out_a_colour_counts_as_a_change():
    sig, _ = changed_hop_colours(M, None, None)
    assert changed_hop_colours([M[0]], "2026-12-19T12:05:00", sig)[1] == {"blue"}


def test_without_an_earlier_signature_new_lines_after_the_send_count():
    more = M + [{"id": "c", "colour": "Green", "created_at": "2026-12-19T13:00:00"}]
    assert changed_hop_colours(more, "2026-12-19T12:30:00", None)[1] == {"green"}
