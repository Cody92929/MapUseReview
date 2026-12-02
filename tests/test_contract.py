import json
from functools import lru_cache
from urllib.request import urlopen
from pathlib import Path

import pytest
from gltest.direct import VMContext, create_address, deploy_contract


HERE = Path(__file__).resolve().parent
CONTRACT = HERE.parent / "contracts/map_use_review.py"
LEAFLET = "https://github.com/Leaflet/Leaflet/blob/d15112c9e8ac339f0f74f563959d0423d291308d/docs/examples/quick-start/index.md"
GEOPY = "https://github.com/geopy/geopy/blob/402cbba8b093e5e3f89c81b902f576d65608a123/geopy/geocoders/nominatim.py"


@pytest.fixture
def env():
    vm = VMContext()
    vm.sender = create_address("map rollout reviewer")
    vm.check_pickling = True
    with vm.activate():
        yield vm, deploy_contract(CONTRACT, vm, sdk_version="v0.2.16")


@lru_cache
def policy_text(service):
    revision = "7146aaae9ba3e2ba5f9623835067916dc71f127e"
    url = f"https://raw.githubusercontent.com/openstreetmap/owg-website/{revision}/policies/{service}.md"
    with urlopen(url, timeout=20) as response:
        return response.read().decode()


def web(vm, service, file, altered=False):
    policy = policy_text(service)
    if altered:
        policy = policy.replace("OpenStreetMap", "Another project", 1)
    artifact = (HERE / "fixtures" / file).read_bytes().decode()
    vm.mock_web("openstreetmap/owg-website/", {"status": 200, "body": policy})
    vm.mock_web("Leaflet/Leaflet/" if service == "tiles" else "geopy/geopy/",
                {"status": 200, "body": artifact})


def model(vm, checks):
    vm.mock_llm("MapUse documentary review", json.dumps(json.dumps({"checks": checks})))


def test_quotations_from_policy_or_unrelated_lines_cannot_pass_controls(env):
    vm, c = env
    web(vm, "nominatim", "geopy.txt")
    model(vm, [
        ["EVIDENCED", "specify a custom `user_agent`"],
        ["EVIDENCED", "maximum of 1 request per second"],
        ["EVIDENCED", "An exception will be thrown if a custom `user_agent` is not specified."],
    ])
    key = c.review_integration("nominatim", GEOPY, 9, 38)
    assert vm.run_validator()
    report = json.loads(c.get_report(key))
    assert report["verdict"] == "NEEDS_DETAIL"
    assert [item["result"] for item in report["controls"]] == ["EVIDENCED", "NOT_SHOWN", "NOT_SHOWN"]
    assert report["controls"][0]["quotation"] in report["evidence"]["excerpt"]


def test_validators_can_cite_different_literal_substrings_for_the_same_control(env):
    vm, c = env
    web(vm, "tiles", "leaflet.md")
    model(vm, [["EVIDENCED", "attribution: '&copy;"], ["NOT_SHOWN", ""], ["NOT_SHOWN", ""]])
    key = c.review_integration("tiles", LEAFLET, 43, 64)
    vm.clear_mocks()
    web(vm, "tiles", "leaflet.md")
    model(vm, [["EVIDENCED", "an *attribution* is obligatory"], ["NOT_SHOWN", ""], ["NOT_SHOWN", ""]])
    assert vm.run_validator()
    assert c.review_integration("tiles", LEAFLET, 43, 64) == key
    vm.clear_mocks()
    web(vm, "tiles", "leaflet.md")
    model(vm, [["NOT_SHOWN", ""], ["NOT_SHOWN", ""], ["NOT_SHOWN", ""]])
    assert not vm.run_validator()


def test_altered_policy_invalid_source_and_out_of_range_lines_fail_closed(env):
    vm, c = env
    web(vm, "tiles", "leaflet.md", altered=True)
    with vm.expect_revert("independently confirm"):
        c.review_integration("tiles", LEAFLET, 43, 64)
    with vm.expect_revert("GitHub text-file permalink"):
        c.review_integration("tiles", LEAFLET.replace("github.com", "example.org"), 43, 64)
    with vm.expect_revert("GitHub text-file permalink"):
        c.review_integration("tiles", LEAFLET.replace("index.md", "../index.md"), 43, 64)
    with vm.expect_revert("up to 40 lines"):
        c.review_integration("tiles", LEAFLET, 1, 41)
    assert json.loads(c.get_info())["report_count"] == 0
