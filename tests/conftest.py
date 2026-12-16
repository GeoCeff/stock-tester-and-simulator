import pytest

import run_research_agent


@pytest.fixture(autouse=True)
def isolate_market_bars(tmp_path, monkeypatch):
    """Keep runner tests from overwriting the dashboard's real bar cache."""
    monkeypatch.setattr(run_research_agent, "MARKET_BARS_PATH", tmp_path / "market_bars.json")
