"""Refresh the public snapshot and publish it to the GitHub Pages site."""

import json
import subprocess
import sys
import time
from urllib.request import Request, urlopen
from pathlib import Path

from server import fetch_safe_records


ROOT = Path(__file__).resolve().parent
SNAPSHOT = ROOT / "data" / "records.json"
GITHUB_RUNS_URL = "https://api.github.com/repos/GRRedProject/Drugchecking/actions/workflows/deploy-pages.yml/runs?per_page=20"
SITE_URL = "https://grredproject.github.io/Drugchecking"
PUBLISH_TIMEOUT_SECONDS = 900


def git(*args, capture_output=False):
    return subprocess.run(
        ["git", *args],
        cwd=ROOT,
        check=True,
        text=True,
        capture_output=capture_output,
    )


def github_json(url):
    request = Request(url, headers={
        "Accept": "application/vnd.github+json",
        "User-Agent": "StreetCheck-data-publisher",
    })
    with urlopen(request, timeout=30) as response:
        return json.load(response)


def wait_for_site(commit_sha, expected_records):
    deadline = time.monotonic() + PUBLISH_TIMEOUT_SECONDS
    print("Waiting for GitHub to publish the website...")
    while time.monotonic() < deadline:
        runs = github_json(GITHUB_RUNS_URL).get("workflow_runs", [])
        run = next((item for item in runs if item.get("head_sha") == commit_sha), None)
        if run and run.get("status") == "completed":
            if run.get("conclusion") != "success":
                print(f"The website deployment failed: {run.get('html_url', '')}")
                return False

            print("Deployment finished. Checking the live data...")
            live_url = f"{SITE_URL}/data/records.json?publish={commit_sha}"
            while time.monotonic() < deadline:
                request = Request(live_url, headers={
                    "Cache-Control": "no-cache",
                    "Pragma": "no-cache",
                    "User-Agent": "StreetCheck-data-publisher",
                })
                with urlopen(request, timeout=30) as response:
                    live_records = json.load(response).get("records", [])
                if live_records == expected_records:
                    print(f"Website updated: {SITE_URL}/")
                    print(f"Deployment details: {run.get('html_url', '')}")
                    return True
                time.sleep(10)
            print("The deployment succeeded, but the live data did not match yet.")
            print(f"Check the site and deployment: {run.get('html_url', '')}")
            return False
        time.sleep(10)

    print("Timed out while waiting for the website deployment.")
    if run:
        print(f"Check the deployment status: {run.get('html_url', '')}")
    return False


def main():
    # Avoid bundling any unrelated changes the user may already have staged.
    staged_check = subprocess.run(
        ["git", "diff", "--cached", "--quiet"], cwd=ROOT, check=False
    )
    if staged_check.returncode == 1:
        print("There are already staged Git changes. Commit or unstage them, then retry.")
        return 1
    if staged_check.returncode > 1:
        print("Could not inspect Git status.")
        return staged_check.returncode

    print("Reading approved analysis fields from the local database...")
    records = fetch_safe_records()
    seen = set()
    unique_records = []
    for record in records:
        fingerprint = json.dumps(record, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
        if fingerprint in seen:
            continue
        seen.add(fingerprint)
        unique_records.append(record)
    duplicate_count = len(records) - len(unique_records)
    if duplicate_count:
        print(f"Skipping {duplicate_count} exact duplicate records.")
    SNAPSHOT.parent.mkdir(exist_ok=True)
    SNAPSHOT.write_text(
        json.dumps({"records": unique_records}, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )

    status = git("status", "--short", "--", "data/records.json", capture_output=True)
    if not status.stdout.strip():
        print("The published data is already up to date. Nothing to push.")
        return 0

    branch = git("branch", "--show-current", capture_output=True).stdout.strip()
    if not branch:
        print("Could not determine the current Git branch.")
        return 1

    git("add", "--", "data/records.json")
    git("commit", "-m", "Refresh published sample data")
    print(f"Pushing the data update from branch {branch}...")
    git("push", "origin", branch)
    commit_sha = git("rev-parse", "HEAD", capture_output=True).stdout.strip()
    return 0 if wait_for_site(commit_sha, unique_records) else 1


if __name__ == "__main__":
    try:
        sys.exit(main())
    except (OSError, subprocess.CalledProcessError, ValueError) as error:
        print(f"Could not publish the data: {error}")
        sys.exit(1)
