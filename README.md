# StreetCheck findings dashboard

A GitHub Pages site with drug trend charts, a searchable sample explorer, a 2026 year-in-review, and resources for West Michigan harm reduction, drug checking, naloxone, treatment, and support.

The trend charts use complementary lab results. When the dashboard runs through the local server, the trends page reads the current database through the approved-field API. The public GitHub Pages site reads the published `data/records.json` snapshot.

## Public site

After the GitHub Pages workflow completes, the dashboard is available at:

`https://grredproject.github.io/Drugchecking/`

## Refresh the published snapshot

When new results are in the local PostgreSQL database, the trends page served locally reflects them on reload. To update the public site, double-click **Update Website Data.bat** in this folder. It refreshes the approved snapshot, pushes it to GitHub, waits for GitHub Actions to publish the site, and checks that the live data matches. Leave the window open until it says **Website updated**. If publishing fails, it prints the deployment link.

You can also run it from PowerShell:

```powershell
.\.venv\Scripts\python.exe publish_data.py
```

The publisher exports only the approved analysis fields and skips exact duplicate records. Rows that share a lab code but differ in dates or results are kept. Database access must already be configured in the local `.pgpass` file; that file is ignored by Git and stays on this computer.

## Data privacy boundary

The export API in `server.py` uses an explicit field allowlist. It does **not** send names, emails, phones, sample IDs, collector/group details, flags, or general free-text narratives to the browser. It includes only the notes attached to specific test-strip results, alongside the approved analytical fields; credentials are never stored in this repository.

This dashboard is for exploratory harm-reduction insight and is not a clinical, forensic, or individual-identification tool.
