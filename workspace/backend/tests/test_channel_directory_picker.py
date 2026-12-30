import pytest

from app.config import config


@pytest.fixture
def picker(client, workspace, monkeypatch, tmp_path):
    root = tmp_path / "projects"
    root.mkdir()
    monkeypatch.setattr(config, "CHANNEL_WORKING_DIRECTORY_ENABLED", True)
    monkeypatch.setattr(config, "CHANNEL_WORKING_DIRECTORY_BROWSE_ROOT", str(root))

    endpoint = f"/v1/channels/{workspace['channel']['name']}/working-directories"
    headers = {"X-Workspace-Token": workspace["token"]}

    def browse(path=None, auth=headers):
        params = {"network": workspace["id"]}
        if path is not None:
            params["path"] = str(path)
        return client.get(endpoint, params=params, headers=auth)

    return root, browse, headers


def test_browse_project_folders(picker):
    root, browse, _ = picker
    project = root / "project with spaces"
    project.mkdir()
    (root / "README.md").write_text("A file")
    (root / ".hidden").mkdir()

    response = browse()
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["data"] == {
        "path": str(root), "parent": None, "folders": [{"name": project.name, "path": str(project)}],
    }
    assert browse(project).json()["data"] == {"path": str(project), "parent": str(root), "folders": []}


def test_folder_browsing_is_limited_to_the_configured_root(picker, monkeypatch):
    root, browse, headers = picker
    outside = root.with_name("other-projects")
    outside.mkdir()
    link = root / "link"
    link.symlink_to(outside, target_is_directory=True)

    assert browse(auth={}).status_code == 401
    assert browse(auth={**headers, "X-Agent-Name": "agent-alpha"}).status_code == 403
    assert browse().json()["data"]["folders"] == []
    assert browse(outside).status_code == 403
    assert browse(link).status_code == 403
    assert browse(root / ".." / outside.name).status_code == 403
    assert browse(root / "missing").status_code == 404

    monkeypatch.setattr(config, "CHANNEL_WORKING_DIRECTORY_BROWSE_ROOT", "")
    assert browse().status_code == 403
