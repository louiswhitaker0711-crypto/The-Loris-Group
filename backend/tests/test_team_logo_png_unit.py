"""Team logos keep a cut-out (see-through) background (the Owner, 2 Dec 2026)."""
import io

from PIL import Image

from core import media_store
from core.team_colors import pick_colors


def _png(rgba_bg):
    img = Image.new("RGBA", (64, 64), rgba_bg)
    for x in range(20, 44):
        for y in range(10, 54):
            img.putpixel((x, y), (42, 22, 72, 255))
    out = io.BytesIO()
    img.save(out, format="PNG")
    return out.getvalue()


def test_cut_out_logo_stays_png_and_see_through():
    data, ext = media_store.normalize_logo(_png((0, 0, 0, 0)))
    assert ext == "png"
    img = Image.open(io.BytesIO(data))
    assert img.mode == "RGBA" and img.getpixel((0, 0))[3] == 0


def test_solid_logo_is_saved_like_an_avatar():
    data, ext = media_store.normalize_logo(_png((255, 255, 255, 255)))
    assert ext == "jpg"
    assert Image.open(io.BytesIO(data)).format == "JPEG"


def test_colours_say_whether_the_background_is_clear():
    assert pick_colors(_png((0, 0, 0, 0)))["clear_bg"] is True
    assert pick_colors(_png((255, 255, 255, 255)))["clear_bg"] is False
