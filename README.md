# MapUse Review

MapUse Review helps software teams check how an integration describes its use of OpenStreetMap's public Standard tiles or Nominatim. It reviews a specific line range at an immutable GitHub commit, and binds every result to the file, selected text and OpenStreetMap Foundation policy revision.

## Try the application

From the extracted project, run the bundled frontend:

```sh
python3 -m http.server 4186 --directory dist
```

Open http://127.0.0.1:4186. Choose a finalized review without connecting a wallet.

- **Leaflet Quick Start** explicitly shows OpenStreetMap attribution in the selected tile-layer example. The recorded review leaves caching and offline prefetch as **Not shown**.
- **GeoPy's Nominatim geocoder documentation** explicitly tells integrators to identify their application. The selected lines leave deployment-wide request rate and public-service autocomplete as **Not shown**.

Open **Reviewed source lines** to read the committed excerpt. Each evidenced control has a literal citation. **Verify report and sources** compares the report with finalized Studionet state and independently fetches the GitHub file and policy for a byte and line-range check. **Export report** saves the evidence and verdicts. To share a finalized review, append `?report=REPORT_ID` to the app URL.

## Review an integration

1. Choose the public service. Use a GitHub permalink to a public UTF-8 text file at a full forty-character commit SHA. A permalink copied with GitHub's line selection pre-fills the line range.
2. Enter a range of up to 40 lines with the relevant integration documentation, instructions or configuration.
3. Choose **Review documentation**. Connect an EIP-1193 wallet on Studionet and approve the quoted test GEN deposit. The app retains a pending transaction and offers **Check status**.
4. Inspect the cited controls and open the actual source. Use another line range if the workflow is documented across multiple sections. Treat the review as evidence for a rollout discussion.

## Development and checks

```sh
npm ci
npm test
npm run dev
npm run build
node --use-env-proxy scripts/verify-live.mjs

python3.12 -m venv .venv
. .venv/bin/activate
pip install -r requirements.txt
python -m pytest tests -q
genvm-lint check contracts/map_use_review.py
```

Use Node 22.12+ and Python 3.12. Use Node 24 for `--use-env-proxy`, or run `npm run verify:live` when no HTTPS proxy is required.

[Deployment and receipt evidence](docs/DEPLOYMENT.md) · [Architecture and operating boundaries](docs/ARCHITECTURE.md) · [Research and case selection](docs/RESEARCH.md)

The product logo is in `public/logo.png`. The header and favicon use the smaller `public/brand.png`.
