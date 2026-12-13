from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]
SHELL = (ROOT / "custom_components/keenetic_hero_4g/frontend/nikas-specialized-shell.js").read_text(encoding="utf-8")


def test_refresh_action_is_black_at_rest():
    assert ".nikas-shell__side-action--right{justify-self:end;color:var(--primary-text-color,#17191c)}" in SHELL

HERO_SOURCE = (ROOT / "custom_components/keenetic_hero_4g/frontend/keenetic-app-v100.js").read_text(encoding="utf-8")
BUNDLE = (ROOT / "custom_components/keenetic_hero_4g/frontend/keenetic-panel-bundle.js").read_text(encoding="utf-8")


def test_hero_uses_the_same_warm_surface_as_the_title():
    for artifact in (HERO_SOURCE, BUNDLE):
        assert ".k100-hero{grid-area:hero;padding:12px;background:var(--k100-warm)" in artifact
        assert ".k100-title{" in artifact
        assert "background:var(--k100-warm)" in artifact

